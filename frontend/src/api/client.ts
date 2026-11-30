import {
  AnomalyConfig,
  AttemptInspectionDetail,
  AttemptListItem,
  ExamSummary,
  InstructorExam,
  PrivacyPolicy,
  ReviewStatus,
  StartAttemptResponse,
  StudentExamDetail,
  SubmitAttemptResponse,
  TelemetryCategory,
} from '../types';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${url}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (data?.error) message = data.error;
    } catch {
      // ignore json parse failure
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

export const api = {
  getPrivacyPolicy: () => request<PrivacyPolicy>('/api/privacy/policy'),
  purgeExpiredTelemetry: () =>
    request<{ purgedAttempts: number; purgedAt: string }>('/api/privacy/purge', {
      method: 'POST',
    }),

  listExams: () => request<ExamSummary[]>('/api/exams'),
  getExamDetail: (examId: string) => request<StudentExamDetail>(`/api/exams/${examId}`),

  startAttempt: (payload: {
    examId: string;
    studentId: string;
    studentName?: string;
    consentAccepted: true;
  }) =>
    request<StartAttemptResponse>('/api/attempts/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  sendTelemetry: (
    attemptId: string,
    payload: {
      sessionToken: string;
      events: Array<{
        attempt_id: string;
        question_id?: string | null;
        event_type: string;
        category?: TelemetryCategory;
        timestamp?: string;
        metadata?: Record<string, string | number | boolean | null>;
      }>;
    }
  ) =>
    request<{ accepted: number; warningLevel: 'none' | 'reminder' | 'escalated'; riskLevel: string }>(
      `/api/attempts/${attemptId}/telemetry`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    ),

  sendHeartbeat: (attemptId: string, sessionToken: string) =>
    request<{ ok: boolean; serverTime: string; anomalyLogged: boolean }>(
      `/api/attempts/${attemptId}/heartbeat`,
      {
        method: 'POST',
        body: JSON.stringify({ sessionToken }),
      }
    ),

  submitAttempt: (attemptId: string, payload: { sessionToken: string; answers: Record<string, number> }) =>
    request<SubmitAttemptResponse>(`/api/attempts/${attemptId}/submit`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Instructor endpoints
  listInstructorExams: () => request<InstructorExam[]>('/api/instructor/exams'),
  createExam: (payload: {
    title: string;
    description: string;
    durationMinutes: number;
    requireFullscreen: boolean;
    questions: Array<{
      prompt: string;
      options: string[];
      correctIndex: number;
      points: number;
    }>;
  }) =>
    request<InstructorExam>('/api/instructor/exams', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateExamConfig: (examId: string, config: Partial<AnomalyConfig>) =>
    request<{ examId: string; anomalyConfig: AnomalyConfig; recalculatedAttempts: number }>(
      `/api/instructor/exams/${examId}/config`,
      {
        method: 'PATCH',
        body: JSON.stringify(config),
      }
    ),

  listAttempts: (filters?: {
    examId?: string;
    riskLevel?: string;
    reviewStatus?: string;
    search?: string;
  }) => {
    const params = new URLSearchParams();
    if (filters?.examId) params.set('examId', filters.examId);
    if (filters?.riskLevel) params.set('riskLevel', filters.riskLevel);
    if (filters?.reviewStatus) params.set('reviewStatus', filters.reviewStatus);
    if (filters?.search) params.set('search', filters.search);
    const qs = params.toString();
    return request<AttemptListItem[]>(`/api/instructor/attempts${qs ? `?${qs}` : ''}`);
  },

  inspectAttempt: (attemptId: string) =>
    request<AttemptInspectionDetail>(`/api/instructor/attempts/${attemptId}`),

  updateAttemptReview: (
    attemptId: string,
    payload: { reviewStatus: ReviewStatus; reviewNote: string }
  ) =>
    request<{ id: string; reviewStatus: ReviewStatus; reviewNote: string; reviewedAt: string }>(
      `/api/instructor/attempts/${attemptId}/review`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    ),
};
