# AegisMCQ — Privacy-First MCQ Online Exam Platform

A full-stack, privacy-first Multiple-Choice Question (MCQ) online exam platform featuring **browser/session integrity monitoring** and **explainable behavioral telemetry**—with **zero camera, microphone, or screen-recording features**.

---

## 1. Architecture & Tech Stack

- **Frontend (`frontend/`)**: React 18, TypeScript, Vite, Lucide Icons, and a custom exam-scoped integrity telemetry hook (`src/hooks/useExamIntegrity.ts`).
- **Backend (`backend/`)**: Node.js, Express, TypeScript, Zod input validation, `helmet`, `express-rate-limit` on telemetry and heartbeat endpoints, and PostgreSQL persistence via Prisma (`backend/prisma/schema.prisma`), exported for both local development (`app.listen`) and Vercel serverless (`api/[...all].ts`).
- **Scoring Engine (`backend/src/scoring/anomalyScorer.ts`)**: Pure, deterministic, explainable `0–100` Integrity/Risk Score engine where every point maps directly to a rule, configurable weight/threshold, and logged `TelemetryEvent` IDs.
- **Unit Tests (`backend/tests/anomalyScorer.test.ts`)**: Vitest suite covering clean attempts, minor-slip tolerances, repeated tab switches, extended away durations, answer-change bursts, fast responses, prolonged idle intervals, session mismatches, concurrent sessions, and custom instructor configurations.

---

## 2. Privacy-by-Design Guarantees

1. **No Invasive Media Capture**: Never requests camera, microphone, or screen recording (`getUserMedia` / `getDisplayMedia` are never used).
2. **Explicit Pre-Exam Consent**: Students must review what telemetry is collected, why it is collected, and the retention period (`TELEMETRY_RETENTION_DAYS`) before starting an exam.
3. **Exam-Scoped Telemetry Only**: Browser/behavioral listeners are attached only while an attempt is `IN_PROGRESS` and are immediately removed upon submission.
4. **No Raw Keystroke Logging**: Only restricted shortcut combinations (e.g., `Ctrl/Cmd+C`, `Ctrl/Cmd+V`, `Ctrl/Cmd+U`, `F12`) are intercepted and logged by shortcut name—never raw typed text.
5. **HMAC-SHA256 Hashing for Network/Device Metadata**: Student ID and optional Name are visible to the course instructor for grading and integrity review, while IP addresses, User-Agents, and telemetry correlation keys are converted into salted HMAC-SHA256 hashes (`backend/src/lib/privacy.ts`) before persistence.
6. **Configurable Data Retention & Purge**: Each attempt stores `retentionExpiresAt`; instructors can trigger `POST /api/privacy/purge` to delete expired records.
7. **Human-in-the-Loop by Default**: Minor slips (e.g., a single accidental tab switch or fast answer) are tolerated and surfaced as gentle on-screen reminders rather than instant auto-submission.

---

## 3. Environment Variables

Copy `backend/.env.example` to `backend/.env` before running locally:

```env
PORT=4000
DATABASE_URL="postgresql://postgres:postgres@localhost:5432/aegis_mcq?sslmode=require"
PSEUDONYM_SALT="change-me-to-a-strong-random-32-char-secret"
TELEMETRY_RETENTION_DAYS=30
CORS_ORIGIN="http://localhost:5173"
TELEMETRY_RATE_LIMIT_WINDOW_MS=60000
TELEMETRY_RATE_LIMIT_MAX=120
```

---

## 4. Local Setup & Running

### Prerequisites
- **Node.js** `>= 20.x` and **npm** `>= 10.x`

### Steps

1. **Install dependencies** (from the repository root):
   ```bash
   npm run install:all
   ```

2. **Configure backend environment**:
   ```bash
   cp backend/.env.example backend/.env
   ```

3. **Initialize PostgreSQL database & upsert sample exams/attempts**:
   ```bash
   npm run db:generate
   npm run db:push
   npm run db:seed
   ```

4. **Start backend and frontend dev servers** (in two terminals):
   ```bash
   # Terminal 1 (Backend on http://localhost:4000)
   npm run dev:backend

   # Terminal 2 (Frontend on http://localhost:5173)
   npm run dev:frontend
   ```

5. **Open the app** at `http://localhost:5173`. Use the **Student View / Instructor View** toggle in the top bar to test both workflows.

---

## 5. All-in-One Vercel Deployment Guide

Both the React frontend (`frontend/dist`) and the Express serverless API (`api/[...all].ts`) deploy together under a single Vercel project using `vercel.json`. Because both share the same origin, no cross-origin CORS configuration is required in production.

### Step 1: Create a Hosted PostgreSQL Database (Neon or Supabase)
1. Create a free PostgreSQL database on **Neon** (https://neon.tech) or **Supabase** (https://supabase.com).
2. Copy the PostgreSQL connection string (e.g., `postgresql://USER:PASSWORD@HOST/DB?sslmode=require`).
3. Push the Prisma schema and run the idempotent seed script from your local machine against your hosted database:
   ```bash
   # In backend/.env (or exported in your shell), set DATABASE_URL to your Neon/Supabase URL
   npm run install:all
   npm run db:generate
   npm run db:push
   npm run db:seed
   ```

### Step 2: Deploy to Vercel
1. Import the repository into **Vercel** and keep **Root Directory** set to the repository root (`.`).
2. Vercel will automatically detect `vercel.json`:
   - **Build Command**: `npm run vercel-build` (runs `prisma generate` and builds `frontend/dist`)
   - **Output Directory**: `frontend/dist`
   - **Serverless Function**: `api/[...all].ts` handles all `/api/*` requests via the exported Express `app`
3. In **Vercel Project Settings → Environment Variables**, configure:
   - `DATABASE_URL`: Your Neon or Supabase PostgreSQL connection string
   - `PSEUDONYM_SALT`: A strong random 32+ character secret
   - `TELEMETRY_RETENTION_DAYS`: `30` (or your desired retention window)
   - *(Optional)* `VITE_API_URL`: Leave unset in production so the frontend uses same-origin `/api/...` paths.
4. Click **Deploy**. Once live, open your Vercel URL and test both **Student View** and **Instructor View**.

---

## 6. Running Unit Tests (Anomaly Scoring)

```bash
npm test
```

This runs `vitest run` in `backend/` against `backend/tests/anomalyScorer.test.ts`.

---

## 7. REST API Overview

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/privacy/policy` | Returns privacy notice, collected signals, and retention days |
| `POST` | `/api/privacy/purge` | Deletes attempts & telemetry past `retentionExpiresAt` |
| `GET` | `/api/exams` | Lists published MCQ exams (student-safe, omits `correctIndex`) |
| `GET` | `/api/exams/:examId` | Fetches exam questions for an attempt |
| `POST` | `/api/attempts/start` | Validates consent, pseudonymizes student ID, detects concurrent sessions |
| `POST` | `/api/attempts/:attemptId/telemetry` | Rate-limited batch ingestion of integrity/behavioral events |
| `POST` | `/api/attempts/:attemptId/heartbeat` | Rate-limited session heartbeat & IP/UA hash consistency check |
| `POST` | `/api/attempts/:attemptId/submit` | Grades MCQs, computes final explainable integrity score, closes telemetry |
| `GET` | `/api/instructor/exams` | Lists exams with full questions and `anomalyConfig` |
| `POST` | `/api/instructor/exams` | Creates a new MCQ exam |
| `PATCH` | `/api/instructor/exams/:examId/config` | Updates anomaly weights/thresholds & recalculates existing attempt scores |
| `GET` | `/api/instructor/attempts` | Lists student attempts with risk level & review status filters |
| `GET` | `/api/instructor/attempts/:attemptId` | Detailed inspection: score breakdown, metrics, and chronological event timeline |
| `PATCH` | `/api/instructor/attempts/:attemptId/review` | Updates instructor review status (`Under Review`, `Cleared`, `Escalated`) & note |
