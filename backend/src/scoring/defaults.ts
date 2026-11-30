import { AnomalyConfig } from './types';

export const DEFAULT_ANOMALY_CONFIG: AnomalyConfig = {
  // Human-in-the-loop tolerance: 1 accidental tab switch or shortcut does not immediately penalize
  tabSwitchFreeAllowance: 1,
  tabSwitchWeight: 8,
  tabSwitchMaxPoints: 24,

  awayDurationThresholdMs: 10_000,
  awayDurationBlockMs: 15_000,
  awayDurationWeight: 5,
  awayDurationMaxPoints: 20,

  fullscreenExitWeight: 10,
  fullscreenExitMaxPoints: 20,

  restrictedActionFreeAllowance: 1,
  restrictedActionWeight: 6,
  restrictedActionMaxPoints: 18,

  minQuestionTimeMs: 4_000,
  fastResponseFreeAllowance: 1,
  fastResponseWeight: 7,
  fastResponseMaxPoints: 21,

  answerBurstWindowMs: 20_000,
  answerBurstThreshold: 4,
  answerBurstWeight: 8,
  answerBurstMaxPoints: 16,

  idleThresholdMs: 45_000,
  idleWeight: 5,
  idleMaxPoints: 15,

  sessionMismatchWeight: 15,
  sessionMismatchMaxPoints: 30,

  concurrentSessionWeight: 20,
  concurrentSessionMaxPoints: 30,

  mediumRiskThreshold: 25,
  highRiskThreshold: 60,
};
