import { Clock, FileText, Maximize2, ArrowRight } from 'lucide-react';
import { ExamSummary } from '../../types';

interface ExamCatalogProps {
  exams: ExamSummary[];
  loading: boolean;
  error: string | null;
  onSelectExam: (exam: ExamSummary) => void;
}

export function ExamCatalog({ exams, loading, error, onSelectExam }: ExamCatalogProps) {
  if (loading) {
    return <div className="card muted">Loading available exams...</div>;
  }

  if (error) {
    return <div className="alert alert-danger">{error}</div>;
  }

  return (
    <div className="stack-lg">
      <div className="section-header">
        <div>
          <h1>Available Online MCQ Exams</h1>
          <p className="muted">
            Select an assessment below to review the privacy consent notice and run the browser
            readiness check before starting.
          </p>
        </div>
      </div>

      {exams.length === 0 ? (
        <div className="card muted">No published exams are currently available.</div>
      ) : (
        <div className="exam-grid">
          {exams.map((exam) => (
            <div key={exam.id} className="card exam-card">
              <div className="exam-card-body">
                <h3>{exam.title}</h3>
                <p className="muted">{exam.description}</p>
                <div className="meta-row">
                  <span className="meta-pill">
                    <Clock size={14} /> {exam.durationMinutes} min
                  </span>
                  <span className="meta-pill">
                    <FileText size={14} /> {exam.questionCount} MCQs
                  </span>
                  {exam.requireFullscreen && (
                    <span className="meta-pill">
                      <Maximize2 size={14} /> Fullscreen mode
                    </span>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onSelectExam(exam)}
              >
                Review Consent &amp; Start <ArrowRight size={16} />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
