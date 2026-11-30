import { describe, expect, it } from 'vitest';
import { evaluateAttemptIntegrity } from '../src/scoring/anomalyScorer';
import { DEFAULT_ANOMALY_CONFIG } from '../src/scoring/defaults';
import { ScoringEventInput } from '../src/scoring/types';

function makeEvent(
  id: string,
  eventType: string,
  offsetSec: number,
  options: {
    questionId?: string | null;
    category?: string;
    metadata?: Record<string, unknown>;
  } = {}
): ScoringEventInput {
  return {
    id,
    questionId: options.questionId ?? null,
    eventType,
    category: options.category ?? 'BEHAVIORAL',
    timestamp: new Date(Date.UTC(2026, 0, 1, 10, 0, offsetSec)),
    metadata: options.metadata ?? {},
  };
}

describe('evaluateAttemptIntegrity', () => {
  it('returns score 0 and LOW risk for a normal, clean MCQ attempt', () => {
    const events: ScoringEventInput[] = [
      makeEvent('e1', 'question_viewed', 0, { questionId: 'q1' }),
      makeEvent('e2', 'option_selected', 12, { questionId: 'q1', metadata: { timeOnQuestionMs: 12000 } }),
      makeEvent('e3', 'question_viewed', 13, { questionId: 'q2' }),
      makeEvent('e4', 'option_selected', 30, { questionId: 'q2', metadata: { timeOnQuestionMs: 17000 } }),
    ];

    const result = evaluateAttemptIntegrity(events);
    expect(result.score).toBe(0);
    expect(result.riskLevel).toBe('LOW');
    expect(result.contributions).toHaveLength(0);
    expect(result.metrics.averageQuestionTimeMs).toBe(14500);
  });

  it('tolerates single minor slips under human-in-the-loop free allowances', () => {
    const events: ScoringEventInput[] = [
      makeEvent('e1', 'tab_hidden', 5, { category: 'INTEGRITY' }),
      makeEvent('e2', 'tab_visible', 8, { category: 'INTEGRITY', metadata: { durationMs: 3000 } }),
      makeEvent('e3', 'context_menu_blocked', 12, { category: 'INTEGRITY' }),
      makeEvent('e4', 'question_viewed', 15, { questionId: 'q1' }),
      makeEvent('e5', 'option_selected', 17, { questionId: 'q1', metadata: { timeOnQuestionMs: 2000 } }),
    ];

    const result = evaluateAttemptIntegrity(events);
    expect(result.score).toBe(0);
    expect(result.riskLevel).toBe('LOW');
    expect(result.contributions).toHaveLength(0);
    expect(result.metrics.tabSwitchCount).toBe(1);
    expect(result.metrics.contextMenuCount).toBe(1);
    expect(result.metrics.fastResponseCount).toBe(1);
  });

  it('scores repeated tab switches and extended away duration with traceable eventIds', () => {
    const events: ScoringEventInput[] = [
      makeEvent('t1', 'tab_hidden', 10, { category: 'INTEGRITY' }),
      makeEvent('t2', 'tab_visible', 25, { category: 'INTEGRITY', metadata: { durationMs: 15000 } }),
      makeEvent('t3', 'tab_hidden', 40, { category: 'INTEGRITY' }),
      makeEvent('t4', 'tab_visible', 55, { category: 'INTEGRITY', metadata: { durationMs: 15000 } }),
      makeEvent('t5', 'tab_hidden', 70, { category: 'INTEGRITY' }),
      makeEvent('t6', 'tab_visible', 75, { category: 'INTEGRITY', metadata: { durationMs: 5000 } }),
    ];

    const result = evaluateAttemptIntegrity(events);
    // 3 tab switches - 1 free = 2 scored * 8 = 16
    // Total away = 35000ms; excess over 10000ms = 25000ms => ceil(25000/15000) = 2 blocks * 5 = 10
    // Total = 26 => MEDIUM
    expect(result.score).toBe(26);
    expect(result.riskLevel).toBe('MEDIUM');

    const tabRule = result.contributions.find((c) => c.ruleId === 'TAB_SWITCH_REPEATED');
    expect(tabRule).toBeDefined();
    expect(tabRule?.pointsAwarded).toBe(16);
    expect(tabRule?.eventIds).toEqual(['t1', 't3', 't5']);

    const awayRule = result.contributions.find((c) => c.ruleId === 'EXTENDED_AWAY_DURATION');
    expect(awayRule).toBeDefined();
    expect(awayRule?.pointsAwarded).toBe(10);
    expect(awayRule?.eventIds).toEqual(['t2', 't4', 't6']);
  });

  it('detects answer-change bursts, fast responses, and prolonged idle intervals', () => {
    const events: ScoringEventInput[] = [
      makeEvent('q1v', 'question_viewed', 0, { questionId: 'q1' }),
      makeEvent('q1s', 'option_selected', 1, { questionId: 'q1', metadata: { timeOnQuestionMs: 1000 } }),
      makeEvent('q2v', 'question_viewed', 2, { questionId: 'q2' }),
      makeEvent('q2s', 'option_selected', 3, { questionId: 'q2', metadata: { timeOnQuestionMs: 1000 } }),
      // 4 option_changed events within 10s => 1 burst
      makeEvent('c1', 'option_changed', 10, { questionId: 'q2' }),
      makeEvent('c2', 'option_changed', 12, { questionId: 'q2' }),
      makeEvent('c3', 'option_changed', 15, { questionId: 'q2' }),
      makeEvent('c4', 'option_changed', 18, { questionId: 'q2' }),
      // 1 prolonged idle
      makeEvent('i1', 'idle_prolonged', 70, { questionId: 'q3', metadata: { durationMs: 50000 } }),
    ];

    const result = evaluateAttemptIntegrity(events);
    // Fast responses: 2 - 1 free = 1 * 7 = 7
    // Burst: 1 * 8 = 8
    // Idle: 1 * 5 = 5
    // Total = 20 (LOW)
    expect(result.score).toBe(20);
    expect(result.riskLevel).toBe('LOW');
    expect(result.metrics.fastResponseCount).toBe(2);
    expect(result.metrics.answerBurstCount).toBe(1);
    expect(result.metrics.prolongedIdleCount).toBe(1);
  });

  it('escalates to HIGH risk on session mismatches, concurrent sessions, and fullscreen exits', () => {
    const events: ScoringEventInput[] = [
      makeEvent('fs1', 'fullscreen_exited', 5, { category: 'INTEGRITY' }),
      makeEvent('fs2', 'fullscreen_exited', 20, { category: 'INTEGRITY' }),
      makeEvent('sm1', 'session_mismatch', 30, { category: 'SESSION' }),
      makeEvent('cs1', 'concurrent_session_detected', 35, { category: 'SESSION' }),
      makeEvent('sh1', 'restricted_shortcut', 40, { category: 'INTEGRITY', metadata: { shortcut: 'Ctrl+C' } }),
      makeEvent('sh2', 'restricted_shortcut', 45, { category: 'INTEGRITY', metadata: { shortcut: 'F12' } }),
    ];

    const result = evaluateAttemptIntegrity(events);
    // Fullscreen: 2 * 10 = 20
    // Session mismatch: 1 * 15 = 15
    // Concurrent: 1 * 20 = 20
    // Restricted: (2 - 1) * 6 = 6
    // Total = 61 => HIGH
    expect(result.score).toBe(61);
    expect(result.riskLevel).toBe('HIGH');
  });

  it('caps total score at 100 and respects custom instructor anomaly config', () => {
    const events: ScoringEventInput[] = [
      makeEvent('t1', 'tab_hidden', 1, { category: 'INTEGRITY' }),
      makeEvent('t2', 'tab_hidden', 2, { category: 'INTEGRITY' }),
      makeEvent('fs1', 'fullscreen_exited', 3, { category: 'INTEGRITY' }),
      makeEvent('sm1', 'session_mismatch', 4, { category: 'SESSION' }),
      makeEvent('cs1', 'concurrent_session_detected', 5, { category: 'SESSION' }),
    ];

    const customConfig = {
      ...DEFAULT_ANOMALY_CONFIG,
      tabSwitchFreeAllowance: 0,
      tabSwitchWeight: 30,
      tabSwitchMaxPoints: 60,
      fullscreenExitWeight: 40,
      fullscreenExitMaxPoints: 40,
      highRiskThreshold: 50,
    };

    const result = evaluateAttemptIntegrity(events, customConfig);
    expect(result.score).toBe(100);
    expect(result.riskLevel).toBe('HIGH');
  });
});
