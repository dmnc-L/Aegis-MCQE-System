import dotenv from 'dotenv';
import path from 'path';
import { PrismaClient } from '@prisma/client';

dotenv.config({ path: path.resolve(__dirname, '../../.env.local') });
dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();
import {
  computeRetentionExpiry,
  generateSessionToken,
  hashClientAttribute,
  PRIVACY_POLICY_VERSION,
  pseudonymizeStudentId,
} from '../src/lib/privacy';
import { evaluateAttemptIntegrity } from '../src/scoring/anomalyScorer';
import { DEFAULT_ANOMALY_CONFIG } from '../src/scoring/defaults';

const prisma = new PrismaClient();

async function upsertExamWithQuestions(examData: {
  id: string;
  title: string;
  description: string;
  durationMinutes: number;
  requireFullscreen: boolean;
  isPublished: boolean;
  questions: Array<{
    id: string;
    orderIndex: number;
    prompt: string;
    options: string[];
    correctIndex: number;
    points: number;
  }>;
}) {
  const exam = await prisma.exam.upsert({
    where: { id: examData.id },
    update: {
      title: examData.title,
      description: examData.description,
      durationMinutes: examData.durationMinutes,
      requireFullscreen: examData.requireFullscreen,
      isPublished: examData.isPublished,
    },
    create: {
      id: examData.id,
      title: examData.title,
      description: examData.description,
      durationMinutes: examData.durationMinutes,
      requireFullscreen: examData.requireFullscreen,
      isPublished: examData.isPublished,
      anomalyConfigJson: JSON.stringify(DEFAULT_ANOMALY_CONFIG),
    },
  });

  for (const q of examData.questions) {
    await prisma.question.upsert({
      where: { id: q.id },
      update: {
        examId: exam.id,
        orderIndex: q.orderIndex,
        prompt: q.prompt,
        optionsJson: JSON.stringify(q.options),
        correctIndex: q.correctIndex,
        points: q.points,
      },
      create: {
        id: q.id,
        examId: exam.id,
        orderIndex: q.orderIndex,
        prompt: q.prompt,
        optionsJson: JSON.stringify(q.options),
        correctIndex: q.correctIndex,
        points: q.points,
      },
    });
  }

  return prisma.exam.findUniqueOrThrow({
    where: { id: exam.id },
    include: { questions: { orderBy: { orderIndex: 'asc' } } },
  });
}

async function seed() {
  console.log('Upserting sample MCQ exams and student attempts...');

  const exam1 = await upsertExamWithQuestions({
    id: 'seed-exam-security-101',
    title: 'Web Application Security & Privacy Engineering',
    description:
      'Midterm assessment covering OWASP Top 10, privacy-by-design, session integrity, and secure API design.',
    durationMinutes: 15,
    requireFullscreen: true,
    isPublished: true,
    questions: [
      {
        id: 'seed-q-sec-1',
        orderIndex: 0,
        prompt:
          'Which technique best protects network/device metadata in telemetry logs while still allowing correlation within an exam?',
        options: [
          'Storing plaintext IP addresses in every log row',
          'Salted HMAC-SHA256 hashing',
          'Base64 encoding the IP address',
          'Truncating the last octet',
        ],
        correctIndex: 1,
        points: 2,
      },
      {
        id: 'seed-q-sec-2',
        orderIndex: 1,
        prompt:
          'Why should online exam integrity systems default to human-in-the-loop review rather than instant auto-submission?',
        options: [
          'To reduce server CPU usage',
          'To eliminate the need for any telemetry',
          'To protect students from false positives caused by accidental clicks or brief network hiccups',
          'Because browsers cannot detect visibility changes',
        ],
        correctIndex: 2,
        points: 2,
      },
      {
        id: 'seed-q-sec-3',
        orderIndex: 2,
        prompt:
          'Which HTTP mechanism is most effective for protecting telemetry ingestion endpoints from burst abuse?',
        options: [
          'Rate limiting per IP/session window',
          'Disabling CORS completely',
          'Returning HTTP 200 for malformed JSON',
          'Storing raw keystrokes in localStorage',
        ],
        correctIndex: 0,
        points: 2,
      },
      {
        id: 'seed-q-sec-4',
        orderIndex: 3,
        prompt:
          'When detecting tab switches in a privacy-first MCQ web app, which standard DOM event is used?',
        options: [
          'navigator.mediaDevices.getDisplayMedia',
          'document.visibilitychange (document.hidden)',
          'window.geolocation.watchPosition',
          'WebRTC peer connection state',
        ],
        correctIndex: 1,
        points: 2,
      },
      {
        id: 'seed-q-sec-5',
        orderIndex: 4,
        prompt:
          'What does the principle of data minimization require for MCQ behavioral telemetry?',
        options: [
          'Recording continuous webcam video as backup',
          'Capturing all system-wide keystrokes across tabs',
          'Collecting only exam-scoped interaction events necessary for integrity scoring',
          'Retaining all raw IP addresses indefinitely',
        ],
        correctIndex: 2,
        points: 2,
      },
    ],
  });

  await upsertExamWithQuestions({
    id: 'seed-exam-distributed-102',
    title: 'Distributed Systems & Fault Tolerance',
    description:
      'Short quiz on consensus protocols, idempotency, rate limiting, and consistency models.',
    durationMinutes: 10,
    requireFullscreen: false,
    isPublished: true,
    questions: [
      {
        id: 'seed-q-dist-1',
        orderIndex: 0,
        prompt:
          'Which property guarantees that retrying a network request produces the same state as executing it once?',
        options: ['Linearizability', 'Idempotency', 'Eventual consistency', 'Byzantine fault tolerance'],
        correctIndex: 1,
        points: 2,
      },
      {
        id: 'seed-q-dist-2',
        orderIndex: 1,
        prompt:
          'In Raft, what happens when a follower does not receive a heartbeat before its election timeout expires?',
        options: [
          'It shuts down immediately',
          'It transitions to candidate and starts a new election term',
          'It deletes its replicated log',
          'It promotes the client to leader',
        ],
        correctIndex: 1,
        points: 2,
      },
      {
        id: 'seed-q-dist-3',
        orderIndex: 2,
        prompt:
          'Why is jitter commonly added to retry backoff intervals in distributed clients?',
        options: [
          'To encrypt payloads',
          'To prevent synchronized thundering-herd retries',
          'To bypass TLS verification',
          'To increase packet size',
        ],
        correctIndex: 1,
        points: 2,
      },
    ],
  });

  const qIds = exam1.questions.map((q) => q.id);
  const baseTime = Date.now() - 1000 * 60 * 45;

  async function upsertSeededAttempt(
    attemptId: string,
    studentId: string,
    studentName: string,
    reviewStatus: string,
    reviewNote: string,
    answers: Record<string, number>,
    rawEvents: Array<{
      questionId: string | null;
      eventType: string;
      category: string;
      offsetSec: number;
      metadata: Record<string, unknown>;
    }>
  ) {
    const studentIdHash = pseudonymizeStudentId(studentId);
    const attempt = await prisma.attempt.upsert({
      where: { id: attemptId },
      update: {
        studentId,
        studentName,
        studentIdHash,
        answersJson: JSON.stringify(answers),
      },
      create: {
        id: attemptId,
        examId: exam1.id,
        studentId,
        studentName,
        studentIdHash,
        consentAcceptedAt: new Date(baseTime),
        consentVersion: PRIVACY_POLICY_VERSION,
        sessionToken: generateSessionToken(),
        ipHash: hashClientAttribute('127.0.0.1'),
        userAgentHash: hashClientAttribute('Mozilla/5.0'),
        status: 'SUBMITTED',
        startedAt: new Date(baseTime),
        submittedAt: new Date(baseTime + 1000 * 60 * 8),
        lastHeartbeatAt: new Date(baseTime + 1000 * 60 * 8),
        answersJson: JSON.stringify(answers),
        retentionExpiresAt: computeRetentionExpiry(new Date(baseTime)),
        reviewStatus,
        reviewNote,
      },
    });

    const existingEvents = await prisma.telemetryEvent.count({
      where: { attemptId: attempt.id },
    });

    if (existingEvents === 0) {
      await prisma.telemetryEvent.createMany({
        data: rawEvents.map((ev) => ({
          attemptId: attempt.id,
          studentIdHash,
          questionId: ev.questionId,
          eventType: ev.eventType,
          category: ev.category,
          timestamp: new Date(baseTime + ev.offsetSec * 1000),
          metadataJson: JSON.stringify(ev.metadata),
        })),
      });
    }

    const savedEvents = await prisma.telemetryEvent.findMany({
      where: { attemptId: attempt.id },
      orderBy: { timestamp: 'asc' },
    });

    const evalResult = evaluateAttemptIntegrity(
      savedEvents.map((e) => ({
        id: e.id,
        questionId: e.questionId,
        eventType: e.eventType,
        category: e.category,
        timestamp: e.timestamp,
        metadata: JSON.parse(e.metadataJson || '{}'),
      })),
      DEFAULT_ANOMALY_CONFIG
    );

    let mcqScore = 0;
    let mcqMaxScore = 0;
    for (const q of exam1.questions) {
      mcqMaxScore += q.points;
      if (answers[q.id] === q.correctIndex) mcqScore += q.points;
    }

    await prisma.attempt.update({
      where: { id: attempt.id },
      data: {
        mcqScore,
        mcqMaxScore,
        integrityScore: evalResult.score,
        riskLevel: evalResult.riskLevel,
        scoreBreakdownJson: JSON.stringify(evalResult.contributions),
      },
    });
  }

  // 1. Clean attempt (LOW)
  await upsertSeededAttempt(
    'seed-attempt-low',
    '2024-10482',
    'Alex Rivera',
    'Cleared',
    'Normal pacing, single brief accidental blur tolerated.',
    { [qIds[0]]: 1, [qIds[1]]: 2, [qIds[2]]: 0, [qIds[3]]: 1, [qIds[4]]: 2 },
    [
      { questionId: qIds[0], eventType: 'question_viewed', category: 'BEHAVIORAL', offsetSec: 2, metadata: {} },
      { questionId: qIds[0], eventType: 'option_selected', category: 'BEHAVIORAL', offsetSec: 20, metadata: { timeOnQuestionMs: 18000, selectedIndex: 1 } },
      { questionId: qIds[1], eventType: 'question_viewed', category: 'BEHAVIORAL', offsetSec: 22, metadata: {} },
      { questionId: qIds[1], eventType: 'option_selected', category: 'BEHAVIORAL', offsetSec: 46, metadata: { timeOnQuestionMs: 24000, selectedIndex: 2 } },
      { questionId: qIds[2], eventType: 'question_viewed', category: 'BEHAVIORAL', offsetSec: 48, metadata: {} },
      { questionId: qIds[2], eventType: 'option_selected', category: 'BEHAVIORAL', offsetSec: 70, metadata: { timeOnQuestionMs: 22000, selectedIndex: 0 } },
    ]
  );

  // 2. Moderate anomalies (MEDIUM)
  await upsertSeededAttempt(
    'seed-attempt-medium',
    '2024-10915',
    'Jordan Chen',
    'Under Review',
    '',
    { [qIds[0]]: 1, [qIds[1]]: 2, [qIds[2]]: 1, [qIds[3]]: 1, [qIds[4]]: 2 },
    [
      { questionId: qIds[0], eventType: 'question_viewed', category: 'BEHAVIORAL', offsetSec: 2, metadata: {} },
      { questionId: null, eventType: 'tab_hidden', category: 'INTEGRITY', offsetSec: 10, metadata: {} },
      { questionId: null, eventType: 'tab_visible', category: 'INTEGRITY', offsetSec: 24, metadata: { durationMs: 14000 } },
      { questionId: qIds[0], eventType: 'option_selected', category: 'BEHAVIORAL', offsetSec: 28, metadata: { timeOnQuestionMs: 26000, selectedIndex: 1 } },
      { questionId: qIds[1], eventType: 'question_viewed', category: 'BEHAVIORAL', offsetSec: 30, metadata: {} },
      { questionId: null, eventType: 'tab_hidden', category: 'INTEGRITY', offsetSec: 35, metadata: {} },
      { questionId: null, eventType: 'tab_visible', category: 'INTEGRITY', offsetSec: 49, metadata: { durationMs: 14000 } },
      { questionId: null, eventType: 'tab_hidden', category: 'INTEGRITY', offsetSec: 55, metadata: {} },
      { questionId: null, eventType: 'tab_visible', category: 'INTEGRITY', offsetSec: 60, metadata: { durationMs: 5000 } },
      { questionId: qIds[1], eventType: 'option_selected', category: 'BEHAVIORAL', offsetSec: 62, metadata: { timeOnQuestionMs: 32000, selectedIndex: 2 } },
    ]
  );

  // 3. High-risk attempt (HIGH)
  await upsertSeededAttempt(
    'seed-attempt-high',
    '2024-11204',
    'Samira Patel',
    'Under Review',
    '',
    { [qIds[0]]: 1, [qIds[1]]: 2, [qIds[2]]: 0, [qIds[3]]: 1, [qIds[4]]: 2 },
    [
      { questionId: qIds[0], eventType: 'question_viewed', category: 'BEHAVIORAL', offsetSec: 1, metadata: {} },
      { questionId: null, eventType: 'fullscreen_exited', category: 'INTEGRITY', offsetSec: 4, metadata: {} },
      { questionId: null, eventType: 'restricted_shortcut', category: 'INTEGRITY', offsetSec: 8, metadata: { shortcut: 'Ctrl+C' } },
      { questionId: null, eventType: 'restricted_shortcut', category: 'INTEGRITY', offsetSec: 10, metadata: { shortcut: 'F12' } },
      { questionId: qIds[0], eventType: 'option_selected', category: 'BEHAVIORAL', offsetSec: 12, metadata: { timeOnQuestionMs: 11000, selectedIndex: 0 } },
      { questionId: qIds[0], eventType: 'option_changed', category: 'BEHAVIORAL', offsetSec: 14, metadata: { from: 0, to: 1 } },
      { questionId: qIds[0], eventType: 'option_changed', category: 'BEHAVIORAL', offsetSec: 16, metadata: { from: 1, to: 2 } },
      { questionId: qIds[0], eventType: 'option_changed', category: 'BEHAVIORAL', offsetSec: 18, metadata: { from: 2, to: 3 } },
      { questionId: qIds[0], eventType: 'option_changed', category: 'BEHAVIORAL', offsetSec: 20, metadata: { from: 3, to: 1 } },
      { questionId: null, eventType: 'tab_hidden', category: 'INTEGRITY', offsetSec: 25, metadata: {} },
      { questionId: null, eventType: 'tab_visible', category: 'INTEGRITY', offsetSec: 45, metadata: { durationMs: 20000 } },
      { questionId: null, eventType: 'tab_hidden', category: 'INTEGRITY', offsetSec: 50, metadata: {} },
      { questionId: null, eventType: 'tab_visible', category: 'INTEGRITY', offsetSec: 65, metadata: { durationMs: 15000 } },
      { questionId: null, eventType: 'session_mismatch', category: 'SESSION', offsetSec: 70, metadata: { ipChanged: true, userAgentChanged: false } },
      { questionId: qIds[1], eventType: 'question_viewed', category: 'BEHAVIORAL', offsetSec: 75, metadata: {} },
      { questionId: qIds[1], eventType: 'option_selected', category: 'BEHAVIORAL', offsetSec: 77, metadata: { timeOnQuestionMs: 2000, selectedIndex: 2 } },
      { questionId: qIds[2], eventType: 'question_viewed', category: 'BEHAVIORAL', offsetSec: 78, metadata: {} },
      { questionId: qIds[2], eventType: 'option_selected', category: 'BEHAVIORAL', offsetSec: 79, metadata: { timeOnQuestionMs: 1000, selectedIndex: 0 } },
    ]
  );

  console.log('Idempotent seed completed successfully.');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
