export type UserRole = 'student' | 'instructor';

export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH';
export type ReviewStatus = 'Under Review' | 'Cleared' | 'Escalated';
export type TelemetryCategory = 'INTEGRITY' | 'BEHAVIORAL' | 'SESSION';

export interface PrivacyPolicy {
  version: string;
  retentionDays: number;
  humanInTheLoopDefault: boolean;
  cameraOrMicCollected: boolean;
  screenRecordingCollected: boolean;
  rawKeystrokesCollected: boolean;
  collectedSignals: Array<{
    name: string;
    description: string;
    purpose: string;
  }>;
  privacyGuarantees: string[];
}

export interface ExamSummary {
  id: string;
  title: string;
  description: string;
  durationMinutes: number;
  requireFullscreen: boolean;
  questionCount: number;
  createdAt: string;
}

export interface StudentQuestion {
  id: string;
  orderIndex: number;
  prompt: string;
  options: string[];
  points: number;
}

export interface StudentExamDetail {
  id: string;
  title: string;
  description: string;
  durationMinutes: number;
  requireFullscreen: boolean;
  questions: StudentQuestion[];
}

export interface StartAttemptResponse {
  attemptId: string;
  sessionToken: string;
  studentId: string;
  studentName: string | null;
  studentIdHash: string;
  startedAt: string;
  existingAnswers: Record<string, number>;
  concurrentSessionWarning: boolean;
}

export interface SubmitAttemptResponse {
  attemptId: string;
  mcqScore: number;
  mcqMaxScore: number;
  answeredCount: number;
  totalQuestions: number;
  submittedAt: string;
  reviewStatus: ReviewStatus;
  retentionExpiresAt: string;
}

export interface AnomalyConfig {
  tabSwitchFreeAllowance: number;
  tabSwitchWeight: number;
  tabSwitchMaxPoints: number;
  awayDurationThresholdMs: number;
  awayDurationBlockMs: number;
  awayDurationWeight: number;
  awayDurationMaxPoints: number;
  fullscreenExitWeight: number;
  fullscreenExitMaxPoints: number;
  restrictedActionFreeAllowance: number;
  restrictedActionWeight: number;
  restrictedActionMaxPoints: number;
  minQuestionTimeMs: number;
  fastResponseFreeAllowance: number;
  fastResponseWeight: number;
  fastResponseMaxPoints: number;
  answerBurstWindowMs: number;
  answerBurstThreshold: number;
  answerBurstWeight: number;
  answerBurstMaxPoints: number;
  idleThresholdMs: number;
  idleWeight: number;
  idleMaxPoints: number;
  sessionMismatchWeight: number;
  sessionMismatchMaxPoints: number;
  concurrentSessionWeight: number;
  concurrentSessionMaxPoints: number;
  mediumRiskThreshold: number;
  highRiskThreshold: number;
}

export interface InstructorExam {
  id: string;
  title: string;
  description: string;
  durationMinutes: number;
  requireFullscreen: boolean;
  isPublished: boolean;
  anomalyConfig: AnomalyConfig;
  attemptCount: number;
  createdAt: string;
  questions: Array<{
    id: string;
    orderIndex: number;
    prompt: string;
    options: string[];
    correctIndex: number;
    points: number;
  }>;
}

export interface AttemptListItem {
  id: string;
  examId: string;
  examTitle: string;
  studentId: string;
  studentName: string | null;
  studentIdHash: string;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  mcqScore: number | null;
  mcqMaxScore: number | null;
  integrityScore: number;
  riskLevel: RiskLevel;
  reviewStatus: ReviewStatus;
  reviewNote: string;
  reviewedAt: string | null;
  eventCount: number;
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

export interface InspectedEvent {
  id: string;
  questionId: string | null;
  questionNumber: number | null;
  questionPrompt: string | null;
  eventType: string;
  category: TelemetryCategory;
  timestamp: string;
  metadata: Record<string, unknown>;
}

export interface AttemptInspectionDetail {
  id: string;
  examId: string;
  examTitle: string;
  studentId: string;
  studentName: string | null;
  studentIdHash: string;
  consentAcceptedAt: string;
  consentVersion: string;
  status: string;
  startedAt: string;
  submittedAt: string | null;
  lastHeartbeatAt: string;
  retentionExpiresAt: string;
  mcqScore: number | null;
  mcqMaxScore: number | null;
  integrityScore: number;
  riskLevel: RiskLevel;
  reviewStatus: ReviewStatus;
  reviewNote: string;
  reviewedAt: string | null;
  metrics: AttemptMetrics;
  contributions: ScoreContribution[];
  events: InspectedEvent[];
}
