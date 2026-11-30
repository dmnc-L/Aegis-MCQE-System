import { createApp } from './app';
import { env } from './config/env';

export const app = createApp();

if (!process.env.VERCEL && require.main === module) {
  app.listen(env.PORT, () => {
    console.log(`Privacy-First MCQ Exam Backend running on http://localhost:${env.PORT}`);
  });
}

export default app;
