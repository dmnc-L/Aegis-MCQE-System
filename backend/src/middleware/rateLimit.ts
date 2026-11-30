import rateLimit from 'express-rate-limit';
import { env } from '../config/env';

export const telemetryRateLimiter = rateLimit({
  windowMs: env.TELEMETRY_RATE_LIMIT_WINDOW_MS,
  max: env.TELEMETRY_RATE_LIMIT_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many telemetry requests. Please slow down.',
    code: 'TELEMETRY_RATE_LIMITED',
  },
});

export const heartbeatRateLimiter = rateLimit({
  windowMs: 60000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Heartbeat rate limit exceeded.',
    code: 'HEARTBEAT_RATE_LIMITED',
  },
});
