import { Router } from 'express';
import { prisma } from '../lib/prisma';
import { getPrivacyPolicy } from '../lib/privacy';

export const privacyRouter = Router();

privacyRouter.get('/policy', (_req, res) => {
  res.json(getPrivacyPolicy());
});

privacyRouter.post('/purge', async (_req, res, next) => {
  try {
    const now = new Date();
    const deleted = await prisma.attempt.deleteMany({
      where: {
        retentionExpiresAt: {
          lte: now,
        },
      },
    });
    res.json({
      purgedAttempts: deleted.count,
      purgedAt: now.toISOString(),
    });
  } catch (err) {
    next(err);
  }
});
