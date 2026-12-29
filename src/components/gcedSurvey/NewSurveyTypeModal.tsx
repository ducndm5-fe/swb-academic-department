import React, { useState } from 'react';
import { StudentFeedbackTemplate, SurveyType } from '../../types/gcedSurvey';
import { ModalShell, Button } from '../ui';
import { Users, ClipboardCheck, ArrowRight, Check, Sparkles } from 'lucide-react';

interface NewSurveyTypeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: (type: SurveyType, template?: StudentFeedbackTemplate) => void;
}

export const NewSurveyTypeModal: React.FC<NewSurveyTypeModalProps> = ({
  isOpen,
  onClose,
  onConfirm,
}) => {
  const [selectedType, setSelectedType] = useState<SurveyType>('student_feedback');
  const [selectedTemplate, setSelectedTemplate] = useState<StudentFeedbackTemplate>('gced_standard');

  const handleContinue = () => {
    onConfirm(
      selectedType,
      selectedType === 'student_feedback' ? selectedTemplate : undefined
    );
  };

  return (
    <ModalShell
      isOpen={isOpen}
      onClose={onClose}
      title="Choose Survey Type"
      subtitle="Select the respondent workflow to load its question template"
      icon={<Sparkles className="w-4 h-4" />}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setSelectedType('student_feedback')}
            className={`p-4 rounded-[var(--radius-lg)] border text-left transition-all flex flex-col justify-between gap-3 ${
              selectedType === 'student_feedback'
                ? 'border-brand-navy bg-brand-navy/5 ring-2 ring-brand-navy/15'
                : 'border-border-hairline bg-surface hover:bg-surface-subtle'
            }`}
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-[var(--radius-md)] bg-brand-navy/10 text-brand-navy flex items-center justify-center">
                  <Users className="w-4 h-4" />
                </div>
                {selectedType === 'student_feedback' && (
                  <span className="w-5 h-5 rounded-full bg-brand-navy text-white flex items-center justify-center">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink-primary">Student Feedback</h3>
                <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                  Evaluate module quality, learning activities, and assigned instructors.
                </p>
              </div>
            </div>
            <div className="text-[11px] font-semibold text-brand-navy">
              GCED Standard &amp; Vovinam templates
            </div>
          </button>

          <button
            type="button"
            onClick={() => setSelectedType('classroom_observation')}
            className={`p-4 rounded-[var(--radius-lg)] border text-left transition-all flex flex-col justify-between gap-3 ${
              selectedType === 'classroom_observation'
                ? 'border-brand-navy bg-brand-navy/5 ring-2 ring-brand-navy/15'
                : 'border-border-hairline bg-surface hover:bg-surface-subtle'
            }`}
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="w-9 h-9 rounded-[var(--radius-md)] bg-brand-navy/10 text-brand-navy flex items-center justify-center">
                  <ClipboardCheck className="w-4 h-4" />
                </div>
                {selectedType === 'classroom_observation' && (
                  <span className="w-5 h-5 rounded-full bg-brand-navy text-white flex items-center justify-center">
                    <Check className="w-3 h-3" />
                  </span>
                )}
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink-primary">Classroom Observation</h3>
                <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                  Structured A–D teaching rubrics and notes for live class observation.
                </p>
              </div>
            </div>
            <div className="text-[11px] font-semibold text-brand-navy">
              Single-teacher selector + A–D rubric
            </div>
          </button>
        </div>

        {selectedType === 'student_feedback' && (
          <div className="p-4 rounded-[var(--radius-lg)] bg-surface-subtle border border-border-hairline space-y-3">
            <div className="text-xs font-bold text-ink-primary">Question Template</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setSelectedTemplate('gced_standard')}
                className={`p-3 rounded-[var(--radius-md)] border text-left transition-all ${
                  selectedTemplate === 'gced_standard'
                    ? 'bg-surface border-brand-navy ring-1 ring-brand-navy/25'
                    : 'bg-surface/70 border-border-hairline hover:bg-surface'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink-primary">
                    GCED Standard (EGC / GCS)
                  </span>
                  {selectedTemplate === 'gced_standard' && (
                    <Check className="w-3.5 h-3.5 text-brand-navy" />
                  )}
                </div>
                <p className="text-[11px] text-ink-muted mt-1">
                  7 module items + 6 instructor criteria per assigned lecturer.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setSelectedTemplate('vovinam')}
                className={`p-3 rounded-[var(--radius-md)] border text-left transition-all ${
                  selectedTemplate === 'vovinam'
                    ? 'bg-surface border-brand-navy ring-1 ring-brand-navy/25'
                    : 'bg-surface/70 border-border-hairline hover:bg-surface'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-ink-primary">
                    Vovinam Program (VOV)
                  </span>
                  {selectedTemplate === 'vovinam' && (
                    <Check className="w-3.5 h-3.5 text-brand-navy" />
                  )}
                </div>
                <p className="text-[11px] text-ink-muted mt-1">
                  10 VOV module questions + 5 teaching performance items.
                </p>
              </button>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-border-hairline flex items-center justify-end gap-2.5">
          <Button variant="outline" size="md" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" size="md" onClick={handleContinue}>
            <span>Continue to Editor</span>
            <ArrowRight className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </ModalShell>
  );
};
