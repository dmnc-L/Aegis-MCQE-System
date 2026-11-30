import { CheckCircle2, ShieldCheck, ArrowLeft } from 'lucide-react';
import { SubmitAttemptResponse } from '../../types';

interface SubmissionSummaryProps {
  examTitle: string;
  summary: SubmitAttemptResponse;
  onReturnToCatalog: () => void;
}

export function SubmissionSummary({
  examTitle,
  summary,
  onReturnToCatalog,
}: SubmissionSummaryProps) {
  return (
    <div className="card stack-lg summary-card">
      <div className="summary-header">
        <CheckCircle2 size={40} className="text-success" />
        <div>
          <h2>Exam Submitted Successfully</h2>
          <p className="muted">{examTitle}</p>
        </div>
      </div>

      <div className="stats-grid">
        <div className="stat-box">
          <div className="stat-label">MCQ Score</div>
          <div className="stat-value">
            {summary.mcqScore} / {summary.mcqMaxScore}
          </div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Questions Answered</div>
          <div className="stat-value">
            {summary.answeredCount} / {summary.totalQuestions}
          </div>
        </div>
        <div className="stat-box">
          <div className="stat-label">Integrity Review Status</div>
          <div className="stat-value">{summary.reviewStatus}</div>
        </div>
      </div>

      <div className="alert alert-info">
        <ShieldCheck size={18} />
        <div>
          <strong>Privacy Confirmation:</strong> All browser and behavioral telemetry listeners have
          been stopped. Your pseudonymized attempt record is scheduled for retention expiry on{' '}
          <strong>{new Date(summary.retentionExpiresAt).toLocaleDateString()}</strong>.
        </div>
      </div>

      <div>
        <button type="button" className="btn btn-primary" onClick={onReturnToCatalog}>
          <ArrowLeft size={16} /> Return to Exam Catalog
        </button>
      </div>
    </div>
  );
}
