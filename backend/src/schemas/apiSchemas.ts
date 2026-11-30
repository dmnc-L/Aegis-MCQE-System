import { z } from 'zod';

export const anomalyConfigSchema = z.object({
  tabSwitchFreeAllowance: z.number().int().min(0).max(10),
  tabSwitchWeight: z.number().int().min(0).max(50),
  tabSwitchMaxPoints: z.number().int().min(0).max(100),

  awayDurationThresholdMs: z.number().int().min(1000).max(300000),
  awayDurationBlockMs: z.number().int().min(1000).max(300000),
  awayDurationWeight: z.number().int().min(0).max(50),
  awayDurationMaxPoints: z.number().int().min(0).max(100),

  fullscreenExitWeight: z.number().int().min(0).max(50),
  fullscreenExitMaxPoints: z.number().int().min(0).max(100),

  restrictedActionFreeAllowance: z.number().int().min(0).max(10),
  restrictedActionWeight: z.number().int().min(0).max(50),
  restrictedActionMaxPoints: z.number().int().min(0).max(100),

  minQuestionTimeMs: z.number().int().min(500).max(60000),
  fastResponseFreeAllowance: z.number().int().min(0).max(20),
  fastResponseWeight: z.number().int().min(0).max(50),
  fastResponseMaxPoints: z.number().int().min(0).max(100),

  answerBurstWindowMs: z.number().int().min(2000).max(120000),
  answerBurstThreshold: z.number().int().min(2).max(20),
  answerBurstWeight: z.number().int().min(0).max(50),
  answerBurstMaxPoints: z.number().int().min(0).max(100),

  idleThresholdMs: z.number().int().min(5000).max(600000),
  idleWeight: z.number().int().min(0).max(50),
  idleMaxPoints: z.number().int().min(0).max(100),

  sessionMismatchWeight: z.number().int().min(0).max(50),
  sessionMismatchMaxPoints: z.number().int().min(0).max(100),

  concurrentSessionWeight: z.number().int().min(0).max(50),
  concurrentSessionMaxPoints: z.number().int().min(0).max(100),

  mediumRiskThreshold: z.number().int().min(1).max(99),
  highRiskThreshold: z.number().int().min(2).max(100),
});

export const startAttemptSchema = z.object({
  examId: z.string().min(1),
  studentId: z.string().trim().min(2).max(100),
  studentName: z.string().trim().max(120).optional(),
  consentAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Explicit privacy consent is required before starting the exam.' }),
  }),
});

export const telemetryEventItemSchema = z.object({
  attempt_id: z.string().min(1),
  question_id: z.string().min(1).nullable().optional(),
  event_type: z.enum([
    'question_viewed',
    'option_selected',
    'option_changed',
    'question_submitted',
    'tab_hidden',
    'tab_visible',
    'window_blur',
    'window_focus',
    'fullscreen_exited',
    'context_menu_blocked',
    'restricted_shortcut',
    'idle_prolonged',
    'pointer_activity_pattern',
    'keyboard_activity_pattern',
    'session_mismatch',
    'concurrent_session_detected',
  ]),
  category: z.enum(['INTEGRITY', 'BEHAVIORAL', 'SESSION']).optional(),
  timestamp: z.string().datetime().optional(),
  metadata: z
    .record(z.union([z.string().max(120), z.number(), z.boolean(), z.null()]))
    .optional()
    .default({}),
});

export const telemetryBatchSchema = z.object({
  sessionToken: z.string().min(8),
  events: z.array(telemetryEventItemSchema).min(1).max(50),
});

export const heartbeatSchema = z.object({
  sessionToken: z.string().min(8),
});

export const submitAttemptSchema = z.object({
  sessionToken: z.string().min(8),
  answers: z.record(z.number().int().min(0).max(10)),
});

export const createExamSchema = z.object({
  title: z.string().min(3).max(160),
  description: z.string().min(3).max(1000),
  durationMinutes: z.number().int().min(1).max(240),
  requireFullscreen: z.boolean().default(true),
  isPublished: z.boolean().default(true),
  anomalyConfig: anomalyConfigSchema.partial().optional(),
  questions: z
    .array(
      z.object({
        prompt: z.string().min(3).max(1000),
        options: z.array(z.string().min(1).max(300)).min(2).max(6),
        correctIndex: z.number().int().min(0).max(5),
        points: z.number().int().min(1).max(20).default(1),
      })
    )
    .min(1)
    .max(100),
});

export const reviewUpdateSchema = z.object({
  reviewStatus: z.enum(['Under Review', 'Cleared', 'Escalated']),
  reviewNote: z.string().max(2000).default(''),
});
