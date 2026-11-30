import cors from 'cors';
import express, { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { attemptsRouter } from './routes/attempts';
import { examsRouter } from './routes/exams';
import { instructorRouter } from './routes/instructor';
import { privacyRouter } from './routes/privacy';

export function createApp() {
  const app = express();

  // Required behind Vercel / reverse proxies for accurate req.ip and rate limiting
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: false,
    })
  );
  app.use(express.json({ limit: '256kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'privacy-mcq-exam-backend' });
  });

  app.use('/api/privacy', privacyRouter);
  app.use('/api/exams', examsRouter);
  app.use('/api/attempts', attemptsRouter);
  app.use('/api/instructor', instructorRouter);

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error('Unhandled API error:', err);
    res.status(500).json({ error: 'Internal server error' });
  });

  return app;
}
