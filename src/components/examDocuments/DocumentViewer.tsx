import React, { useState } from 'react';
import {
  Printer,
  FileCheck,
  ClipboardList,
  FileText,
  AlertTriangle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { DocumentType, ExamFormData, ExamStudent } from '../../types/examDocuments';
import { DocAttendance } from './DocAttendance';
import { DocCheckin } from './DocCheckin';
import { DocExamDelivery } from './DocExamDelivery';
import { DocAnswerDelivery } from './DocAnswerDelivery';
import { DocExamReport } from './DocExamReport';
import { DocExamIncident } from './DocExamIncident';
import { printAllDocuments, printTargetDocument } from '../../utils/examDocuments/helpers';

interface DocumentViewerProps {
  formData: ExamFormData;
  students: ExamStudent[];
}

export const DocumentViewer: React.FC<DocumentViewerProps> = ({
  formData,
  students,
}) => {
  const [activeTab, setActiveTab] = useState<DocumentType>('all');
  const [zoomLevel, setZoomLevel] = useState<number>(100);

  const docList = [
    { id: 'doc-attendance', key: 'attendance' as DocumentType, name: '1. Attendance', icon: FileText },
    { id: 'doc-checkin', key: 'checkin' as DocumentType, name: '2. Check-in', icon: ClipboardList },
    { id: 'doc-delivery-exam', key: 'delivery-exam' as DocumentType, name: '3. Exam Delivery', icon: FileText },
    { id: 'doc-delivery-answer', key: 'delivery-answer' as DocumentType, name: '4. Answer Delivery', icon: FileCheck },
    { id: 'doc-report', key: 'report' as DocumentType, name: '5. Report', icon: FileText },
    ...(formData.includeIncidentReport
      ? [{ id: 'doc-incident', key: 'incident' as DocumentType, name: '6. Incident', icon: AlertTriangle }]
      : []),
  ];

  const handleZoom = (delta: number) => {
    setZoomLevel((prev) => Math.min(130, Math.max(70, prev + delta)));
  };

  return (
    <div id="generated-documents-section" className="mt-5 space-y-4">
      {/* Sticky Document Control Bar */}
      <div className="bg-surface/95 backdrop-blur-md rounded-[var(--radius-lg)] shadow-(--shadow-card) border border-border-hairline p-2.5 sm:px-3.5 sm:py-2.5 sticky top-3 z-20 no-print">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
          {/* Segmented Navigation Tabs */}
          <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-[var(--radius-md)] border border-border-hairline overflow-x-auto w-full lg:w-auto no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-2.5 py-1.5 rounded-[var(--radius-sm)] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === 'all'
                  ? 'bg-surface text-brand-navy shadow-(--shadow-card)'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              All ({docList.length})
            </button>
            {docList.map((doc) => {
              const Icon = doc.icon;
              return (
                <button
                  type="button"
                  key={doc.key}
                  onClick={() => setActiveTab(doc.key)}
                  className={`px-2.5 py-1.5 rounded-[var(--radius-sm)] text-xs font-medium whitespace-nowrap shrink-0 flex items-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === doc.key
                      ? 'bg-surface text-brand-navy font-semibold shadow-(--shadow-card)'
                      : 'text-ink-secondary hover:text-ink-primary'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{doc.name}</span>
                </button>
              );
            })}
          </div>

          {/* Zoom & Print */}
          <div className="flex items-center justify-between lg:justify-end gap-2 w-full lg:w-auto shrink-0">
            <div className="hidden sm:flex items-center gap-0.5 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] p-0.5 text-ink-secondary text-xs">
              <button
                type="button"
                onClick={() => handleZoom(-10)}
                className="p-1.5 hover:bg-surface rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                title="Zoom out"
                aria-label="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="w-11 text-center font-mono tabular-nums font-medium">{zoomLevel}%</span>
              <button
                type="button"
                onClick={() => handleZoom(10)}
                className="p-1.5 hover:bg-surface rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                title="Zoom in"
                aria-label="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {zoomLevel !== 100 && (
                <button
                  type="button"
                  onClick={() => setZoomLevel(100)}
                  className="px-2 py-1 text-[11px] text-ink-muted hover:text-ink-primary font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => printAllDocuments()}
              className="flex items-center gap-1.5 px-3.5 py-2 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-[var(--radius-md)] text-xs font-semibold transition-colors shadow-xs cursor-pointer whitespace-nowrap shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print All</span>
            </button>
          </div>
        </div>
      </div>

      {/* Document Pages Stage */}
      <div className="bg-surface-subtle/70 border border-border-hairline rounded-[var(--radius-lg)] p-4 sm:p-6 lg:p-8 print:bg-transparent print:border-none print:p-0">
        <div
          className="doc-pages-container space-y-8 print:space-y-0 transition-transform origin-top duration-150"
          style={{ transform: zoomLevel !== 100 ? `scale(${zoomLevel / 100})` : 'none' }}
        >
          {(activeTab === 'all' || activeTab === 'attendance') && (
            <div className="doc-page-wrapper relative group print:static print:block print:w-full print:m-0 print:p-0">
              <div className="flex items-center justify-between w-full max-w-full mb-2.5 px-0.5 no-print">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-ink-muted">07.03-BM</span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-bold text-ink-primary">
                    Student Attendance List
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => printTargetDocument('doc-attendance')}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-sm)] border border-border-hairline shadow-(--shadow-card) transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5 text-brand-navy" />
                  <span>Print</span>
                </button>
              </div>

              <DocAttendance formData={formData} students={students} />
            </div>
          )}

          {(activeTab === 'all' || activeTab === 'checkin') && (
            <div className="doc-page-wrapper relative group print:static print:block print:w-full print:m-0 print:p-0">
              <div className="flex items-center justify-between w-full max-w-full mb-2.5 px-0.5 no-print">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-ink-muted">07.04-BM</span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-bold text-ink-primary">
                    Check-in &amp; Submission List
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => printTargetDocument('doc-checkin')}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-sm)] border border-border-hairline shadow-(--shadow-card) transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5 text-brand-navy" />
                  <span>Print</span>
                </button>
              </div>

              <DocCheckin formData={formData} students={students} />
            </div>
          )}

          {(activeTab === 'all' || activeTab === 'delivery-exam') && (
            <div className="doc-page-wrapper relative group print:static print:block print:w-full print:m-0 print:p-0">
              <div className="flex items-center justify-between w-full max-w-full mb-2.5 px-0.5 no-print">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-ink-muted">07.08-BM</span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-bold text-ink-primary">
                    Exam Sheet Delivery Record
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => printTargetDocument('doc-delivery-exam')}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-sm)] border border-border-hairline shadow-(--shadow-card) transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5 text-brand-navy" />
                  <span>Print</span>
                </button>
              </div>

              <DocExamDelivery formData={formData} />
            </div>
          )}

          {(activeTab === 'all' || activeTab === 'delivery-answer') && (
            <div className="doc-page-wrapper relative group print:static print:block print:w-full print:m-0 print:p-0">
              <div className="flex items-center justify-between w-full max-w-full mb-2.5 px-0.5 no-print">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-ink-muted">07.12-BM</span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-bold text-ink-primary">
                    Answer Sheet Delivery Record
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => printTargetDocument('doc-delivery-answer')}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-sm)] border border-border-hairline shadow-(--shadow-card) transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5 text-brand-navy" />
                  <span>Print</span>
                </button>
              </div>

              <DocAnswerDelivery formData={formData} />
            </div>
          )}

          {(activeTab === 'all' || activeTab === 'report') && (
            <div className="doc-page-wrapper relative group print:static print:block print:w-full print:m-0 print:p-0">
              <div className="flex items-center justify-between w-full max-w-full mb-2.5 px-0.5 no-print">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-ink-muted">07.11-BM</span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-bold text-ink-primary">
                    Exam Administration Report
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => printTargetDocument('doc-report')}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-sm)] border border-border-hairline shadow-(--shadow-card) transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5 text-brand-navy" />
                  <span>Print</span>
                </button>
              </div>

              <DocExamReport formData={formData} />
            </div>
          )}

          {formData.includeIncidentReport && (activeTab === 'all' || activeTab === 'incident') && (
            <div className="doc-page-wrapper relative group print:static print:block print:w-full print:m-0 print:p-0">
              <div className="flex items-center justify-between w-full max-w-full mb-2.5 px-0.5 no-print">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-ink-muted">07.15-BM</span>
                  <span aria-hidden="true" className="text-ink-muted">·</span>
                  <span className="font-bold text-ink-primary">
                    Exam Incident Report
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => printTargetDocument('doc-incident')}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-sm)] border border-border-hairline shadow-(--shadow-card) transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Printer className="w-3.5 h-3.5 text-brand-navy" />
                  <span>Print</span>
                </button>
              </div>

              <DocExamIncident formData={formData} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
