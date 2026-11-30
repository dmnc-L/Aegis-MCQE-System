import { DEFAULT_ANOMALY_CONFIG } from './defaults';
import {
  AnomalyConfig,
  AttemptMetrics,
  IntegrityScoreResult,
  RiskLevel,
  ScoreContribution,
  ScoringEventInput,
} from './types';

function toMs(ts: Date | string): number {
  return ts instanceof Date ? ts.getTime() : new Date(ts).getTime();
}

function getNumberMeta(metadata: Record<string, unknown>, key: string): number | null {
  const val = metadata[key];
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : null;
}

/**
 * Pure, deterministic, explainable anomaly scoring engine.
 * Every point in the 0-100 integrity score maps directly to a ScoreContribution
 * and its underlying logged telemetry event IDs.
 */
export function evaluateAttemptIntegrity(
  rawEvents: ScoringEventInput[],
  partialConfig: Partial<AnomalyConfig> = {}
): IntegrityScoreResult {
  const config: AnomalyConfig = { ...DEFAULT_ANOMALY_CONFIG, ...partialConfig };
  const events = [...rawEvents].sort((a, b) => toMs(a.timestamp) - toMs(b.timestamp));

  // 1. Tab visibility & window focus/blur
  const tabHiddenEvents = events.filter((e) => e.eventType === 'tab_hidden');
  const windowBlurEvents = events.filter((e) => e.eventType === 'window_blur');
  const awayReturnEvents = events.filter(
    (e) => e.eventType === 'tab_visible' || e.eventType === 'window_focus'
  );

  let totalAwayDurationMs = 0;
  const awayEventIds: string[] = [];
  for (const ev of awayReturnEvents) {
    const dur = getNumberMeta(ev.metadata, 'durationMs');
    if (dur !== null && dur > 0) {
      totalAwayDurationMs += dur;
      awayEventIds.push(ev.id);
    }
  }

  // 2. Fullscreen exits
  const fullscreenExitEvents = events.filter((e) => e.eventType === 'fullscreen_exited');

  // 3. Restricted shortcuts & context menu
  const shortcutEvents = events.filter((e) => e.eventType === 'restricted_shortcut');
  const contextMenuEvents = events.filter((e) => e.eventType === 'context_menu_blocked');
  const restrictedActionEvents = [...shortcutEvents, ...contextMenuEvents];

  // 4. Question timing & fast responses
  const lastViewByQuestion = new Map<string, number>();
  const questionResponseTimesMs: number[] = [];
  const fastResponseEventIds: string[] = [];

  for (const ev of events) {
    if (!ev.questionId) continue;
    const t = toMs(ev.timestamp);
    if (ev.eventType === 'question_viewed') {
      lastViewByQuestion.set(ev.questionId, t);
    } else if (ev.eventType === 'option_selected' || ev.eventType === 'question_submitted') {
      const metaDuration = getNumberMeta(ev.metadata, 'timeOnQuestionMs');
      const viewedAt = lastViewByQuestion.get(ev.questionId);
      const elapsed = metaDuration ?? (viewedAt !== undefined ? Math.max(0, t - viewedAt) : null);

      if (elapsed !== null) {
        questionResponseTimesMs.push(elapsed);
        if (elapsed < config.minQuestionTimeMs && ev.eventType === 'option_selected') {
          fastResponseEventIds.push(ev.id);
        }
      }
    }
  }

  const averageQuestionTimeMs =
    questionResponseTimesMs.length > 0
      ? Math.round(
          questionResponseTimesMs.reduce((sum, v) => sum + v, 0) / questionResponseTimesMs.length
        )
      : null;

  // 5. Answer-change bursts (sliding window over option_changed events)
  const optionChangedEvents = events.filter((e) => e.eventType === 'option_changed');
  const burstWindows: string[][] = [];
  let windowStartIdx = 0;

  for (let i = 0; i < optionChangedEvents.length; i++) {
    const currentMs = toMs(optionChangedEvents[i].timestamp);
    while (
      windowStartIdx < i &&
      currentMs - toMs(optionChangedEvents[windowStartIdx].timestamp) > config.answerBurstWindowMs
    ) {
      windowStartIdx++;
    }
    const windowSize = i - windowStartIdx + 1;
    if (windowSize >= config.answerBurstThreshold) {
      const ids = optionChangedEvents.slice(windowStartIdx, i + 1).map((e) => e.id);
      burstWindows.push(ids);
      // Advance windowStartIdx past this burst so the same cluster isn't double-counted
      windowStartIdx = i + 1;
    }
  }

  // 6. Prolonged idle intervals
  const idleEvents = events.filter((e) => {
    if (e.eventType !== 'idle_prolonged') return false;
    const dur = getNumberMeta(e.metadata, 'durationMs');
    return dur === null || dur >= config.idleThresholdMs;
  });

  // 7. Session integrity
  const sessionMismatchEvents = events.filter((e) => e.eventType === 'session_mismatch');
  const concurrentSessionEvents = events.filter(
    (e) => e.eventType === 'concurrent_session_detected'
  );

  // Build explainable contributions
  const contributions: ScoreContribution[] = [];

  // Rule: Repeated Tab Switches
  const tabCount = tabHiddenEvents.length;
  const scoredTabs = Math.max(0, tabCount - config.tabSwitchFreeAllowance);
  if (scoredTabs > 0 && config.tabSwitchWeight > 0) {
    const pts = Math.min(config.tabSwitchMaxPoints, scoredTabs * config.tabSwitchWeight);
    contributions.push({
      ruleId: 'TAB_SWITCH_REPEATED',
      label: 'Repeated Tab Switches',
      category: 'INTEGRITY',
      occurrences: tabCount,
      scoredOccurrences: scoredTabs,
      thresholdDescription: `>${config.tabSwitchFreeAllowance} tab switch(es)`,
      weightPerUnit: config.tabSwitchWeight,
      pointsAwarded: pts,
      maxPoints: config.tabSwitchMaxPoints,
      explanation: `${tabCount} tab switch event(s) detected (${config.tabSwitchFreeAllowance} tolerated as minor slip; ${scoredTabs} scored).`,
      eventIds: tabHiddenEvents.map((e) => e.id),
    });
  }

  // Rule: Extended Away Duration
  if (
    totalAwayDurationMs > config.awayDurationThresholdMs &&
    config.awayDurationWeight > 0 &&
    config.awayDurationBlockMs > 0
  ) {
    const excessMs = totalAwayDurationMs - config.awayDurationThresholdMs;
    const blocks = Math.max(1, Math.ceil(excessMs / config.awayDurationBlockMs));
    const pts = Math.min(config.awayDurationMaxPoints, blocks * config.awayDurationWeight);
    contributions.push({
      ruleId: 'EXTENDED_AWAY_DURATION',
      label: 'Extended Time Away From Exam',
      category: 'INTEGRITY',
      occurrences: awayReturnEvents.length,
      scoredOccurrences: blocks,
      thresholdDescription: `>${Math.round(config.awayDurationThresholdMs / 1000)}s total away`,
      weightPerUnit: config.awayDurationWeight,
      pointsAwarded: pts,
      maxPoints: config.awayDurationMaxPoints,
      explanation: `Cumulative ${Math.round(totalAwayDurationMs / 1000)}s spent away from exam tab/window (${blocks} interval block(s) above threshold).`,
      eventIds: awayEventIds,
    });
  }

  // Rule: Fullscreen Exits
  if (fullscreenExitEvents.length > 0 && config.fullscreenExitWeight > 0) {
    const pts = Math.min(
      config.fullscreenExitMaxPoints,
      fullscreenExitEvents.length * config.fullscreenExitWeight
    );
    contributions.push({
      ruleId: 'FULLSCREEN_EXITED',
      label: 'Fullscreen Mode Exited',
      category: 'INTEGRITY',
      occurrences: fullscreenExitEvents.length,
      scoredOccurrences: fullscreenExitEvents.length,
      thresholdDescription: 'Any exit during fullscreen exam',
      weightPerUnit: config.fullscreenExitWeight,
      pointsAwarded: pts,
      maxPoints: config.fullscreenExitMaxPoints,
      explanation: `Exited fullscreen mode ${fullscreenExitEvents.length} time(s) during active exam.`,
      eventIds: fullscreenExitEvents.map((e) => e.id),
    });
  }

  // Rule: Restricted Shortcuts / Context Menu
  const restrictedCount = restrictedActionEvents.length;
  const scoredRestricted = Math.max(0, restrictedCount - config.restrictedActionFreeAllowance);
  if (scoredRestricted > 0 && config.restrictedActionWeight > 0) {
    const pts = Math.min(
      config.restrictedActionMaxPoints,
      scoredRestricted * config.restrictedActionWeight
    );
    contributions.push({
      ruleId: 'RESTRICTED_ACTIONS',
      label: 'Restricted Shortcuts / Context Menu',
      category: 'INTEGRITY',
      occurrences: restrictedCount,
      scoredOccurrences: scoredRestricted,
      thresholdDescription: `>${config.restrictedActionFreeAllowance} blocked action(s)`,
      weightPerUnit: config.restrictedActionWeight,
      pointsAwarded: pts,
      maxPoints: config.restrictedActionMaxPoints,
      explanation: `${restrictedCount} restricted shortcut or right-click attempt(s) logged (${config.restrictedActionFreeAllowance} tolerated).`,
      eventIds: restrictedActionEvents.map((e) => e.id),
    });
  }

  // Rule: Unusually Fast MCQ Responses
  const fastCount = fastResponseEventIds.length;
  const scoredFast = Math.max(0, fastCount - config.fastResponseFreeAllowance);
  if (scoredFast > 0 && config.fastResponseWeight > 0) {
    const pts = Math.min(config.fastResponseMaxPoints, scoredFast * config.fastResponseWeight);
    contributions.push({
      ruleId: 'FAST_RESPONSES',
      label: 'Unusually Fast MCQ Responses',
      category: 'BEHAVIORAL',
      occurrences: fastCount,
      scoredOccurrences: scoredFast,
      thresholdDescription: `<${Math.round(config.minQuestionTimeMs / 1000)}s response time (>${config.fastResponseFreeAllowance} allowed)`,
      weightPerUnit: config.fastResponseWeight,
      pointsAwarded: pts,
      maxPoints: config.fastResponseMaxPoints,
      explanation: `${fastCount} question(s) answered faster than ${config.minQuestionTimeMs}ms minimum reading threshold.`,
      eventIds: fastResponseEventIds,
    });
  }

  // Rule: Answer-Change Bursts
  if (burstWindows.length > 0 && config.answerBurstWeight > 0) {
    const pts = Math.min(
      config.answerBurstMaxPoints,
      burstWindows.length * config.answerBurstWeight
    );
    contributions.push({
      ruleId: 'ANSWER_CHANGE_BURST',
      label: 'Rapid Answer-Change Bursts',
      category: 'BEHAVIORAL',
      occurrences: burstWindows.length,
      scoredOccurrences: burstWindows.length,
      thresholdDescription: `>=${config.answerBurstThreshold} changes within ${Math.round(config.answerBurstWindowMs / 1000)}s`,
      weightPerUnit: config.answerBurstWeight,
      pointsAwarded: pts,
      maxPoints: config.answerBurstMaxPoints,
      explanation: `${burstWindows.length} burst(s) of rapid option switching detected.`,
      eventIds: burstWindows.flat(),
    });
  }

  // Rule: Prolonged Idle Intervals
  if (idleEvents.length > 0 && config.idleWeight > 0) {
    const pts = Math.min(config.idleMaxPoints, idleEvents.length * config.idleWeight);
    contributions.push({
      ruleId: 'PROLONGED_IDLE',
      label: 'Prolonged Idle Intervals',
      category: 'BEHAVIORAL',
      occurrences: idleEvents.length,
      scoredOccurrences: idleEvents.length,
      thresholdDescription: `>=${Math.round(config.idleThresholdMs / 1000)}s inactivity`,
      weightPerUnit: config.idleWeight,
      pointsAwarded: pts,
      maxPoints: config.idleMaxPoints,
      explanation: `${idleEvents.length} prolonged idle interval(s) recorded during active questions.`,
      eventIds: idleEvents.map((e) => e.id),
    });
  }

  // Rule: IP / User-Agent Mismatch
  if (sessionMismatchEvents.length > 0 && config.sessionMismatchWeight > 0) {
    const pts = Math.min(
      config.sessionMismatchMaxPoints,
      sessionMismatchEvents.length * config.sessionMismatchWeight
    );
    contributions.push({
      ruleId: 'SESSION_MISMATCH',
      label: 'IP / User-Agent Mismatch',
      category: 'SESSION',
      occurrences: sessionMismatchEvents.length,
      scoredOccurrences: sessionMismatchEvents.length,
      thresholdDescription: 'Any mid-attempt client hash change',
      weightPerUnit: config.sessionMismatchWeight,
      pointsAwarded: pts,
      maxPoints: config.sessionMismatchMaxPoints,
      explanation: `Client IP or User-Agent hash changed ${sessionMismatchEvents.length} time(s) during attempt.`,
      eventIds: sessionMismatchEvents.map((e) => e.id),
    });
  }

  // Rule: Concurrent Active Sessions
  if (concurrentSessionEvents.length > 0 && config.concurrentSessionWeight > 0) {
    const pts = Math.min(
      config.concurrentSessionMaxPoints,
      concurrentSessionEvents.length * config.concurrentSessionWeight
    );
    contributions.push({
      ruleId: 'CONCURRENT_SESSION',
      label: 'Concurrent Active Session Detected',
      category: 'SESSION',
      occurrences: concurrentSessionEvents.length,
      scoredOccurrences: concurrentSessionEvents.length,
      thresholdDescription: 'Multiple active sessions for same exam/student',
      weightPerUnit: config.concurrentSessionWeight,
      pointsAwarded: pts,
      maxPoints: config.concurrentSessionMaxPoints,
      explanation: `${concurrentSessionEvents.length} concurrent session attempt(s) detected for the same exam.`,
      eventIds: concurrentSessionEvents.map((e) => e.id),
    });
  }

  const rawTotal = contributions.reduce((sum, c) => sum + c.pointsAwarded, 0);
  const score = Math.max(0, Math.min(100, rawTotal));

  let riskLevel: RiskLevel = 'LOW';
  if (score >= config.highRiskThreshold) {
    riskLevel = 'HIGH';
  } else if (score >= config.mediumRiskThreshold) {
    riskLevel = 'MEDIUM';
  }

  const metrics: AttemptMetrics = {
    totalEvents: events.length,
    tabSwitchCount: tabCount,
    windowBlurCount: windowBlurEvents.length,
    totalAwayDurationMs,
    fullscreenExitCount: fullscreenExitEvents.length,
    restrictedShortcutCount: shortcutEvents.length,
    contextMenuCount: contextMenuEvents.length,
    fastResponseCount: fastCount,
    answerChangeCount: optionChangedEvents.length,
    answerBurstCount: burstWindows.length,
    prolongedIdleCount: idleEvents.length,
    sessionMismatchCount: sessionMismatchEvents.length,
    concurrentSessionCount: concurrentSessionEvents.length,
    averageQuestionTimeMs,
  };

  return {
    score,
    riskLevel,
    contributions,
    metrics,
  };
}
