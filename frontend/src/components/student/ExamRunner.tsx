import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle,
  Clock,
  Info,
  Maximize2,
  Send,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useExamIntegrity } from '../../hooks/useExamIntegrity';
import { StartAttemptResponse, StudentExamDetail } from '../../types';

interface ExamRunnerProps {
  exam: StudentExamDetail;
  attempt: StartAttemptResponse;
  submitting: boolean;
  onSubmit: (answers: Record<string, number>) => Promise<void>;
}

function formatTimer(secondsRemaining: number): string {
  const mins = Math.floor(secondsRemaining / 60);
  const secs = secondsRemaining % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ExamRunner({ exam, attempt, submitting, onSubmit }: ExamRunnerProps) {
  const [currentIdx, setCurrentIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>(attempt.existingAnswers || {});
  const [secondsLeft, setSecondsLeft] = useState(exam.durationMinutes * 60);

  const currentQuestion = exam.questions[currentIdx];
  const questionViewedAtRef = useRef<number>(Date.now());
  const autoSubmittedRef = useRef<boolean>(false);

  const {
    notice,
    dismissNotice,
    isFullscreen,
    enterFullscreen,
    logBehavioralEvent,
    flushTelemetry,
  } = useExamIntegrity({
    attemptId: attempt.attemptId,
    sessionToken: attempt.sessionToken,
    active: true,
    requireFullscreen: exam.requireFullscreen,
    currentQuestionId: currentQuestion?.id ?? null,
    initialWarning: attempt.concurrentSessionWarning,
  });

  // Request fullscreen on mount if required
  useEffect(() => {
    if (exam.requireFullscreen) {
      void enterFullscreen();
    }
  }, [exam.requireFullscreen, enterFullscreen]);

  // Log question_viewed whenever active question changes
  useEffect(() => {
    if (!currentQuestion) return;
    questionViewedAtRef.current = Date.now();
    logBehavioralEvent('question_viewed', 'BEHAVIORAL', {
      orderIndex: currentQuestion.orderIndex,
    });
  }, [currentQuestion, logBehavioralEvent]);

  // Countdown timer
  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const handleFinalizeSubmit = async () => {
    if (submitting) return;
    if (currentQuestion) {
      logBehavioralEvent('question_submitted', 'BEHAVIORAL', {
        timeOnQuestionMs: Date.now() - questionViewedAtRef.current,
      });
    }
    await flushTelemetry();
    if (document.fullscreenElement && document.exitFullscreen) {
      try {
        await document.exitFullscreen();
      } catch {
        // ignore
      }
    }
    await onSubmit(answers);
  };

  useEffect(() => {
    if (secondsLeft === 0 && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      void handleFinalizeSubmit();
    }
  });

  const handleSelectOption = (optionIndex: number) => {
    if (!currentQuestion) return;
    const prevOption = answers[currentQuestion.id];
    const timeOnQuestionMs = Date.now() - questionViewedAtRef.current;

    if (prevOption === undefined) {
      logBehavioralEvent('option_selected', 'BEHAVIORAL', {
        selectedIndex: optionIndex,
        timeOnQuestionMs,
      });
    } else if (prevOption !== optionIndex) {
      logBehavioralEvent('option_changed', 'BEHAVIORAL', {
        from: prevOption,
        to: optionIndex,
        timeOnQuestionMs,
      });
    }

    setAnswers((prev) => ({
      ...prev,
      [currentQuestion.id]: optionIndex,
    }));
  };

  const answeredCount = Object.keys(answers).length;
  const progressPct = Math.round((answeredCount / Math.max(1, exam.questions.length)) * 100);

  return (
    <div className="stack-md">
      {/* Top Exam Status Bar */}
      <div className="card exam-topbar">
        <div>
          <div className="exam-topbar-title">{exam.title}</div>
          <div className="muted small">
            Student:{' '}
            <code>
              {attempt.studentName
                ? `${attempt.studentName} (${attempt.studentId})`
                : attempt.studentId}
            </code>{' '}
            &bull; Progress: {answeredCount}/{exam.questions.length} ({progressPct}%)
          </div>
        </div>

        <div className="exam-topbar-controls">
          {exam.requireFullscreen && !isFullscreen && (
            <button type="button" className="btn btn-outline btn-sm" onClick={enterFullscreen}>
              <Maximize2 size={14} /> Re-enter Fullscreen
            </button>
          )}
          <div className={`timer-pill ${secondsLeft < 60 ? 'timer-urgent' : ''}`}>
            <Clock size={16} />
            <span>{formatTimer(secondsLeft)}</span>
          </div>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="progress-track" aria-label="Exam Progress">
        <div className="progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      {/* Gentle / Escalated Integrity Notice */}
      {notice && (
        <div
          className={`alert ${
            notice.level === 'escalated'
              ? 'alert-danger'
              : notice.level === 'reminder'
                ? 'alert-warning'
                : 'alert-info'
          } notice-banner`}
        >
          <div className="notice-content">
            {notice.level === 'escalated' ? (
              <ShieldAlert size={18} />
            ) : notice.level === 'reminder' ? (
              <AlertTriangle size={18} />
            ) : (
              <Info size={18} />
            )}
            <span>{notice.message}</span>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={dismissNotice}>
            Dismiss
          </button>
        </div>
      )}

      {/* Main Question & Navigator Layout */}
      <div className="runner-layout">
        <div className="card question-panel stack-md">
          {currentQuestion && (
            <>
              <div className="question-header">
                <span className="badge badge-neutral">
                  Question {currentIdx + 1} of {exam.questions.length}
                </span>
                <span className="muted small">{currentQuestion.points} pts</span>
              </div>

              <h2 className="question-prompt">{currentQuestion.prompt}</h2>

              <div className="options-list" role="radiogroup" aria-label="Answer Options">
                {currentQuestion.options.map((opt, idx) => {
                  const selected = answers[currentQuestion.id] === idx;
                  return (
                    <button
                      key={idx}
                      type="button"
                      className={`option-item ${selected ? 'selected' : ''}`}
                      onClick={() => handleSelectOption(idx)}
                      aria-pressed={selected}
                    >
                      <span className="option-letter">{String.fromCharCode(65 + idx)}</span>
                      <span className="option-text">{opt}</span>
                    </button>
                  );
                })}
              </div>

              <div className="question-footer">
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={currentIdx === 0}
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                >
                  <ChevronLeft size={16} /> Previous
                </button>

                {currentIdx < exam.questions.length - 1 ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() =>
                      setCurrentIdx((i) => Math.min(exam.questions.length - 1, i + 1))
                    }
                  >
                    Next <ChevronRight size={16} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="btn btn-success"
                    disabled={submitting}
                    onClick={handleFinalizeSubmit}
                  >
                    <Send size={16} /> {submitting ? 'Submitting...' : 'Submit Exam'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Question Navigator Sidebar */}
        <aside className="card navigator-panel stack-md">
          <h4>Question Navigator</h4>
          <div className="nav-grid">
            {exam.questions.map((q, idx) => {
              const isAnswered = answers[q.id] !== undefined;
              const isCurrent = idx === currentIdx;
              return (
                <button
                  key={q.id}
                  type="button"
                  className={`nav-cell ${isCurrent ? 'current' : ''} ${
                    isAnswered ? 'answered' : ''
                  }`}
                  onClick={() => setCurrentIdx(idx)}
                >
                  {idx + 1}
                </button>
              );
            })}
          </div>
          <div className="divider" />
          <button
            type="button"
            className="btn btn-success w-full"
            disabled={submitting}
            onClick={handleFinalizeSubmit}
          >
            <CheckCircle size={16} /> {submitting ? 'Submitting...' : 'Finish & Submit'}
          </button>
          <p className="muted small">
            Exam-scoped telemetry stops immediately upon submission.
          </p>
        </aside>
      </div>
    </div>
  );
}
