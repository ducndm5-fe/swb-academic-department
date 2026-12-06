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
    { id: 'doc-attendance', key: 'attendance' as DocumentType, name: '1. Attendance List', icon: FileText },
    { id: 'doc-checkin', key: 'checkin' as DocumentType, name: '2. Check-in & Submission', icon: ClipboardList },
    { id: 'doc-delivery-exam', key: 'delivery-exam' as DocumentType, name: '3. Exam Sheet Delivery', icon: FileText },
    { id: 'doc-delivery-answer', key: 'delivery-answer' as DocumentType, name: '4. Answer Sheet Delivery', icon: FileCheck },
    { id: 'doc-report', key: 'report' as DocumentType, name: '5. Exam Report', icon: FileText },
    ...(formData.includeIncidentReport
      ? [{ id: 'doc-incident', key: 'incident' as DocumentType, name: '6. Incident Report', icon: AlertTriangle }]
      : []),
  ];

  const handleZoom = (delta: number) => {
    setZoomLevel((prev) => Math.min(130, Math.max(70, prev + delta)));
  };

  return (
    <div id="generated-documents-section" className="mt-6 space-y-6">
      {/* Sticky Document Control Bar */}
      <div className="bg-surface/95 backdrop-blur-md rounded-[var(--radius-lg)] shadow-(--shadow-card) border border-border-hairline p-3 sm:p-4 sticky top-3 z-20 no-print">
        <div className="flex flex-col lg:flex-row items-center justify-between gap-4">
          {/* Navigation Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto w-full lg:w-auto pb-1 lg:pb-0 no-scrollbar">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'all'
                  ? 'bg-brand-navy text-white shadow-xs'
                  : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle'
              }`}
            >
              All Documents ({docList.length})
            </button>
            {docList.map((doc) => {
              const Icon = doc.icon;
              return (
                <button
                  type="button"
                  key={doc.key}
                  onClick={() => setActiveTab(doc.key)}
                  className={`px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-medium whitespace-nowrap flex items-center gap-1.5 transition-colors cursor-pointer ${
                    activeTab === doc.key
                      ? 'bg-brand-navy text-white font-semibold shadow-xs'
                      : 'text-ink-secondary hover:text-ink-primary hover:bg-surface-subtle'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{doc.name}</span>
                </button>
              );
            })}
          </div>

          {/* Zoom & Print */}
          <div className="flex items-center justify-between lg:justify-end gap-3 w-full lg:w-auto">
            <div className="hidden sm:flex items-center gap-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] p-1 text-ink-secondary text-xs">
              <button
                type="button"
                onClick={() => handleZoom(-10)}
                className="p-1 hover:bg-surface rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                title="Zoom out"
                aria-label="Zoom out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="w-11 text-center font-mono font-medium">{zoomLevel}%</span>
              <button
                type="button"
                onClick={() => handleZoom(10)}
                className="p-1 hover:bg-surface rounded-[var(--radius-sm)] transition-colors cursor-pointer"
                title="Zoom in"
                aria-label="Zoom in"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
              {zoomLevel !== 100 && (
                <button
                  type="button"
                  onClick={() => setZoomLevel(100)}
                  className="px-1.5 py-0.5 text-[10px] text-ink-muted hover:text-ink-primary font-medium"
                >
                  100%
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => printAllDocuments()}
              className="flex items-center gap-2 px-4 py-2 bg-brand-navy hover:bg-brand-navy-hover text-white rounded-[var(--radius-md)] text-xs font-semibold transition-all shadow-xs active:scale-[0.98] cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Print Full Document Set (A4)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Document Pages Container */}
      <div
        className="doc-pages-container space-y-10 print:space-y-0 transition-transform origin-top duration-150"
        style={{ transform: zoomLevel !== 100 ? `scale(${zoomLevel / 100})` : 'none' }}
      >
        {(activeTab === 'all' || activeTab === 'attendance') && (
          <div className="doc-page-wrapper relative group print:static print:block print:w-full print:m-0 print:p-0">
            <div className="flex items-center justify-between w-full max-w-full mb-2.5 px-1 no-print">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-ink-primary">
                  Document 1: Student Attendance List
                </span>
                <span className="text-[11px] text-ink-secondary font-mono bg-surface border border-border-hairline px-2 py-0.5 rounded-md">
                  07.03-BM
                </span>
              </div>
              <button
                type="button"
                onClick={() => printTargetDocument('doc-attendance')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-md)] border border-border-hairline shadow-xs transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-brand-navy" />
                <span>Print this page</span>
              </button>
            </div>

            <DocAttendance formData={formData} students={students} />
          </div>
        )}

        {(activeTab === 'all' || activeTab === 'checkin') && (
          <div className="doc-page-wrapper relative group print:static print:block print:w-full print:m-0 print:p-0">
            <div className="flex items-center justify-between w-full max-w-full mb-2.5 px-1 no-print">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-ink-primary">
                  Document 2: Check-in & Submission List
                </span>
                <span className="text-[11px] text-ink-secondary font-mono bg-surface border border-border-hairline px-2 py-0.5 rounded-md">
                  07.04-BM
                </span>
              </div>
              <button
                type="button"
                onClick={() => printTargetDocument('doc-checkin')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-md)] border border-border-hairline shadow-xs transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-brand-navy" />
                <span>Print this page</span>
              </button>
            </div>

            <DocCheckin formData={formData} students={students} />
          </div>
        )}

        {(activeTab === 'all' || activeTab === 'delivery-exam') && (
          <div className="doc-page-wrapper relative group print:static print:block print:w-full print:m-0 print:p-0">
            <div className="flex items-center justify-between w-full max-w-full mb-2.5 px-1 no-print">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-ink-primary">
                  Document 3: Exam Sheet Delivery Record
                </span>
                <span className="text-[11px] text-ink-secondary font-mono bg-surface border border-border-hairline px-2 py-0.5 rounded-md">
                  07.08-BM
                </span>
              </div>
              <button
                type="button"
                onClick={() => printTargetDocument('doc-delivery-exam')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-md)] border border-border-hairline shadow-xs transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-brand-navy" />
                <span>Print this page</span>
              </button>
            </div>

            <DocExamDelivery formData={formData} />
          </div>
        )}

        {(activeTab === 'all' || activeTab === 'delivery-answer') && (
          <div className="doc-page-wrapper relative group print:static print:block print:w-full print:m-0 print:p-0">
            <div className="flex items-center justify-between w-full max-w-full mb-2.5 px-1 no-print">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-ink-primary">
                  Document 4: Answer Sheet Delivery Record
                </span>
                <span className="text-[11px] text-ink-secondary font-mono bg-surface border border-border-hairline px-2 py-0.5 rounded-md">
                  07.12-BM
                </span>
              </div>
              <button
                type="button"
                onClick={() => printTargetDocument('doc-delivery-answer')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-md)] border border-border-hairline shadow-xs transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-brand-navy" />
                <span>Print this page</span>
              </button>
            </div>

            <DocAnswerDelivery formData={formData} />
          </div>
        )}

        {(activeTab === 'all' || activeTab === 'report') && (
          <div className="doc-page-wrapper relative group print:static print:block print:w-full print:m-0 print:p-0">
            <div className="flex items-center justify-between w-full max-w-full mb-2.5 px-1 no-print">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-ink-primary">
                  Document 5: Exam Administration Report
                </span>
                <span className="text-[11px] text-ink-secondary font-mono bg-surface border border-border-hairline px-2 py-0.5 rounded-md">
                  07.11-BM
                </span>
              </div>
              <button
                type="button"
                onClick={() => printTargetDocument('doc-report')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-md)] border border-border-hairline shadow-xs transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-brand-navy" />
                <span>Print this page</span>
              </button>
            </div>

            <DocExamReport formData={formData} />
          </div>
        )}

        {formData.includeIncidentReport && (activeTab === 'all' || activeTab === 'incident') && (
          <div className="doc-page-wrapper relative group print:static print:block print:w-full print:m-0 print:p-0">
            <div className="flex items-center justify-between w-full max-w-full mb-2.5 px-1 no-print">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-ink-primary">
                  Document 6: Exam Incident Report
                </span>
                <span className="text-[11px] text-ink-secondary font-mono bg-surface border border-border-hairline px-2 py-0.5 rounded-md">
                  07.15-BM
                </span>
              </div>
              <button
                type="button"
                onClick={() => printTargetDocument('doc-incident')}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-md)] border border-border-hairline shadow-xs transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5 text-brand-navy" />
                <span>Print this page</span>
              </button>
            </div>

            <DocExamIncident formData={formData} />
          </div>
        )}
      </div>
    </div>
  );
};
