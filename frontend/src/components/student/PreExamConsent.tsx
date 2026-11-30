import { useState } from 'react';
import {
  CheckCircle2,
  Shield,
  VideoOff,
  MicOff,
  MonitorOff,
  Lock,
  ArrowLeft,
  Play,
} from 'lucide-react';
import { ExamSummary, PrivacyPolicy } from '../../types';

interface PreExamConsentProps {
  exam: ExamSummary;
  policy: PrivacyPolicy | null;
  starting: boolean;
  error: string | null;
  onBack: () => void;
  onStart: (studentId: string, studentName?: string) => void;
}

export function PreExamConsent({
  exam,
  policy,
  starting,
  error,
  onBack,
  onStart,
}: PreExamConsentProps) {
  const [studentId, setStudentId] = useState('2024-10550');
  const [studentName, setStudentName] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);

  const browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
  const fullscreenSupported =
    typeof document !== 'undefined' ? Boolean(document.documentElement.requestFullscreen) : false;
  const visibilitySupported =
    typeof document !== 'undefined' ? typeof document.hidden === 'boolean' : true;

  const canStart = consentChecked && studentId.trim().length >= 2 && !starting;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (canStart) {
      const trimmedName = studentName.trim();
      onStart(studentId.trim(), trimmedName.length > 0 ? trimmedName : undefined);
    }
  };

  return (
    <div className="stack-lg">
      <button type="button" className="btn btn-ghost self-start" onClick={onBack}>
        <ArrowLeft size={16} /> Back to Exam Catalog
      </button>

      <div className="card stack-md">
        <div className="consent-header">
          <Shield size={24} className="text-primary" />
          <div>
            <h2>Pre-Exam Privacy Consent &amp; Readiness Check</h2>
            <p className="muted">
              Exam: <strong>{exam.title}</strong> ({exam.durationMinutes} minutes,{' '}
              {exam.questionCount} questions)
            </p>
          </div>
        </div>

        <div className="no-media-banner">
          <div className="no-media-item">
            <VideoOff size={18} />
            <span>No Camera</span>
          </div>
          <div className="no-media-item">
            <MicOff size={18} />
            <span>No Microphone</span>
          </div>
          <div className="no-media-item">
            <MonitorOff size={18} />
            <span>No Screen Recording</span>
          </div>
          <div className="no-media-item">
            <Lock size={18} />
            <span>Hashed IP &amp; Device</span>
          </div>
        </div>

        {policy && (
          <div className="two-col">
            <div className="panel">
              <h4>What Exam-Scoped Telemetry Is Collected</h4>
              <ul className="clean-list">
                {policy.collectedSignals.map((sig) => (
                  <li key={sig.name}>
                    <strong>{sig.name}:</strong> {sig.description}{' '}
                    <span className="muted">({sig.purpose})</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="panel">
              <h4>Privacy &amp; Fairness Guarantees</h4>
              <ul className="clean-list">
                {policy.privacyGuarantees.map((g, i) => (
                  <li key={i}>{g}</li>
                ))}
              </ul>
              <p className="retention-note">
                <strong>Data Retention:</strong> Telemetry logs are automatically eligible for
                deletion after <strong>{policy.retentionDays} days</strong> (Policy v{policy.version}).
              </p>
            </div>
          </div>
        )}

        <div className="panel">
          <h4>Browser Readiness Check</h4>
          <div className="readiness-grid">
            <div className="readiness-item">
              <CheckCircle2 size={16} className={browserOnline ? 'text-success' : 'text-danger'} />
              <span>Network Connectivity: {browserOnline ? 'Online' : 'Offline'}</span>
            </div>
            <div className="readiness-item">
              <CheckCircle2
                size={16}
                className={visibilitySupported ? 'text-success' : 'text-warning'}
              />
              <span>Visibility API: {visibilitySupported ? 'Supported' : 'Limited'}</span>
            </div>
            <div className="readiness-item">
              <CheckCircle2
                size={16}
                className={fullscreenSupported ? 'text-success' : 'text-warning'}
              />
              <span>
                Fullscreen API: {fullscreenSupported ? 'Supported' : 'Not Supported'}
                {exam.requireFullscreen ? ' (Requested on start)' : ' (Optional)'}
              </span>
            </div>
            <div className="readiness-item">
              <CheckCircle2 size={16} className="text-success" />
              <span>Media Permissions: None requested</span>
            </div>
          </div>
        </div>

        {error && <div className="alert alert-danger">{error}</div>}

        <form onSubmit={handleSubmit} className="stack-md">
          <div className="two-col">
            <div className="form-group">
              <label htmlFor="studentIdInput">Student ID (Required)</label>
              <input
                id="studentIdInput"
                type="text"
                className="input"
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                placeholder="e.g., 2024-10482 or student@university.edu"
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="studentNameInput">Student Name (Optional)</label>
              <input
                id="studentNameInput"
                type="text"
                className="input"
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                placeholder="e.g., Alex Rivera"
              />
            </div>
          </div>

          <span className="hint">
            Your Student ID and Name are visible to the course instructor for academic grading and
            integrity review. IP addresses, User-Agents, and telemetry correlation keys remain
            HMAC-SHA256 hashed.
          </span>

          <label className="consent-checkbox">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
            />
            <span>
              I understand that my Student ID/Name will be visible to the course instructor, while
              IP/User-Agent metadata remains hashed and zero audio, video, or screen recording is
              used. I consent to exam-scoped browser &amp; behavioral telemetry for this attempt.
            </span>
          </label>

          <div className="actions-end">
            <button type="submit" className="btn btn-primary" disabled={!canStart}>
              <Play size={16} /> {starting ? 'Starting Exam...' : 'Accept & Begin Exam'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
