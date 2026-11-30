import { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { api } from '../../api/client';

interface ExamBuilderModalProps {
  onClose: () => void;
  onCreated: () => void;
}

interface QuestionDraft {
  prompt: string;
  options: string[];
  correctIndex: number;
  points: number;
}

export function ExamBuilderModal({ onClose, onCreated }: ExamBuilderModalProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(15);
  const [requireFullscreen, setRequireFullscreen] = useState(true);
  const [questions, setQuestions] = useState<QuestionDraft[]>([
    {
      prompt: '',
      options: ['', '', '', ''],
      correctIndex: 0,
      points: 2,
    },
  ]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      { prompt: '', options: ['', '', '', ''], correctIndex: 0, points: 2 },
    ]);
  };

  const removeQuestion = (idx: number) => {
    if (questions.length <= 1) return;
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const updateQuestion = (idx: number, patch: Partial<QuestionDraft>) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  };

  const updateOption = (qIdx: number, optIdx: number, value: string) => {
    setQuestions((prev) =>
      prev.map((q, i) =>
        i === qIdx
          ? { ...q, options: q.options.map((o, oi) => (oi === optIdx ? value : o)) }
          : q
      )
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.createExam({
        title: title.trim(),
        description: description.trim(),
        durationMinutes,
        requireFullscreen,
        questions: questions.map((q) => ({
          prompt: q.prompt.trim(),
          options: q.options.map((o) => o.trim()),
          correctIndex: q.correctIndex,
          points: q.points,
        })),
      });
      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create exam');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card modal-lg">
        <div className="modal-header">
          <h3>Create New MCQ Exam</h3>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body stack-md">
          {error && <div className="alert alert-danger">{error}</div>}

          <div className="two-col">
            <div className="form-group">
              <label>Exam Title</label>
              <input
                className="input"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Network Security Quiz"
                required
              />
            </div>

            <div className="form-group">
              <label>Duration (minutes)</label>
              <input
                type="number"
                className="input"
                min={1}
                max={240}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(Number(e.target.value))}
                required
              />
            </div>
          </div>

          <div className="form-group">
            <label>Description</label>
            <textarea
              className="input"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief overview shown to students before consent..."
              required
            />
          </div>

          <label className="consent-checkbox">
            <input
              type="checkbox"
              checked={requireFullscreen}
              onChange={(e) => setRequireFullscreen(e.target.checked)}
            />
            <span>Request fullscreen mode during exam</span>
          </label>

          <div className="divider" />

          <div className="section-header">
            <h4>MCQ Questions ({questions.length})</h4>
            <button type="button" className="btn btn-outline btn-sm" onClick={addQuestion}>
              <Plus size={14} /> Add Question
            </button>
          </div>

          <div className="stack-md">
            {questions.map((q, qIdx) => (
              <div key={qIdx} className="panel stack-sm">
                <div className="section-header">
                  <strong>Question {qIdx + 1}</strong>
                  <div className="row-gap-sm">
                    <label className="small muted">
                      Points:
                      <input
                        type="number"
                        min={1}
                        max={20}
                        className="input input-inline"
                        value={q.points}
                        onChange={(e) =>
                          updateQuestion(qIdx, { points: Number(e.target.value) })
                        }
                      />
                    </label>
                    {questions.length > 1 && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm text-danger"
                        onClick={() => removeQuestion(qIdx)}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>

                <input
                  className="input"
                  value={q.prompt}
                  onChange={(e) => updateQuestion(qIdx, { prompt: e.target.value })}
                  placeholder="Enter question prompt..."
                  required
                />

                <div className="options-builder">
                  {q.options.map((opt, optIdx) => (
                    <div key={optIdx} className="option-builder-row">
                      <input
                        type="radio"
                        name={`correct-${qIdx}`}
                        checked={q.correctIndex === optIdx}
                        onChange={() => updateQuestion(qIdx, { correctIndex: optIdx })}
                        title="Mark as correct answer"
                      />
                      <input
                        className="input"
                        value={opt}
                        onChange={(e) => updateOption(qIdx, optIdx, e.target.value)}
                        placeholder={`Option ${String.fromCharCode(65 + optIdx)}`}
                        required
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-outline" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Creating...' : 'Create Exam'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
