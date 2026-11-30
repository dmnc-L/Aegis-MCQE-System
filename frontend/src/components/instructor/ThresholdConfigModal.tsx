import { useState } from 'react';
import { Sliders, X } from 'lucide-react';
import { api } from '../../api/client';
import { AnomalyConfig, InstructorExam } from '../../types';

interface ThresholdConfigModalProps {
  exam: InstructorExam;
  onClose: () => void;
  onSaved: () => void;
}

export function ThresholdConfigModal({ exam, onClose, onSaved }: ThresholdConfigModalProps) {
  const [config, setConfig] = useState<AnomalyConfig>({ ...exam.anomalyConfig });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setNum = (key: keyof AnomalyConfig, val: number) => {
    setConfig((prev) => ({ ...prev, [key]: val }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await api.updateExamConfig(exam.id, config);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update configuration');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-backdrop">
      <div className="modal-card modal-lg">
        <div className="modal-header">
          <div className="row-gap-sm">
            <Sliders size={18} />
            <h3>Anomaly Weights &amp; Thresholds — {exam.title}</h3>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="modal-body stack-md">
          <p className="muted small">
            Adjusting weights or thresholds immediately recalculates explainable integrity scores
            for all existing attempts on this exam.
          </p>

          {error && <div className="alert alert-danger">{error}</div>}

          <div className="config-grid">
            <div className="panel stack-sm">
              <h4>Browser &amp; Focus Integrity</h4>
              <label className="config-field">
                <span>Tab Switch Free Allowance</span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={10}
                  value={config.tabSwitchFreeAllowance}
                  onChange={(e) => setNum('tabSwitchFreeAllowance', Number(e.target.value))}
                />
              </label>
              <label className="config-field">
                <span>Tab Switch Weight (pts)</span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={50}
                  value={config.tabSwitchWeight}
                  onChange={(e) => setNum('tabSwitchWeight', Number(e.target.value))}
                />
              </label>
              <label className="config-field">
                <span>Away Duration Threshold (ms)</span>
                <input
                  type="number"
                  className="input"
                  min={1000}
                  step={1000}
                  value={config.awayDurationThresholdMs}
                  onChange={(e) => setNum('awayDurationThresholdMs', Number(e.target.value))}
                />
              </label>
              <label className="config-field">
                <span>Fullscreen Exit Weight (pts)</span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={50}
                  value={config.fullscreenExitWeight}
                  onChange={(e) => setNum('fullscreenExitWeight', Number(e.target.value))}
                />
              </label>
              <label className="config-field">
                <span>Restricted Action Weight (pts)</span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={50}
                  value={config.restrictedActionWeight}
                  onChange={(e) => setNum('restrictedActionWeight', Number(e.target.value))}
                />
              </label>
            </div>

            <div className="panel stack-sm">
              <h4>Behavioral MCQ Telemetry</h4>
              <label className="config-field">
                <span>Min Question Reading Time (ms)</span>
                <input
                  type="number"
                  className="input"
                  min={500}
                  step={500}
                  value={config.minQuestionTimeMs}
                  onChange={(e) => setNum('minQuestionTimeMs', Number(e.target.value))}
                />
              </label>
              <label className="config-field">
                <span>Fast Response Weight (pts)</span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={50}
                  value={config.fastResponseWeight}
                  onChange={(e) => setNum('fastResponseWeight', Number(e.target.value))}
                />
              </label>
              <label className="config-field">
                <span>Answer Burst Threshold (changes)</span>
                <input
                  type="number"
                  className="input"
                  min={2}
                  max={20}
                  value={config.answerBurstThreshold}
                  onChange={(e) => setNum('answerBurstThreshold', Number(e.target.value))}
                />
              </label>
              <label className="config-field">
                <span>Answer Burst Weight (pts)</span>
                <input
                  type="number"
                  className="input"
                  min={0}
                  max={50}
                  value={config.answerBurstWeight}
                  onChange={(e) => setNum('answerBurstWeight', Number(e.target.value))}
                />
              </label>
              <label className="config-field">
                <span>Prolonged Idle Threshold (ms)</span>
                <input
                  type="number"
                  className="input"
                  min={5000}
                  step={5000}
                  value={config.idleThresholdMs}
                  onChange={(e) => setNum('idleThresholdMs', Number(e.target.value))}
                />
              </label>
            </div>
          </div>

          <div className="panel two-col">
            <label className="config-field">
              <span>Medium Risk Threshold (0–99)</span>
              <input
                type="number"
                className="input"
                min={1}
                max={99}
                value={config.mediumRiskThreshold}
                onChange={(e) => setNum('mediumRiskThreshold', Number(e.target.value))}
              />
            </label>
            <label className="config-field">
              <span>High Risk Threshold (2–100)</span>
              <input
                type="number"
                className="input"
                min={2}
                max={100}
                value={config.highRiskThreshold}
                onChange={(e) => setNum('highRiskThreshold', Number(e.target.value))}
              />
            </label>
          </div>

          <div className="modal-footer">
            <button type="button" className="btn btn-outline" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Saving & Recalculating...' : 'Save & Recalculate Scores'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
