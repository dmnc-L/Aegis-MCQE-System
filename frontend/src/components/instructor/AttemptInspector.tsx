import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle, Clock, Filter, Save, ShieldAlert } from 'lucide-react';
import { api } from '../../api/client';
import { AttemptInspectionDetail, ReviewStatus, TelemetryCategory } from '../../types';

interface AttemptInspectorProps {
  attemptId: string;
  onBack: () => void;
  onReviewed: () => void;
}

export function AttemptInspector({ attemptId, onBack, onReviewed }: AttemptInspectorProps) {
  const [detail, setDetail] = useState<AttemptInspectionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | TelemetryCategory>('ALL');

  const [reviewStatus, setReviewStatus] = useState<ReviewStatus>('Under Review');
  const [reviewNote, setReviewNote] = useState('');
  const [savingReview, setSavingReview] = useState(false);
  const [reviewSavedMsg, setReviewSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    api
      .inspectAttempt(attemptId)
      .then((data) => {
        if (cancelled) return;
        setDetail(data);
        setReviewStatus(data.reviewStatus);
        setReviewNote(data.reviewNote || '');
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load attempt');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [attemptId]);

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingReview(true);
    setReviewSavedMsg(null);
    try {
      const res = await api.updateAttemptReview(attemptId, { reviewStatus, reviewNote });
      setDetail((prev) =>
        prev
          ? {
              ...prev,
              reviewStatus: res.reviewStatus,
              reviewNote: res.reviewNote,
              reviewedAt: res.reviewedAt,
            }
          : prev
      );
      setReviewSavedMsg('Review status & note saved.');
      onReviewed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save review');
    } finally {
      setSavingReview(false);
    }
  };

  if (loading) return <div className="card muted">Loading attempt inspection timeline...</div>;
  if (error) return <div className="alert alert-danger">{error}</div>;
  if (!detail) return null;

  const filteredEvents =
    categoryFilter === 'ALL'
      ? detail.events
      : detail.events.filter((e) => e.category === categoryFilter);

  return (
    <div className="stack-lg">
      <button type="button" className="btn btn-ghost self-start" onClick={onBack}>
        <ArrowLeft size={16} /> Back to Student Attempts
      </button>

      {/* Top Overview Card */}
      <div className="card stack-md">
        <div className="section-header">
          <div>
            <h2>
              {detail.studentName
                ? `${detail.studentName} (${detail.studentId})`
                : detail.studentId}
            </h2>
            <p className="muted small">
              {detail.examTitle} &bull; Student ID: <code>{detail.studentId}</code> &bull;
              Correlation Hash: <code>{detail.studentIdHash}</code> &bull; Consent v
              {detail.consentVersion} accepted{' '}
              {new Date(detail.consentAcceptedAt).toLocaleString()}
            </p>
          </div>
          <div className="row-gap-sm">
            <span className={`risk-badge risk-${detail.riskLevel.toLowerCase()}`}>
              Risk Score: {detail.integrityScore}/100 ({detail.riskLevel})
            </span>
            <span className="badge badge-neutral">{detail.reviewStatus}</span>
          </div>
        </div>

        <div className="metrics-grid">
          <div className="metric-box">
            <div className="stat-label">MCQ Score</div>
            <div className="metric-val">
              {detail.mcqScore !== null ? `${detail.mcqScore}/${detail.mcqMaxScore}` : 'In Progress'}
            </div>
          </div>
          <div className="metric-box">
            <div className="stat-label">Tab Switches</div>
            <div className="metric-val">{detail.metrics.tabSwitchCount}</div>
          </div>
          <div className="metric-box">
            <div className="stat-label">Away Duration</div>
            <div className="metric-val">
              {Math.round(detail.metrics.totalAwayDurationMs / 1000)}s
            </div>
          </div>
          <div className="metric-box">
            <div className="stat-label">Fullscreen Exits</div>
            <div className="metric-val">{detail.metrics.fullscreenExitCount}</div>
          </div>
          <div className="metric-box">
            <div className="stat-label">Shortcuts / Right-Clicks</div>
            <div className="metric-val">
              {detail.metrics.restrictedShortcutCount + detail.metrics.contextMenuCount}
            </div>
          </div>
          <div className="metric-box">
            <div className="stat-label">Fast Responses</div>
            <div className="metric-val">{detail.metrics.fastResponseCount}</div>
          </div>
          <div className="metric-box">
            <div className="stat-label">Answer Bursts</div>
            <div className="metric-val">{detail.metrics.answerBurstCount}</div>
          </div>
          <div className="metric-box">
            <div className="stat-label">Avg Question Time</div>
            <div className="metric-val">
              {detail.metrics.averageQuestionTimeMs !== null
                ? `${Math.round(detail.metrics.averageQuestionTimeMs / 1000)}s`
                : '—'}
            </div>
          </div>
        </div>
      </div>

      {/* Explainable Score Breakdown + Human-in-the-Loop Review */}
      <div className="two-col">
        <div className="card stack-md">
          <div className="row-gap-sm">
            <ShieldAlert size={18} />
            <h3>Explainable Integrity Score Breakdown</h3>
          </div>

          {detail.contributions.length === 0 ? (
            <div className="alert alert-info">
              <CheckCircle size={16} />
              <span>No anomaly rules triggered (0 / 100 risk points).</span>
            </div>
          ) : (
            <div className="stack-sm">
              {detail.contributions.map((c) => (
                <div key={c.ruleId} className="panel contribution-item">
                  <div className="section-header">
                    <strong>{c.label}</strong>
                    <span className="badge badge-warning">+{c.pointsAwarded} pts</span>
                  </div>
                  <p className="small">{c.explanation}</p>
                  <div className="muted small">
                    Rule: <code>{c.ruleId}</code> &bull; Threshold: {c.thresholdDescription} &bull;
                    Weight: {c.weightPerUnit} pts/unit (cap {c.maxPoints}) &bull; Traceable events:{' '}
                    {c.eventIds.length}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card stack-md">
          <h3>Instructor Human-in-the-Loop Review</h3>
          <p className="muted small">
            Review the timeline and score breakdown below before marking this attempt as Cleared or
            Escalated.
          </p>

          <form onSubmit={handleSaveReview} className="stack-md">
            <div className="form-group">
              <label htmlFor="reviewStatusSelect">Review Status</label>
              <select
                id="reviewStatusSelect"
                className="input"
                value={reviewStatus}
                onChange={(e) => setReviewStatus(e.target.value as ReviewStatus)}
              >
                <option value="Under Review">Under Review</option>
                <option value="Cleared">Cleared</option>
                <option value="Escalated">Escalated</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="reviewNoteInput">Instructor Review Note</label>
              <textarea
                id="reviewNoteInput"
                className="input"
                rows={4}
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Document context (e.g., student reported brief network reconnect)..."
              />
            </div>

            {reviewSavedMsg && <div className="alert alert-info">{reviewSavedMsg}</div>}

            <button type="submit" className="btn btn-primary" disabled={savingReview}>
              <Save size={16} /> {savingReview ? 'Saving...' : 'Save Review Decision'}
            </button>
          </form>
        </div>
      </div>

      {/* Chronological Event Timeline */}
      <div className="card stack-md">
        <div className="section-header">
          <div className="row-gap-sm">
            <Clock size={18} />
            <h3>Chronological Telemetry Timeline ({filteredEvents.length} events)</h3>
          </div>

          <div className="row-gap-sm">
            <Filter size={15} className="muted" />
            {(['ALL', 'INTEGRITY', 'BEHAVIORAL', 'SESSION'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                className={`btn btn-sm ${categoryFilter === cat ? 'btn-primary' : 'btn-outline'}`}
                onClick={() => setCategoryFilter(cat)}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {filteredEvents.length === 0 ? (
          <div className="muted">No events recorded for this filter.</div>
        ) : (
          <div className="timeline">
            {filteredEvents.map((ev) => (
              <div key={ev.id} className="timeline-item">
                <div className="timeline-time">
                  {new Date(ev.timestamp).toLocaleTimeString()}
                </div>
                <div className="timeline-body">
                  <div className="row-gap-sm">
                    <span className={`cat-pill cat-${ev.category.toLowerCase()}`}>
                      {ev.category}
                    </span>
                    <code>{ev.eventType}</code>
                    {ev.questionNumber !== null && (
                      <span className="badge badge-neutral">Q{ev.questionNumber}</span>
                    )}
                  </div>
                  {Object.keys(ev.metadata).length > 0 && (
                    <div className="muted small timeline-meta">
                      {Object.entries(ev.metadata)
                        .map(([k, v]) => `${k}: ${String(v)}`)
                        .join(' • ')}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
