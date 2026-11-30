import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { validateBody } from '../middleware/validate';
import {
  anomalyConfigSchema,
  createExamSchema,
  reviewUpdateSchema,
} from '../schemas/apiSchemas';
import { evaluateAttemptIntegrity } from '../scoring/anomalyScorer';
import { DEFAULT_ANOMALY_CONFIG } from '../scoring/defaults';
import { AnomalyConfig } from '../scoring/types';

export const instructorRouter = Router();

function parseConfig(jsonStr: string): AnomalyConfig {
  try {
    return { ...DEFAULT_ANOMALY_CONFIG, ...JSON.parse(jsonStr) };
  } catch {
    return { ...DEFAULT_ANOMALY_CONFIG };
  }
}

instructorRouter.get('/exams', async (_req, res, next) => {
  try {
    const exams = await prisma.exam.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        questions: { orderBy: { orderIndex: 'asc' } },
        _count: { select: { attempts: true } },
      },
    });

    res.json(
      exams.map((exam) => ({
        id: exam.id,
        title: exam.title,
        description: exam.description,
        durationMinutes: exam.durationMinutes,
        requireFullscreen: exam.requireFullscreen,
        isPublished: exam.isPublished,
        anomalyConfig: parseConfig(exam.anomalyConfigJson),
        attemptCount: exam._count.attempts,
        createdAt: exam.createdAt,
        questions: exam.questions.map((q) => ({
          id: q.id,
          orderIndex: q.orderIndex,
          prompt: q.prompt,
          options: JSON.parse(q.optionsJson) as string[],
          correctIndex: q.correctIndex,
          points: q.points,
        })),
      }))
    );
  } catch (err) {
    next(err);
  }
});

instructorRouter.post('/exams', validateBody(createExamSchema), async (req, res, next) => {
  try {
    const { title, description, durationMinutes, requireFullscreen, isPublished, anomalyConfig, questions } =
      req.body;

    const mergedConfig: AnomalyConfig = {
      ...DEFAULT_ANOMALY_CONFIG,
      ...(anomalyConfig ?? {}),
    };

    const created = await prisma.exam.create({
      data: {
        title,
        description,
        durationMinutes,
        requireFullscreen,
        isPublished,
        anomalyConfigJson: JSON.stringify(mergedConfig),
        questions: {
          create: questions.map((q: (typeof questions)[number], idx: number) => ({
            orderIndex: idx,
            prompt: q.prompt,
            optionsJson: JSON.stringify(q.options),
            correctIndex: q.correctIndex,
            points: q.points,
          })),
        },
      },
      include: {
        questions: { orderBy: { orderIndex: 'asc' } },
      },
    });

    res.status(201).json({
      id: created.id,
      title: created.title,
      description: created.description,
      durationMinutes: created.durationMinutes,
      requireFullscreen: created.requireFullscreen,
      isPublished: created.isPublished,
      anomalyConfig: mergedConfig,
      questions: created.questions.map((q) => ({
        id: q.id,
        orderIndex: q.orderIndex,
        prompt: q.prompt,
        options: JSON.parse(q.optionsJson) as string[],
        correctIndex: q.correctIndex,
        points: q.points,
      })),
    });
  } catch (err) {
    next(err);
  }
});

instructorRouter.patch(
  '/exams/:examId/config',
  validateBody(anomalyConfigSchema.partial()),
  async (req, res, next) => {
    try {
      const examId = String(req.params.examId);
      const exam = await prisma.exam.findUnique({ where: { id: examId } });
      if (!exam) {
        res.status(404).json({ error: 'Exam not found' });
        return;
      }

      const currentConfig = parseConfig(exam.anomalyConfigJson);
      const nextConfig: AnomalyConfig = { ...currentConfig, ...req.body };

      await prisma.exam.update({
        where: { id: examId },
        data: { anomalyConfigJson: JSON.stringify(nextConfig) },
      });

      // Recalculate scores for all existing attempts on this exam
      const attempts = await prisma.attempt.findMany({
        where: { examId },
        include: { events: { orderBy: { timestamp: 'asc' } } },
      });

      for (const attempt of attempts) {
        const result = evaluateAttemptIntegrity(
          attempt.events.map((e) => ({
            id: e.id,
            questionId: e.questionId,
            eventType: e.eventType,
            category: e.category,
            timestamp: e.timestamp,
            metadata: JSON.parse(e.metadataJson || '{}'),
          })),
          nextConfig
        );

        await prisma.attempt.update({
          where: { id: attempt.id },
          data: {
            integrityScore: result.score,
            riskLevel: result.riskLevel,
            scoreBreakdownJson: JSON.stringify(result.contributions),
          },
        });
      }

      res.json({
        examId,
        anomalyConfig: nextConfig,
        recalculatedAttempts: attempts.length,
      });
    } catch (err) {
      next(err);
    }
  }
);

instructorRouter.get('/attempts', async (req, res, next) => {
  try {
    const examId = typeof req.query.examId === 'string' ? req.query.examId : undefined;
    const riskLevel = typeof req.query.riskLevel === 'string' ? req.query.riskLevel : undefined;
    const reviewStatus =
      typeof req.query.reviewStatus === 'string' ? req.query.reviewStatus : undefined;
    const search =
      typeof req.query.search === 'string' && req.query.search.trim().length > 0
        ? req.query.search.trim().toLowerCase()
        : undefined;

    const attempts = await prisma.attempt.findMany({
      where: {
        ...(examId ? { examId } : {}),
        ...(riskLevel ? { riskLevel } : {}),
        ...(reviewStatus ? { reviewStatus } : {}),
      },
      orderBy: [{ integrityScore: 'desc' }, { startedAt: 'desc' }],
      include: {
        exam: { select: { id: true, title: true } },
        _count: { select: { events: true } },
      },
    });

    const filtered = search
      ? attempts.filter(
          (a) =>
            a.studentId.toLowerCase().includes(search) ||
            (a.studentName && a.studentName.toLowerCase().includes(search))
        )
      : attempts;

    res.json(
      filtered.map((a) => ({
        id: a.id,
        examId: a.examId,
        examTitle: a.exam.title,
        studentId: a.studentId,
        studentName: a.studentName,
        studentIdHash: a.studentIdHash,
        status: a.status,
        startedAt: a.startedAt,
        submittedAt: a.submittedAt,
        mcqScore: a.mcqScore,
        mcqMaxScore: a.mcqMaxScore,
        integrityScore: a.integrityScore,
        riskLevel: a.riskLevel,
        reviewStatus: a.reviewStatus,
        reviewNote: a.reviewNote,
        reviewedAt: a.reviewedAt,
        eventCount: a._count.events,
      }))
    );
  } catch (err) {
    next(err);
  }
});

instructorRouter.get('/attempts/:attemptId', async (req, res, next) => {
  try {
    const attemptId = String(req.params.attemptId);
    const attempt = await prisma.attempt.findUnique({
      where: { id: attemptId },
      include: {
        exam: {
          include: {
            questions: { orderBy: { orderIndex: 'asc' } },
          },
        },
        events: { orderBy: { timestamp: 'asc' } },
      },
    });

    if (!attempt) {
      res.status(404).json({ error: 'Attempt not found' });
      return;
    }

    const config = parseConfig(attempt.exam.anomalyConfigJson);
    const evaluation = evaluateAttemptIntegrity(
      attempt.events.map((e) => ({
        id: e.id,
        questionId: e.questionId,
        eventType: e.eventType,
        category: e.category,
        timestamp: e.timestamp,
        metadata: JSON.parse(e.metadataJson || '{}'),
      })),
      config
    );

    const questionMap = new Map(
      attempt.exam.questions.map((q) => [
        q.id,
        { orderIndex: q.orderIndex, prompt: q.prompt },
      ])
    );

    res.json({
      id: attempt.id,
      examId: attempt.examId,
      examTitle: attempt.exam.title,
      studentId: attempt.studentId,
      studentName: attempt.studentName,
      studentIdHash: attempt.studentIdHash,
      consentAcceptedAt: attempt.consentAcceptedAt,
      consentVersion: attempt.consentVersion,
      status: attempt.status,
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      lastHeartbeatAt: attempt.lastHeartbeatAt,
      retentionExpiresAt: attempt.retentionExpiresAt,
      mcqScore: attempt.mcqScore,
      mcqMaxScore: attempt.mcqMaxScore,
      integrityScore: evaluation.score,
      riskLevel: evaluation.riskLevel,
      reviewStatus: attempt.reviewStatus,
      reviewNote: attempt.reviewNote,
      reviewedAt: attempt.reviewedAt,
      metrics: evaluation.metrics,
      contributions: evaluation.contributions,
      events: attempt.events.map((e) => {
        const qInfo = e.questionId ? questionMap.get(e.questionId) : undefined;
        return {
          id: e.id,
          questionId: e.questionId,
          questionNumber: qInfo ? qInfo.orderIndex + 1 : null,
          questionPrompt: qInfo ? qInfo.prompt : null,
          eventType: e.eventType,
          category: e.category,
          timestamp: e.timestamp,
          metadata: JSON.parse(e.metadataJson || '{}'),
        };
      }),
    });
  } catch (err) {
    next(err);
  }
});

instructorRouter.patch(
  '/attempts/:attemptId/review',
  validateBody(reviewUpdateSchema),
  async (req, res, next) => {
    try {
      const attemptId = String(req.params.attemptId);
      const { reviewStatus, reviewNote } = req.body;

      const updated = await prisma.attempt.update({
        where: { id: attemptId },
        data: {
          reviewStatus,
          reviewNote,
          reviewedAt: new Date(),
        },
      });

      res.json({
        id: updated.id,
        reviewStatus: updated.reviewStatus,
        reviewNote: updated.reviewNote,
        reviewedAt: updated.reviewedAt,
      });
    } catch (err) {
      next(err);
    }
  }
);
