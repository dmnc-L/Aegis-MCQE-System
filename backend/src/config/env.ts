import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

// Load root .env.local (populated by `neon deploy`) and local .env files
dotenv.config({ path: path.resolve(__dirname, '../../../.env.local') });
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });
dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1),
  DATABASE_URL_UNPOOLED: z.string().min(1).optional(),
  PSEUDONYM_SALT: z.string().min(8).default('dev-local-pseudonym-salt-change-in-prod'),
  TELEMETRY_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  TELEMETRY_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  TELEMETRY_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
});

export const env = envSchema.parse(process.env);
