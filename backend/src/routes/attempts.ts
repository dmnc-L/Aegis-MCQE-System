import { Request, Router } from 'express';
import { prisma } from '../lib/prisma';
import {
  computeRetentionExpiry,
  generateSessionToken,
  hashClientAttribute,
  PRIVACY_POLICY_VERSION,
  pseudonymizeStudentId,
} from '../lib/privacy';
import { heartbeatRateLimiter, telemetryRateLimiter } from '../middleware/rateLimit';
import { validateBody } from '../middleware/validate';
import {
  heartbeatSchema,
  startAttemptSchema,
  submitAttemptSchema,
  telemetryBatchSchema,
} from '../schemas/apiSchemas';
import { evaluateAttemptIntegrity } from '../scoring/anomalyScorer';
import { DEFAULT_ANOMALY_CONFIG } from '../scoring/defaults';
import { AnomalyConfig, TelemetryCategory } from '../scoring/types';

export const attemptsRouter = Router();

function getClientHashes(req: Request) {
  const rawIp = req.ip || req.socket.remoteAddress || 'unknown';
  const rawUa = req.get('user-agent') || 'unknown';
  return {
    ipHash: hashClientAttribute(rawIp),
    userAgentHash: hashClientAttribute(rawUa),
  };
}

function inferCategory(eventType: string): TelemetryCategory {
  if (
    eventType === 'tab_hidden' ||
    eventType === 'tab_visible' ||
    eventType === 'window_blur' ||
    eventType === 'window_focus' ||
    eventType === 'fullscreen_exited' ||
    eventType === 'context_menu_blocked' ||
    eventType === 'restricted_shortcut'
  ) {
    return 'INTEGRITY';
  }
  if (eventType === 'session_mismatch' || eventType === 'concurrent_session_detected') {
    return 'SESSION';
  }
  return 'BEHAVIORAL';
}

async function recomputeAttemptScore(attemptId: string, anomalyConfigJson: string) {
  const events = await prisma.telemetryEvent.findMany({
    where: { attemptId },
    orderBy: { timestamp: 'asc' },
  });

  let config: Partial<AnomalyConfig> = DEFAULT_ANOMALY_CONFIG;
  try {
    config = { ...DEFAULT_ANOMALY_CONFIG, ...JSON.parse(anomalyConfigJson) };
  } catch {
    config = DEFAULT_ANOMALY_CONFIG;
  }

  const result = evaluateAttemptIntegrity(
    events.map((e) => ({
      id: e.id,
      questionId: e.questionId,
      eventType: e.eventType,
      category: e.category,
      timestamp: e.timestamp,
      metadata: JSON.parse(e.metadataJson || '{}'),
    })),
    config
  );

  await prisma.attempt.update({
    where: { id: attemptId },
    data: {
      integrityScore: result.score,
      riskLevel: result.riskLevel,
      scoreBreakdownJson: JSON.stringify(result.contributions),
    },
  });

  return result;
}

attemptsRouter.post('/start', validateBody(startAttemptSchema), async (req, res, next) => {
  try {
    const { examId, studentId, studentName } = req.body;
    const exam = await prisma.exam.findUnique({ where: { id: examId } });
    if (!exam || !exam.isPublished) {
      res.status(404).json({ error: 'Exam not found' });
      return;
    }

    const normalizedName = studentName && studentName.trim().length > 0 ? studentName.trim() : null;
    const studentIdHash = pseudonymizeStudentId(studentId);
    const { ipHash, userAgentHash } = getClientHashes(req);
    const sessionToken = generateSessionToken();

    // Check for concurrent active attempt for the same exam & student
    const existingActive = await prisma.attempt.findFirst({
      where: {
        examId,
        studentIdHash,
        status: 'IN_PROGRESS',
      },
      orderBy: { startedAt: 'desc' },
    });

    if (existingActive) {
      await prisma.telemetryEvent.create({
        data: {
          attemptId: existingActive.id,
          studentIdHash,
          questionId: null,
          eventType: 'concurrent_session_detected',
          category: 'SESSION',
          timestamp: new Date(),
          metadataJson: JSON.stringify({
            reason: 'new_session_started_while_in_progress',
          }),
        },
      });

      const updatedAttempt = await prisma.attempt.update({
        where: { id: existingActive.id },
        data: {
          sessionToken,
          lastHeartbeatAt: new Date(),
          ...(normalizedName ? { studentName: normalizedName } : {}),
        },
      });

      await recomputeAttemptScore(updatedAttempt.id, exam.anomalyConfigJson);

      res.status(200).json({
        attemptId: updatedAttempt.id,
        sessionToken,
        studentId: updatedAttempt.studentId,
        studentName: updatedAttempt.studentName,
        studentIdHash,
        startedAt: updatedAttempt.startedAt,
        existingAnswers: JSON.parse(updatedAttempt.answersJson || '{}'),
        concurrentSessionWarning: true,
      });
      return;
    }

    const attempt = await prisma.attempt.create({
      data: {
        examId,
        studentId,
        studentName: normalizedName,
        studentIdHash,
        consentAcceptedAt: new Date(),
        consentVersion: PRIVACY_POLICY_VERSION,
        sessionToken,
        ipHash,
        userAgentHash,
        status: 'IN_PROGRESS',
        retentionExpiresAt: computeRetentionExpiry(),
      },
    });

    res.status(201).json({
      attemptId: attempt.id,
      sessionToken,
      studentId: attempt.studentId,
      studentName: attempt.studentName,
      studentIdHash,
      startedAt: attempt.startedAt,
      existingAnswers: {},
      concurrentSessionWarning: false,
    });
  } catch (err) {
    next(err);
  }
});

attemptsRouter.post(
  '/:attemptId/telemetry',
  telemetryRateLimiter,
  validateBody(telemetryBatchSchema),
  async (req, res, next) => {
    try {
      const attemptId = String(req.params.attemptId);
      const { sessionToken, events } = req.body;

      const attempt = await prisma.attempt.findUnique({
        where: { id: attemptId },
        include: { exam: true },
      });

      if (!attempt) {
        res.status(404).json({ error: 'Attempt not found' });
        return;
      }

      if (attempt.status !== 'IN_PROGRESS') {
        res.status(409).json({ error: 'Attempt is already submitted; telemetry is closed.' });
        return;
      }

      const toInsert = events.map((ev: (typeof events)[number]) => ({
        attemptId: attempt.id,
        studentIdHash: attempt.studentIdHash,
        questionId: ev.question_id ?? null,
        eventType: ev.event_type,
        category: ev.category ?? inferCategory(ev.event_type),
        timestamp: ev.timestamp ? new Date(ev.timestamp) : new Date(),
        metadataJson: JSON.stringify(ev.metadata ?? {}),
      }));

      if (attempt.sessionToken !== sessionToken) {
        toInsert.push({
          attemptId: attempt.id,
          studentIdHash: attempt.studentIdHash,
          questionId: null,
          eventType: 'concurrent_session_detected',
          category: 'SESSION',
          timestamp: new Date(),
          metadataJson: JSON.stringify({ reason: 'telemetry_session_token_mismatch' }),
        });
      }

      await prisma.telemetryEvent.createMany({ data: toInsert });

      const result = await recomputeAttemptScore(attempt.id, attempt.exam.anomalyConfigJson);

      const warningLevel =
        result.riskLevel === 'HIGH'
          ? 'escalated'
          : result.riskLevel === 'MEDIUM'
            ? 'reminder'
            : 'none';

      res.status(202).json({
        accepted: toInsert.length,
        warningLevel,
        riskLevel: result.riskLevel,
      });
    } catch (err) {
      next(err);
    }
  }
);

attemptsRouter.post(
  '/:attemptId/heartbeat',
  heartbeatRateLimiter,
  validateBody(heartbeatSchema),
  async (req, res, next) => {
    try {
      const attemptId = String(req.params.attemptId);
      const { sessionToken } = req.body;

      const attempt = await prisma.attempt.findUnique({
        where: { id: attemptId },
        include: { exam: true },
      });

      if (!attempt) {
        res.status(404).json({ error: 'Attempt not found' });
        return;
      }

      if (attempt.status !== 'IN_PROGRESS') {
        res.status(409).json({ error: 'Attempt already submitted' });
        return;
      }

      const { ipHash, userAgentHash } = getClientHashes(req);
      let anomalyLogged = false;

      if (attempt.sessionToken !== sessionToken) {
        anomalyLogged = true;
        await prisma.telemetryEvent.create({
          data: {
            attemptId: attempt.id,
            studentIdHash: attempt.studentIdHash,
            questionId: null,
            eventType: 'concurrent_session_detected',
            category: 'SESSION',
            timestamp: new Date(),
            metadataJson: JSON.stringify({ reason: 'heartbeat_session_token_mismatch' }),
          },
        });
      }

      if (attempt.ipHash !== ipHash || attempt.userAgentHash !== userAgentHash) {
        anomalyLogged = true;
        await prisma.telemetryEvent.create({
          data: {
            attemptId: attempt.id,
            studentIdHash: attempt.studentIdHash,
            questionId: null,
            eventType: 'session_mismatch',
            category: 'SESSION',
            timestamp: new Date(),
            metadataJson: JSON.stringify({
              ipChanged: attempt.ipHash !== ipHash,
              userAgentChanged: attempt.userAgentHash !== userAgentHash,
            }),
          },
        });
      }

      await prisma.attempt.update({
        where: { id: attempt.id },
        data: { lastHeartbeatAt: new Date() },
      });

      if (anomalyLogged) {
        await recomputeAttemptScore(attempt.id, attempt.exam.anomalyConfigJson);
      }

      res.json({
        ok: true,
        serverTime: new Date().toISOString(),
        anomalyLogged,
      });
    } catch (err) {
      next(err);
    }
  }
);

attemptsRouter.post(
  '/:attemptId/submit',
  validateBody(submitAttemptSchema),
  async (req, res, next) => {
    try {
      const attemptId = String(req.params.attemptId);
      const { sessionToken, answers } = req.body;

      const attempt = await prisma.attempt.findUnique({
        where: { id: attemptId },
        include: {
          exam: {
            include: { questions: true },
          },
        },
      });

      if (!attempt) {
        res.status(404).json({ error: 'Attempt not found' });
        return;
      }

      if (attempt.status === 'SUBMITTED') {
        res.json({
          attemptId: attempt.id,
          mcqScore: attempt.mcqScore,
          mcqMaxScore: attempt.mcqMaxScore,
          answeredCount: Object.keys(JSON.parse(attempt.answersJson || '{}')).length,
          totalQuestions: attempt.exam.questions.length,
          submittedAt: attempt.submittedAt,
          reviewStatus: attempt.reviewStatus,
        });
        return;
      }

      if (attempt.sessionToken !== sessionToken) {
        await prisma.telemetryEvent.create({
          data: {
            attemptId: attempt.id,
            studentIdHash: attempt.studentIdHash,
            questionId: null,
            eventType: 'concurrent_session_detected',
            category: 'SESSION',
            timestamp: new Date(),
            metadataJson: JSON.stringify({ reason: 'submit_session_token_mismatch' }),
          },
        });
      }

      let mcqScore = 0;
      let mcqMaxScore = 0;
      for (const q of attempt.exam.questions) {
        mcqMaxScore += q.points;
        if (answers[q.id] === q.correctIndex) {
          mcqScore += q.points;
        }
      }

      const integrity = await recomputeAttemptScore(attempt.id, attempt.exam.anomalyConfigJson);
      const submittedAt = new Date();

      const updated = await prisma.attempt.update({
        where: { id: attempt.id },
        data: {
          status: 'SUBMITTED',
          submittedAt,
          answersJson: JSON.stringify(answers),
          mcqScore,
          mcqMaxScore,
          integrityScore: integrity.score,
          riskLevel: integrity.riskLevel,
          scoreBreakdownJson: JSON.stringify(integrity.contributions),
          reviewStatus: integrity.riskLevel === 'LOW' ? 'Cleared' : 'Under Review',
        },
      });

      res.json({
        attemptId: updated.id,
        mcqScore,
        mcqMaxScore,
        answeredCount: Object.keys(answers).length,
        totalQuestions: attempt.exam.questions.length,
        submittedAt: updated.submittedAt,
        reviewStatus: updated.reviewStatus,
        retentionExpiresAt: updated.retentionExpiresAt,
      });
    } catch (err) {
      next(err);
    }
  }
);
