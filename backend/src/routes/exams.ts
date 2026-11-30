import { Router } from 'express';
import { prisma } from '../lib/prisma';

export const examsRouter = Router();

examsRouter.get('/', async (_req, res, next) => {
  try {
    const exams = await prisma.exam.findMany({
      where: { isPublished: true },
      orderBy: { createdAt: 'desc' },
      include: {
        _count: { select: { questions: true } },
      },
    });

    res.json(
      exams.map((exam) => ({
        id: exam.id,
        title: exam.title,
        description: exam.description,
        durationMinutes: exam.durationMinutes,
        requireFullscreen: exam.requireFullscreen,
        questionCount: exam._count.questions,
        createdAt: exam.createdAt,
      }))
    );
  } catch (err) {
    next(err);
  }
});

examsRouter.get('/:examId', async (req, res, next) => {
  try {
    const examId = String(req.params.examId);
    const exam = await prisma.exam.findUnique({
      where: { id: examId },
      include: {
        questions: {
          orderBy: { orderIndex: 'asc' },
        },
      },
    });

    if (!exam || !exam.isPublished) {
      res.status(404).json({ error: 'Exam not found' });
      return;
    }

    res.json({
      id: exam.id,
      title: exam.title,
      description: exam.description,
      durationMinutes: exam.durationMinutes,
      requireFullscreen: exam.requireFullscreen,
      questions: exam.questions.map((q) => ({
        id: q.id,
        orderIndex: q.orderIndex,
        prompt: q.prompt,
        options: JSON.parse(q.optionsJson) as string[],
        points: q.points,
      })),
    });
  } catch (err) {
    next(err);
  }
});
