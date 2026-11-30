import crypto from 'crypto';
import { env } from '../config/env';

/**
 * Computes a deterministic, non-reversible HMAC-SHA256 pseudonym for a student ID.
 * Raw student IDs are never persisted in telemetry logs.
 */
export function pseudonymizeStudentId(rawStudentId: string): string {
  const normalized = rawStudentId.trim().toLowerCase();
  const digest = crypto
    .createHmac('sha256', env.PSEUDONYM_SALT)
    .update(normalized)
    .digest('hex');
  return `stu_${digest.slice(0, 16)}`;
}

/**
 * Generates a short human-readable non-PII label derived from the pseudonym.
 */
export function formatCandidateLabel(pseudonym: string): string {
  const code = pseudonym.replace(/^stu_/, '').slice(0, 6).toUpperCase();
  return `Candidate #${code}`;
}

/**
 * Computes a salted SHA-256 hash for network/client metadata (IP or User-Agent)
 * so session consistency checks work without storing raw PII.
 */
export function hashClientAttribute(value: string): string {
  return crypto
    .createHmac('sha256', env.PSEUDONYM_SALT)
    .update(value.trim())
    .digest('hex')
    .slice(0, 24);
}

/**
 * Generates a cryptographically random session token for single-active-session enforcement.
 */
export function generateSessionToken(): string {
  return crypto.randomBytes(24).toString('hex');
}

/**
 * Computes the telemetry retention expiration date based on configured retention days.
 */
export function computeRetentionExpiry(from: Date = new Date()): Date {
  const expiresAt = new Date(from);
  expiresAt.setDate(expiresAt.getDate() + env.TELEMETRY_RETENTION_DAYS);
  return expiresAt;
}

export const PRIVACY_POLICY_VERSION = '1.0';

export function getPrivacyPolicy() {
  return {
    version: PRIVACY_POLICY_VERSION,
    retentionDays: env.TELEMETRY_RETENTION_DAYS,
    humanInTheLoopDefault: true,
    cameraOrMicCollected: false,
    screenRecordingCollected: false,
    rawKeystrokesCollected: false,
    collectedSignals: [
      {
        name: 'Browser Focus & Visibility',
        description: 'Tab switches (visibilitychange), window focus/blur events, and away duration.',
        purpose: 'Detect extended or repeated navigation away from the active exam.',
      },
      {
        name: 'Exam Container Integrity',
        description: 'Fullscreen exit events, right-click context menu attempts, and restricted shortcut keys (e.g., Ctrl/Cmd+C/V/U, F12) without recording typed text.',
        purpose: 'Discourage unauthorized copy/paste or developer-tool inspection during the exam.',
      },
      {
        name: 'Session Heartbeat & Consistency',
        description: 'Periodic heartbeats, concurrent session checks, and salted one-way hashes of IP and User-Agent.',
        purpose: 'Ensure a single continuous exam session without storing raw IP addresses.',
      },
      {
        name: 'MCQ Interaction Timing',
        description: 'Question view timestamps, option selection/change counts, and prolonged idle intervals.',
        purpose: 'Identify unusually rapid guessing or answer-change bursts for human review.',
      },
    ],
    privacyGuarantees: [
      'Zero camera, microphone, or screen recording access is ever requested.',
      'No raw keystrokes or text outside authorized exam controls are captured.',
      'Your Student ID and optional Student Name are visible to the course instructor for academic grading and integrity review.',
      'IP addresses, User-Agents, and telemetry correlation keys remain pseudonymized using salted HMAC-SHA256 hashes.',
      'Telemetry listeners are strictly scoped to active exam attempts and stop immediately upon submission.',
      'Flags trigger gentle reminders and instructor human-in-the-loop review rather than instant auto-submission on minor slips.',
    ],
  };
}
