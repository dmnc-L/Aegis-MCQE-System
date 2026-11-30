export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';

export type TelemetryCategory = 'INTEGRITY' | 'BEHAVIORAL' | 'SESSION';

export type TelemetryEventType =
  | 'question_viewed'
  | 'option_selected'
  | 'option_changed'
  | 'question_submitted'
  | 'tab_hidden'
  | 'tab_visible'
  | 'window_blur'
  | 'window_focus'
  | 'fullscreen_exited'
  | 'context_menu_blocked'
  | 'restricted_shortcut'
  | 'idle_prolonged'
  | 'pointer_activity_pattern'
  | 'keyboard_activity_pattern'
  | 'session_mismatch'
  | 'concurrent_session_detected';

export interface ScoringEventInput {
  id: string;
  questionId: string | null;
  eventType: string;
  category: string;
  timestamp: Date | string;
  metadata: Record<string, unknown>;
}

export interface AnomalyConfig {
  // Browser & Focus Integrity
  tabSwitchFreeAllowance: number; // Minor slip tolerance before scoring
  tabSwitchWeight: number;
  tabSwitchMaxPoints: number;

  awayDurationThresholdMs: number; // e.g., 10000ms away triggers points per block
  awayDurationBlockMs: number; // e.g., every 15000ms away
  awayDurationWeight: number;
  awayDurationMaxPoints: number;

  fullscreenExitWeight: number;
  fullscreenExitMaxPoints: number;

  restrictedActionFreeAllowance: number; // context menu + restricted shortcuts
  restrictedActionWeight: number;
  restrictedActionMaxPoints: number;

  // Behavioral MCQ Telemetry
  minQuestionTimeMs: number; // Below this is considered unusually fast
  fastResponseFreeAllowance: number;
  fastResponseWeight: number;
  fastResponseMaxPoints: number;

  answerBurstWindowMs: number; // e.g., 20000ms window
  answerBurstThreshold: number; // e.g., >= 4 option changes in window
  answerBurstWeight: number;
  answerBurstMaxPoints: number;

  idleThresholdMs: number; // e.g., 45000ms prolonged idle
  idleWeight: number;
  idleMaxPoints: number;

  // Session Integrity
  sessionMismatchWeight: number;
  sessionMismatchMaxPoints: number;

  concurrentSessionWeight: number;
  concurrentSessionMaxPoints: number;

  // Risk Band Cutoffs
  mediumRiskThreshold: number; // Default 25
  highRiskThreshold: number; // Default 60
}

export interface ScoreContribution {
  ruleId: string;
  label: string;
  category: TelemetryCategory;
  occurrences: number;
  scoredOccurrences: number;
  thresholdDescription: string;
  weightPerUnit: number;
  pointsAwarded: number;
  maxPoints: number;
  explanation: string;
  eventIds: string[];
}

export interface AttemptMetrics {
  totalEvents: number;
  tabSwitchCount: number;
  windowBlurCount: number;
  totalAwayDurationMs: number;
  fullscreenExitCount: number;
  restrictedShortcutCount: number;
  contextMenuCount: number;
  fastResponseCount: number;
  answerChangeCount: number;
  answerBurstCount: number;
  prolongedIdleCount: number;
  sessionMismatchCount: number;
  concurrentSessionCount: number;
  averageQuestionTimeMs: number | null;
}

export interface IntegrityScoreResult {
  score: number; // 0 - 100
  riskLevel: RiskLevel;
  contributions: ScoreContribution[];
  metrics: AttemptMetrics;
}
