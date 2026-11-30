import { useEffect, useState } from 'react';
import { api } from './api/client';
import { Header } from './components/Header';
import { InstructorDashboard } from './components/instructor/InstructorDashboard';
import { ExamCatalog } from './components/student/ExamCatalog';
import { ExamRunner } from './components/student/ExamRunner';
import { PreExamConsent } from './components/student/PreExamConsent';
import { SubmissionSummary } from './components/student/SubmissionSummary';
import {
  ExamSummary,
  PrivacyPolicy,
  StartAttemptResponse,
  StudentExamDetail,
  SubmitAttemptResponse,
  UserRole,
} from './types';

type StudentStep = 'catalog' | 'consent' | 'running' | 'summary';

export function App() {
  const [role, setRole] = useState<UserRole>('student');
  const [studentStep, setStudentStep] = useState<StudentStep>('catalog');

  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [examsLoading, setExamsLoading] = useState(true);
  const [examsError, setExamsError] = useState<string | null>(null);
  const [policy, setPolicy] = useState<PrivacyPolicy | null>(null);

  const [selectedExam, setSelectedExam] = useState<ExamSummary | null>(null);
  const [activeExamDetail, setActiveExamDetail] = useState<StudentExamDetail | null>(null);
  const [activeAttempt, setActiveAttempt] = useState<StartAttemptResponse | null>(null);
  const [submissionSummary, setSubmissionSummary] = useState<SubmitAttemptResponse | null>(null);

  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([api.listExams(), api.getPrivacyPolicy()])
      .then(([examList, privacyPolicy]) => {
        setExams(examList);
        setPolicy(privacyPolicy);
      })
      .catch((err) => {
        setExamsError(err instanceof Error ? err.message : 'Failed to connect to backend API');
      })
      .finally(() => setExamsLoading(false));
  }, []);

  const handleSelectExam = (exam: ExamSummary) => {
    setSelectedExam(exam);
    setActionError(null);
    setStudentStep('consent');
  };

  const handleStartExam = async (studentId: string, studentName?: string) => {
    if (!selectedExam) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const [detail, attempt] = await Promise.all([
        api.getExamDetail(selectedExam.id),
        api.startAttempt({
          examId: selectedExam.id,
          studentId,
          studentName,
          consentAccepted: true,
        }),
      ]);
      setActiveExamDetail(detail);
      setActiveAttempt(attempt);
      setStudentStep('running');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not start exam attempt');
    } finally {
      setActionLoading(false);
    }
  };

  const handleSubmitExam = async (answers: Record<string, number>) => {
    if (!activeAttempt) return;
    setActionLoading(true);
    try {
      const summary = await api.submitAttempt(activeAttempt.attemptId, {
        sessionToken: activeAttempt.sessionToken,
        answers,
      });
      setSubmissionSummary(summary);
      setStudentStep('summary');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to submit exam');
    } finally {
      setActionLoading(false);
    }
  };

  const handleResetToCatalog = () => {
    setSelectedExam(null);
    setActiveExamDetail(null);
    setActiveAttempt(null);
    setSubmissionSummary(null);
    setStudentStep('catalog');
    api.listExams().then(setExams).catch(() => {});
  };

  const isExamRunning = role === 'student' && studentStep === 'running';

  return (
    <div className="app-shell">
      <Header
        role={role}
        onRoleChange={(nextRole) => {
          setRole(nextRole);
          if (nextRole === 'student' && studentStep === 'catalog') {
            api.listExams().then(setExams).catch(() => {});
          }
        }}
        disableRoleSwitch={isExamRunning}
      />

      <main className="main-container">
        {role === 'instructor' ? (
          <InstructorDashboard />
        ) : studentStep === 'catalog' ? (
          <ExamCatalog
            exams={exams}
            loading={examsLoading}
            error={examsError}
            onSelectExam={handleSelectExam}
          />
        ) : studentStep === 'consent' && selectedExam ? (
          <PreExamConsent
            exam={selectedExam}
            policy={policy}
            starting={actionLoading}
            error={actionError}
            onBack={() => setStudentStep('catalog')}
            onStart={handleStartExam}
          />
        ) : studentStep === 'running' && activeExamDetail && activeAttempt ? (
          <ExamRunner
            exam={activeExamDetail}
            attempt={activeAttempt}
            submitting={actionLoading}
            onSubmit={handleSubmitExam}
          />
        ) : studentStep === 'summary' && submissionSummary && activeExamDetail ? (
          <SubmissionSummary
            examTitle={activeExamDetail.title}
            summary={submissionSummary}
            onReturnToCatalog={handleResetToCatalog}
          />
        ) : null}
      </main>
    </div>
  );
}

export default App;
