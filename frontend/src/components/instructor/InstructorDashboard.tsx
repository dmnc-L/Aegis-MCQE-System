import { useCallback, useEffect, useState } from 'react';
import { Eye, Plus, RefreshCw, Search, Sliders, Trash2 } from 'lucide-react';
import { api } from '../../api/client';
import { AttemptListItem, InstructorExam, RiskLevel } from '../../types';
import { AttemptInspector } from './AttemptInspector';
import { ExamBuilderModal } from './ExamBuilderModal';
import { ThresholdConfigModal } from './ThresholdConfigModal';

export function InstructorDashboard() {
  const [tab, setTab] = useState<'attempts' | 'exams'>('attempts');
  const [attempts, setAttempts] = useState<AttemptListItem[]>([]);
  const [exams, setExams] = useState<InstructorExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [riskFilter, setRiskFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedAttemptId, setSelectedAttemptId] = useState<string | null>(null);
  const [showBuilder, setShowBuilder] = useState(false);
  const [configExam, setConfigExam] = useState<InstructorExam | null>(null);
  const [purgeMsg, setPurgeMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [attemptList, examList] = await Promise.all([
        api.listAttempts(riskFilter ? { riskLevel: riskFilter } : undefined),
        api.listInstructorExams(),
      ]);
      setAttempts(attemptList);
      setExams(examList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load instructor data');
    } finally {
      setLoading(false);
    }
  }, [riskFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handlePurgeExpired = async () => {
    try {
      const res = await api.purgeExpiredTelemetry();
      setPurgeMsg(`Retention purge complete: ${res.purgedAttempts} expired attempt(s) deleted.`);
      void loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Purge failed');
    }
  };

  if (selectedAttemptId) {
    return (
      <AttemptInspector
        attemptId={selectedAttemptId}
        onBack={() => setSelectedAttemptId(null)}
        onReviewed={loadData}
      />
    );
  }

  const renderRiskBadge = (level: RiskLevel, score: number) => (
    <span className={`risk-badge risk-${level.toLowerCase()}`}>
      {score}/100 ({level})
    </span>
  );

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const visibleAttempts = normalizedSearch
    ? attempts.filter(
        (a) =>
          a.studentId.toLowerCase().includes(normalizedSearch) ||
          (a.studentName && a.studentName.toLowerCase().includes(normalizedSearch))
      )
    : attempts;

  return (
    <div className="stack-lg">
      <div className="section-header">
        <div>
          <h1>Instructor Integrity &amp; Exam Console</h1>
          <p className="muted">
            Inspect student attempts, explainable integrity scores, and configure anomaly
            thresholds.
          </p>
        </div>
        <div className="row-gap-sm">
          <button type="button" className="btn btn-outline" onClick={handlePurgeExpired}>
            <Trash2 size={15} /> Run Retention Purge
          </button>
          <button type="button" className="btn btn-outline" onClick={loadData}>
            <RefreshCw size={15} /> Refresh
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setShowBuilder(true)}>
            <Plus size={16} /> Create Exam
          </button>
        </div>
      </div>

      {purgeMsg && <div className="alert alert-info">{purgeMsg}</div>}
      {error && <div className="alert alert-danger">{error}</div>}

      <div className="tabs-row">
        <button
          type="button"
          className={`tab-btn ${tab === 'attempts' ? 'active' : ''}`}
          onClick={() => setTab('attempts')}
        >
          Student Attempts ({attempts.length})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'exams' ? 'active' : ''}`}
          onClick={() => setTab('exams')}
        >
          Exams &amp; Thresholds ({exams.length})
        </button>
      </div>

      {loading ? (
        <div className="card muted">Loading instructor console...</div>
      ) : tab === 'attempts' ? (
        <div className="card stack-md">
          <div className="section-header">
            <h3>Attempt Risk Queue</h3>
            <div className="row-gap-sm">
              <div className="row-gap-sm">
                <Search size={15} className="muted" />
                <input
                  type="text"
                  className="input input-inline"
                  placeholder="Search Student ID or Name..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search attempts by Student ID or Name"
                />
              </div>
              <label className="small muted">Filter by Risk:</label>
              <select
                className="input input-inline"
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value)}
              >
                <option value="">All Levels</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
          </div>

          {visibleAttempts.length === 0 ? (
            <div className="muted">No student attempts match the current filter.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Student</th>
                    <th>Exam</th>
                    <th>Status</th>
                    <th>MCQ Score</th>
                    <th>Integrity Risk</th>
                    <th>Review Status</th>
                    <th>Events</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleAttempts.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.studentName || a.studentId}</strong>
                        <div className="muted small">
                          ID: <code>{a.studentId}</code>
                        </div>
                      </td>
                      <td>{a.examTitle}</td>
                      <td>
                        <span className="badge badge-neutral">{a.status}</span>
                      </td>
                      <td>
                        {a.mcqScore !== null ? `${a.mcqScore} / ${a.mcqMaxScore}` : '—'}
                      </td>
                      <td>{renderRiskBadge(a.riskLevel, a.integrityScore)}</td>
                      <td>
                        <span
                          className={`badge ${
                            a.reviewStatus === 'Escalated'
                              ? 'badge-danger'
                              : a.reviewStatus === 'Cleared'
                                ? 'badge-success'
                                : 'badge-warning'
                          }`}
                        >
                          {a.reviewStatus}
                        </span>
                      </td>
                      <td>{a.eventCount}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => setSelectedAttemptId(a.id)}
                        >
                          <Eye size={14} /> Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="exam-grid">
          {exams.map((exam) => (
            <div key={exam.id} className="card exam-card">
              <div className="exam-card-body">
                <h3>{exam.title}</h3>
                <p className="muted">{exam.description}</p>
                <div className="meta-row">
                  <span className="meta-pill">{exam.questions.length} MCQs</span>
                  <span className="meta-pill">{exam.durationMinutes} min</span>
                  <span className="meta-pill">{exam.attemptCount} attempts</span>
                </div>
                <div className="muted small">
                  Thresholds: Medium &ge; {exam.anomalyConfig.mediumRiskThreshold} &bull; High
                  &ge; {exam.anomalyConfig.highRiskThreshold} &bull; Min Q time:{' '}
                  {exam.anomalyConfig.minQuestionTimeMs}ms
                </div>
              </div>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setConfigExam(exam)}
              >
                <Sliders size={15} /> Configure Thresholds &amp; Weights
              </button>
            </div>
          ))}
        </div>
      )}

      {showBuilder && (
        <ExamBuilderModal onClose={() => setShowBuilder(false)} onCreated={loadData} />
      )}

      {configExam && (
        <ThresholdConfigModal
          exam={configExam}
          onClose={() => setConfigExam(null)}
          onSaved={loadData}
        />
      )}
    </div>
  );
}
