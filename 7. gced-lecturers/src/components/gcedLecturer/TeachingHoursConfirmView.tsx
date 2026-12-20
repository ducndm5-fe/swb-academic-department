/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Lock,
  Printer,
  Mail,
  HelpCircle,
  Copy,
  Check,
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ExternalLink,
  RefreshCw,
  Download,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import {
  CodBookingRecord,
  GcedLecturerProfile,
  GcedTermOption,
  PersonalTeachingReportSummary,
  PortalTabId,
  TutoringBookingRecord,
} from '../../types/gcedPortal';
import {
  formatDisplayDate,
  formatHours,
  GCED_CONFIRMATION_EMAIL,
  getConfirmationWindowStatus,
  getRecentPayrollCycles,
  isDateInRange,
  isNumericStaffId,
  MIN_COD_TUTORING_HOURS,
  normalizeHandle,
  PayrollCycleRange,
} from '../../utils/gcedPortalHelpers';
import { Button, EmptyState, ModalShell, SectionCard } from '../ui';

interface TeachingHoursConfirmViewProps {
  term: GcedTermOption;
  lecturer: GcedLecturerProfile;
  userEmail?: string;
  payrollCycle: PayrollCycleRange;
  reports: PersonalTeachingReportSummary[];
  allTutoringBookings: TutoringBookingRecord[];
  allCodBookings: CodBookingRecord[];
  isLoading: boolean;
  onRefresh: () => void;
  onNavigate: (tab: PortalTabId) => void;
}

export const TeachingHoursConfirmView: React.FC<TeachingHoursConfirmViewProps> = ({
  term,
  lecturer,
  userEmail,
  payrollCycle,
  reports,
  allTutoringBookings,
  allCodBookings,
  isLoading,
  onRefresh,
  onNavigate,
}) => {
  const recentCycles = useMemo(() => getRecentPayrollCycles(6), []);
  const [selectedCycleIdx, setSelectedCycleIdx] = useState(0);
  const [selectedReportIdx, setSelectedReportIdx] = useState(0);
  const [showGuideModal, setShowGuideModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [logoErr, setLogoErr] = useState(false);

  const activeCycle = recentCycles[selectedCycleIdx] || payrollCycle;
  const isCurrentCycle = selectedCycleIdx === 0;

  // Dynamic COD & Tutoring stats strictly for the selected payroll cycle
  const cycleTutoringBookings = useMemo(
    () =>
      allTutoringBookings.filter(
        (b) =>
          (b.status === 'pending_approval' || b.status === 'approved') &&
          isDateInRange(b.booking_date, activeCycle.start, activeCycle.end)
      ),
    [allTutoringBookings, activeCycle]
  );

  const cycleCodBookings = useMemo(
    () =>
      allCodBookings.filter(
        (b) =>
          (b.status === 'pending_approval' || b.status === 'approved') &&
          isDateInRange(b.booking_date, activeCycle.start, activeCycle.end)
      ),
    [allCodBookings, activeCycle]
  );

  const tutoringBookingHours = useMemo(
    () => cycleTutoringBookings.reduce((sum, b) => sum + (Number(b.total_hours) || 0), 0),
    [cycleTutoringBookings]
  );

  const codBookingHours = useMemo(
    () => cycleCodBookings.reduce((sum, b) => sum + (Number(b.total_hours) || 0), 0),
    [cycleCodBookings]
  );

  const reportCodOvertimeHours = useMemo(
    () =>
      reports.reduce((sum, r) => {
        const inCycle = r.sessions.filter(
          (s) => !s.isExcluded && isDateInRange(s.date, activeCycle.start, activeCycle.end)
        );
        return sum + inCycle.reduce((sSum, s) => sSum + (Number(s.overtimeHours) || 0), 0);
      }, 0),
    [reports, activeCycle]
  );

  const effectiveCodHours = Math.max(codBookingHours, reportCodOvertimeHours);
  const combinedCodTutoringHours = effectiveCodHours + tutoringBookingHours;

  const isUnlocked = combinedCodTutoringHours >= MIN_COD_TUTORING_HOURS;
  const remaining = Math.max(0, MIN_COD_TUTORING_HOURS - combinedCodTutoringHours);
  const pct = Math.min(100, (combinedCodTutoringHours / MIN_COD_TUTORING_HOURS) * 100);
  const windowStatus = getConfirmationWindowStatus();

  const emailPrefix = normalizeHandle(userEmail) || normalizeHandle(lecturer.emailFpt);
  const displayHandle =
    (lecturer.displayHandle && !isNumericStaffId(lecturer.displayHandle)
      ? lecturer.displayHandle
      : '') ||
    (emailPrefix && !isNumericStaffId(emailPrefix) ? emailPrefix : '') ||
    lecturer.displayHandle ||
    lecturer.localUser;

  const activeReport = reports[selectedReportIdx] || reports[0] || null;

  const emailSubject = useMemo(() => {
    return `[Teaching Hours Confirmation] ${lecturer.fullName} (${displayHandle}) – ${activeCycle.label}`;
  }, [lecturer.fullName, displayHandle, activeCycle.label]);

  const emailBody = useMemo(() => {
    const official = activeReport ? formatHours(activeReport.officialHours) : '0';
    const overtime = activeReport ? formatHours(activeReport.overtimeHours) : '0';
    const total = activeReport ? formatHours(activeReport.totalHours) : '0';

    return `Dear Global Citizenship Education Team,

I am writing to confirm my teaching hours statement for payroll cycle ${activeCycle.label} (${term.termCode}).

Lecturer details:
- Full Name: ${lecturer.fullName}
- Lecturer Account: ${displayHandle}
- Official Teaching Hours (in statement): ${official} hours
- COD / Overtime Hours (in statement): ${overtime} hours
- Total Teaching Hours: ${total} hours
- Payroll Cycle COD + Tutoring (${activeCycle.label}): ${formatHours(combinedCodTutoringHours)} hours (COD: ${formatHours(effectiveCodHours)}h, Tutoring: ${formatHours(tutoringBookingHours)}h)

Please find the screenshot / PDF or Excel reconciliation copy of my Teaching Hours Confirmation attached to this email.

I confirm that the teaching hours displayed above are accurate to the best of my knowledge. Please let me know if any additional verification is required.

Best regards,
${lecturer.fullName}
Account: ${displayHandle}
Swinburne Vietnam (Danang)`;
  }, [
    activeReport,
    activeCycle.label,
    term.termCode,
    lecturer.fullName,
    displayHandle,
    combinedCodTutoringHours,
    effectiveCodHours,
    tutoringBookingHours,
  ]);

  const mailtoUrl = useMemo(
    () =>
      `mailto:${GCED_CONFIRMATION_EMAIL}?subject=${encodeURIComponent(
        emailSubject
      )}&body=${encodeURIComponent(emailBody)}`,
    [emailSubject, emailBody]
  );

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Summary & Teaching Statement
    const summaryRows: (string | number)[][] = [
      ['Swinburne Vietnam (Danang) — Teaching Hours & Payroll Reconciliation'],
      ['Lecturer Name', lecturer.fullName],
      ['Account', displayHandle],
      ['Term', term.termCode],
      ['Payroll Cycle', `${activeCycle.label} (${activeCycle.shortLabel})`],
      ['COD Hours (Cycle)', Number(effectiveCodHours.toFixed(2))],
      ['Tutoring Hours (Cycle)', Number(tutoringBookingHours.toFixed(2))],
      ['Combined COD + Tutoring (h)', Number(combinedCodTutoringHours.toFixed(2))],
      [],
      ['No.', 'Date', 'Class', 'Slots', 'Official (h)', 'COD (h)', 'Note'],
    ];

    if (activeReport) {
      activeReport.sessions.forEach((s, idx) => {
        summaryRows.push([
          idx + 1,
          s.dateDisplay,
          s.className,
          s.slots.join(', ') || '—',
          Number(s.officialHours) || 0,
          Number(s.overtimeHours) || 0,
          s.note || '',
        ]);
      });
      summaryRows.push([
        '',
        '',
        '',
        'TOTAL',
        Number(activeReport.officialHours) || 0,
        Number(activeReport.overtimeHours) || 0,
        `${formatHours(activeReport.totalHours)} hours`,
      ]);
    } else {
      summaryRows.push(['', 'No teaching hours statement published for this term yet.']);
    }

    const ws1 = XLSX.utils.aoa_to_sheet(summaryRows);
    ws1['!cols'] = [{ wch: 6 }, { wch: 15 }, { wch: 16 }, { wch: 16 }, { wch: 13 }, { wch: 12 }, { wch: 36 }];
    XLSX.utils.book_append_sheet(wb, ws1, 'Teaching Statement');

    // Sheet 2: COD & Tutoring Bookings in selected cycle
    const bookingRows: (string | number)[][] = [
      [`COD & Tutoring Bookings — ${activeCycle.label}`],
      [],
      ['Type', 'Date', 'Time From', 'Time To', 'Hours', 'Class / Location', 'Status', 'Topic / Details'],
    ];

    for (const t of cycleTutoringBookings) {
      bookingRows.push([
        'Tutoring',
        formatDisplayDate(t.booking_date),
        t.time_from,
        t.time_to,
        Number(t.total_hours) || 0,
        `${t.class_name} · ${t.room_location}`,
        t.status,
        t.topic || '',
      ]);
    }
    for (const c of cycleCodBookings) {
      bookingRows.push([
        'COD',
        formatDisplayDate(c.booking_date),
        c.time_from,
        c.time_to,
        Number(c.total_hours) || 0,
        c.room_location || '',
        c.status,
        c.details || '',
      ]);
    }
    if (cycleTutoringBookings.length === 0 && cycleCodBookings.length === 0) {
      bookingRows.push(['—', 'No submitted COD or Tutoring bookings in this payroll cycle.']);
    }

    const ws2 = XLSX.utils.aoa_to_sheet(bookingRows);
    ws2['!cols'] = [
      { wch: 12 },
      { wch: 14 },
      { wch: 10 },
      { wch: 10 },
      { wch: 9 },
      { wch: 26 },
      { wch: 18 },
      { wch: 44 },
    ];
    XLSX.utils.book_append_sheet(wb, ws2, 'COD & Tutoring');

    const safeRange = `${activeCycle.start}_to_${activeCycle.end}`;
    XLSX.writeFile(wb, `Payroll_Reconciliation_${displayHandle}_${safeRange}.xlsx`);
  };

  // Shared Payroll Cycle Switcher control (rendered in both locked and unlocked states!)
  const cycleSwitcher = (
    <div className="inline-flex items-center rounded-[var(--radius-md)] border border-border-hairline bg-surface overflow-hidden">
      <button
        type="button"
        onClick={() => setSelectedCycleIdx((i) => Math.min(recentCycles.length - 1, i + 1))}
        disabled={selectedCycleIdx >= recentCycles.length - 1}
        aria-label="Previous payroll cycle"
        className="p-1.5 text-ink-secondary hover:bg-surface-subtle disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <select
        value={selectedCycleIdx}
        onChange={(e) => setSelectedCycleIdx(Number(e.target.value))}
        aria-label="Select payroll cycle"
        className="bg-surface px-2.5 py-1.5 text-xs font-mono font-semibold text-ink-primary focus:outline-none border-x border-border-hairline cursor-pointer"
      >
        {recentCycles.map((cyc, idx) => (
          <option key={cyc.start} value={idx}>
            {cyc.label}{idx === 0 ? ' (Current)' : ''}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => setSelectedCycleIdx((i) => Math.max(0, i - 1))}
        disabled={selectedCycleIdx <= 0}
        aria-label="Next payroll cycle"
        className="p-1.5 text-ink-secondary hover:bg-surface-subtle disabled:opacity-35 transition-colors cursor-pointer disabled:cursor-not-allowed"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );

  // Locked state for selected cycle
  if (!isUnlocked) {
    return (
      <div className="space-y-4">
        <SectionCard padding="md" className="no-print">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-xs font-semibold text-ink-muted">Payroll Cycle:</span>
              {cycleSwitcher}
            </div>
            <Button variant="outline" size="sm" onClick={handleExportExcel}>
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </Button>
          </div>
        </SectionCard>

        <SectionCard padding="lg" className="max-w-3xl mx-auto">
          <div className="flex flex-col items-center text-center py-6 space-y-4">
            <div className="w-14 h-14 rounded-full bg-status-warning-bg border border-status-warning-border flex items-center justify-center text-status-warning">
              <Lock className="w-6 h-6" />
            </div>

            <div className="space-y-1.5 max-w-lg">
              <h2 className="text-lg font-bold text-ink-primary">
                {isCurrentCycle
                  ? 'Teaching Hours Confirmation Is Currently Locked'
                  : `Below ${MIN_COD_TUTORING_HOURS}h Threshold for ${activeCycle.label}`}
              </h2>
              <p className="text-xs text-ink-secondary leading-relaxed">
                To view and confirm your personal teaching hours statement, your combined{' '}
                <strong>COD + Tutoring hours</strong> during{' '}
                <strong className="font-mono text-ink-primary">{activeCycle.label}</strong> (16th to 15th cycle) must reach at least{' '}
                <strong className="font-mono">{MIN_COD_TUTORING_HOURS} hours</strong>.
              </p>
            </div>

            <div className="w-full max-w-md pt-2 space-y-2">
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-semibold text-ink-secondary">
                  Payroll Progress ({activeCycle.shortLabel})
                </span>
                <span className="font-mono tabular-nums font-bold text-ink-primary">
                  {formatHours(combinedCodTutoringHours)} / {MIN_COD_TUTORING_HOURS}.0 hours
                </span>
              </div>
              <div className="h-2.5 w-full bg-surface-subtle rounded-full overflow-hidden border border-border-hairline">
                <div
                  className="h-full bg-brand-navy rounded-full transition-all duration-300"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] font-mono tabular-nums text-ink-muted pt-1">
                <span>COD Booking: {formatHours(codBookingHours)}h</span>
                <span aria-hidden="true">·</span>
                <span>Statement COD: {formatHours(reportCodOvertimeHours)}h</span>
                <span aria-hidden="true">·</span>
                <span>Tutoring: {formatHours(tutoringBookingHours)}h</span>
              </div>
              <p className="text-xs font-semibold text-status-warning pt-1">
                {formatHours(remaining)} more hour{remaining === 1 ? '' : 's'} required within {activeCycle.shortLabel} to unlock.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-3">
              <Button variant="primary" onClick={() => onNavigate('tutoring')}>
                <span>Book Tutoring</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
              <Button variant="navy" onClick={() => onNavigate('cod')}>
                <span>Book COD</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
              <Button variant="outline" onClick={onRefresh} disabled={isLoading}>
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
                <span>Recheck</span>
              </Button>
            </div>
          </div>

          {(cycleCodBookings.length > 0 || cycleTutoringBookings.length > 0) && (
            <div className="mt-5 pt-4 border-t border-border-hairline">
              <h3 className="text-xs font-bold text-ink-primary mb-2">
                Bookings in {activeCycle.label} ({cycleCodBookings.length + cycleTutoringBookings.length})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-surface-subtle/70 border-b border-border-hairline text-ink-muted font-semibold">
                      <th className="px-3 py-2">Type</th>
                      <th className="px-3 py-2">Date &amp; Time</th>
                      <th className="px-3 py-2 text-right">Hours</th>
                      <th className="px-3 py-2">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-hairline">
                    {cycleTutoringBookings.map((t) => (
                      <tr key={`t-${t.id}`}>
                        <td className="px-3 py-2 font-semibold text-emerald-700">Tutoring</td>
                        <td className="px-3 py-2 font-mono whitespace-nowrap">
                          {formatDisplayDate(t.booking_date)} · {t.time_from}–{t.time_to}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold">
                          {formatHours(t.total_hours)}h
                        </td>
                        <td className="px-3 py-2 text-ink-secondary">
                          {t.class_name} — {t.topic}
                        </td>
                      </tr>
                    ))}
                    {cycleCodBookings.map((c) => (
                      <tr key={`c-${c.id}`}>
                        <td className="px-3 py-2 font-semibold text-brand-navy">COD</td>
                        <td className="px-3 py-2 font-mono whitespace-nowrap">
                          {formatDisplayDate(c.booking_date)} · {c.time_from}–{c.time_to}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold">
                          {formatHours(c.total_hours)}h
                        </td>
                        <td className="px-3 py-2 text-ink-secondary">
                          {c.room_location} — {c.details}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="mt-4 pt-4 border-t border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-ink-muted">
            <span className="flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5 shrink-0" />
              <span>Monthly confirmation deadline: <strong>10th – 13th</strong> of every month</span>
            </span>
            <button
              type="button"
              onClick={() => setShowGuideModal(true)}
              className="text-brand-navy font-semibold hover:underline text-left sm:text-right cursor-pointer"
            >
              Read confirmation guide
            </button>
          </div>
        </SectionCard>

        <ModalShell
          isOpen={showGuideModal}
          onClose={() => setShowGuideModal(false)}
          title="Teaching Hours Confirmation Guide"
          subtitle="Submission instructions & monthly deadline"
          icon={<HelpCircle className="w-4 h-4" />}
          maxWidthClass="max-w-lg"
          footer={<Button variant="primary" onClick={() => setShowGuideModal(false)}>Got it</Button>}
        >
          <ol className="space-y-3 text-xs text-ink-secondary leading-relaxed list-decimal list-inside">
            <li>Ensure your combined <strong>COD + Tutoring hours</strong> reach at least <strong>{MIN_COD_TUTORING_HOURS} hours</strong> within the payroll cycle so the statement unlocks.</li>
            <li>Review your personal, read-only teaching hours statement synced from the Academic Department database.</li>
            <li>Click <strong>Export Excel</strong> for reconciliation or <strong>Print / PDF</strong> to save the statement as a PDF copy.</li>
            <li>Email it proactively to <strong className="font-mono text-ink-primary">{GCED_CONFIRMATION_EMAIL}</strong> using the pre-drafted email template.</li>
            <li>Complete submission strictly between the <strong>10th and 13th of each month</strong>.</li>
          </ol>
        </ModalShell>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Top Action Toolbar (no-print) */}
      <SectionCard padding="md" className="no-print">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              {cycleSwitcher}
              {windowStatus.isOpen ? (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-status-completed">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{windowStatus.label}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-status-warning">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>{windowStatus.label}</span>
                </span>
              )}
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span className="text-xs font-mono tabular-nums text-emerald-700 font-bold">
                {formatHours(combinedCodTutoringHours)} / {MIN_COD_TUTORING_HOURS}h met
              </span>
            </div>
            <p className="text-[11px] text-ink-muted">
              {windowStatus.detail} Showing cycle <strong>{activeCycle.shortLabel}</strong> (COD {formatHours(effectiveCodHours)}h · Tutoring {formatHours(tutoringBookingHours)}h).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {reports.length > 1 && (
              <select
                value={selectedReportIdx}
                onChange={(e) => setSelectedReportIdx(Number(e.target.value))}
                aria-label="Select report period"
                className="bg-surface border border-border-hairline rounded-[var(--radius-md)] px-2.5 py-1.5 text-xs font-medium text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/30"
              >
                {reports.map((rep, idx) => (
                  <option key={rep.reportId || idx} value={idx}>
                    {rep.reportName}
                  </option>
                ))}
              </select>
            )}

            <Button variant="outline" onClick={() => setShowGuideModal(true)}>
              <HelpCircle className="w-3.5 h-3.5" />
              <span>Guide</span>
            </Button>

            <Button variant="outline" onClick={handleExportExcel}>
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </Button>

            <Button variant="navy" onClick={() => setShowEmailModal(true)}>
              <Mail className="w-3.5 h-3.5" />
              <span>Draft Email</span>
            </Button>

            <Button variant="primary" onClick={() => window.print()} disabled={!activeReport}>
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF</span>
            </Button>
          </div>
        </div>
      </SectionCard>

      {/* Read-only Confirmation Document */}
      {isLoading ? (
        <SectionCard padding="lg">
          <div className="space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-surface-subtle rounded-[var(--radius-sm)] animate-pulse" />
            ))}
          </div>
        </SectionCard>
      ) : !activeReport ? (
        <EmptyState
          icon={<CalendarClock className="w-5 h-5" />}
          title={`No teaching hours data published for ${term.termCode}`}
          description="Your COD + Tutoring threshold is met for this payroll cycle, but the Academic Department has not recorded sessions or published a statement for this term yet."
        />
      ) : (
        <div
          id="print-document-container"
          className="doc-container bg-white text-black p-6 sm:p-10 border border-border-hairline shadow-(--shadow-elevated) rounded-[var(--radius-lg)] max-w-4xl mx-auto print:shadow-none print:border-none print:p-0 print:max-w-none"
        >
          {/* Official Header */}
          <div className="border-b border-black/20 pb-4 mb-5 flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              {!logoErr ? (
                <img
                  src="/logo-sut.png"
                  alt="Swinburne Vietnam"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoErr(true)}
                  className="h-12 w-auto object-contain shrink-0"
                />
              ) : (
                <div className="h-11 px-2.5 bg-brand-red text-white flex items-center font-bold text-xs rounded-xs">
                  SWINBURNE
                </div>
              )}
              <div>
                <div className="text-[13px] font-bold tracking-tight text-black">
                  Swinburne Vietnam
                </div>
                <div className="text-[11px] text-slate-600 font-medium">
                  Danang Location · Global Citizenship Education
                </div>
              </div>
            </div>
            <div className="text-right text-[10px] font-mono text-slate-600">
              <div>Read-Only Statement</div>
              <div>
                {activeReport.sourceType === 'official_report'
                  ? `Official Record (${activeReport.reportStatus || 'saved'})`
                  : 'Live Database Sync'}
              </div>
            </div>
          </div>

          <div className="text-center space-y-1 mb-6">
            <h2 className="text-lg sm:text-xl font-bold text-brand-red tracking-wide">
              PERSONAL TEACHING HOURS CONFIRMATION
            </h2>
            <p className="text-xs text-slate-600 font-mono">
              Payroll Cycle: {activeCycle.label} · Statement: {formatDisplayDate(activeReport.fromDate)} – {formatDisplayDate(activeReport.toDate)} ({term.termCode})
            </p>
          </div>

          {/* Lecturer Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 border border-black/15 rounded-[var(--radius-sm)] bg-slate-50/60 print:bg-transparent mb-6 text-xs">
            <div className="space-y-1">
              <div>
                <span className="text-slate-600">Lecturer Name:</span>{' '}
                <strong className="text-black">{lecturer.fullName}</strong>
              </div>
              <div>
                <span className="text-slate-600">Lecturer Account:</span>{' '}
                <strong className="font-mono text-black">{displayHandle}</strong>
              </div>
              <div>
                <span className="text-slate-600">Cycle COD + Tutoring:</span>{' '}
                <strong className="font-mono text-emerald-800">
                  {formatHours(combinedCodTutoringHours)}h
                </strong>{' '}
                <span className="text-[11px] text-slate-600">
                  (COD {formatHours(effectiveCodHours)}h · Tut {formatHours(tutoringBookingHours)}h)
                </span>
              </div>
            </div>
            <div className="space-y-1 sm:text-right font-mono tabular-nums">
              <div>
                <span className="font-sans text-slate-600">Official Hours:</span>{' '}
                <strong className="text-brand-navy">{formatHours(activeReport.officialHours)}h</strong>
              </div>
              <div>
                <span className="font-sans text-slate-600">COD / Overtime Hours:</span>{' '}
                <strong className="text-amber-800">{formatHours(activeReport.overtimeHours)}h</strong>
              </div>
              <div>
                <span className="font-sans text-slate-600">Grand Total:</span>{' '}
                <strong className="text-brand-red text-sm">{formatHours(activeReport.totalHours)}h</strong>
              </div>
            </div>
          </div>

          {/* Session Table (Read-only, zero edit inputs) */}
          <div className="overflow-x-auto">
            <table className="w-full border-collapse border border-black text-[11px]">
              <thead>
                <tr className="bg-slate-100 print:bg-transparent font-bold text-black">
                  <th className="border border-black px-2 py-2 w-10 text-center">No.</th>
                  <th className="border border-black px-3 py-2 text-left">Date</th>
                  <th className="border border-black px-3 py-2 text-left">Class</th>
                  <th className="border border-black px-2.5 py-2 text-center">Slots</th>
                  <th className="border border-black px-2.5 py-2 text-right">Official (h)</th>
                  <th className="border border-black px-2.5 py-2 text-right">COD (h)</th>
                  <th className="border border-black px-3 py-2 text-left">Note</th>
                </tr>
              </thead>
              <tbody>
                {activeReport.sessions.map((s, idx) => (
                  <tr key={s.id} className={s.isManual ? 'bg-amber-50/40 print:bg-transparent' : ''}>
                    <td className="border border-black px-2 py-1.5 text-center font-mono tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="border border-black px-3 py-1.5 font-mono tabular-nums whitespace-nowrap">
                      {s.dateDisplay}
                    </td>
                    <td className="border border-black px-3 py-1.5 font-mono font-semibold">
                      {s.className}
                    </td>
                    <td className="border border-black px-2.5 py-1.5 text-center font-mono text-slate-700">
                      {s.slots.join(', ') || '—'}
                    </td>
                    <td className="border border-black px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold">
                      {formatHours(s.officialHours)}
                    </td>
                    <td className="border border-black px-2.5 py-1.5 text-right font-mono tabular-nums font-semibold text-amber-900">
                      {s.overtimeHours > 0 ? formatHours(s.overtimeHours) : '—'}
                    </td>
                    <td className="border border-black px-3 py-1.5 text-slate-700">
                      {s.note || '—'}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-100 print:bg-transparent font-bold">
                  <td colSpan={4} className="border border-black px-3 py-2 text-right">
                    Total Teaching Hours
                  </td>
                  <td className="border border-black px-2.5 py-2 text-right font-mono tabular-nums">
                    {formatHours(activeReport.officialHours)}
                  </td>
                  <td className="border border-black px-2.5 py-2 text-right font-mono tabular-nums">
                    {formatHours(activeReport.overtimeHours)}
                  </td>
                  <td className="border border-black px-3 py-2 font-mono tabular-nums text-brand-red print:text-black">
                    {formatHours(activeReport.totalHours)} hours
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* COD & Tutoring Breakdown for selected cycle */}
          {(cycleCodBookings.length > 0 || cycleTutoringBookings.length > 0) && (
            <div className="mt-6">
              <h3 className="text-xs font-bold uppercase tracking-wide text-black mb-2">
                COD &amp; Tutoring Reconciliation ({activeCycle.label})
              </h3>
              <table className="w-full border-collapse border border-black text-[11px]">
                <thead>
                  <tr className="bg-slate-100 print:bg-transparent font-bold text-black">
                    <th className="border border-black px-2.5 py-1.5 text-left">Type</th>
                    <th className="border border-black px-2.5 py-1.5 text-left">Date &amp; Time</th>
                    <th className="border border-black px-2.5 py-1.5 text-right">Hours</th>
                    <th className="border border-black px-2.5 py-1.5 text-left">Class / Location</th>
                    <th className="border border-black px-2.5 py-1.5 text-left">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {cycleTutoringBookings.map((t) => (
                    <tr key={`p-tut-${t.id}`}>
                      <td className="border border-black px-2.5 py-1.5 font-semibold">Tutoring</td>
                      <td className="border border-black px-2.5 py-1.5 font-mono whitespace-nowrap">
                        {formatDisplayDate(t.booking_date)} · {t.time_from}–{t.time_to}
                      </td>
                      <td className="border border-black px-2.5 py-1.5 text-right font-mono font-semibold">
                        {formatHours(t.total_hours)}
                      </td>
                      <td className="border border-black px-2.5 py-1.5">
                        {t.class_name} · {t.room_location}
                      </td>
                      <td className="border border-black px-2.5 py-1.5">{t.topic}</td>
                    </tr>
                  ))}
                  {cycleCodBookings.map((c) => (
                    <tr key={`p-cod-${c.id}`}>
                      <td className="border border-black px-2.5 py-1.5 font-semibold">COD</td>
                      <td className="border border-black px-2.5 py-1.5 font-mono whitespace-nowrap">
                        {formatDisplayDate(c.booking_date)} · {c.time_from}–{c.time_to}
                      </td>
                      <td className="border border-black px-2.5 py-1.5 text-right font-mono font-semibold">
                        {formatHours(c.total_hours)}
                      </td>
                      <td className="border border-black px-2.5 py-1.5">{c.room_location}</td>
                      <td className="border border-black px-2.5 py-1.5">{c.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="mt-6 pt-4 border-t border-black/20 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-600">
            <span>
              Submit screenshot, PDF or Excel to <strong className="font-mono text-black">{GCED_CONFIRMATION_EMAIL}</strong> between the 10th and 13th monthly.
            </span>
            <span className="font-mono">
              Source: Academic Dept Supabase DB
            </span>
          </div>
        </div>
      )}

      {/* Submission Guide Modal */}
      <ModalShell
        isOpen={showGuideModal}
        onClose={() => setShowGuideModal(false)}
        title="How to Confirm Your Teaching Hours"
        subtitle="Deadline: 10th – 13th of every month"
        icon={<HelpCircle className="w-4 h-4" />}
        maxWidthClass="max-w-lg"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowGuideModal(false)}>
              Close
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setShowGuideModal(false);
                setShowEmailModal(true);
              }}
            >
              <Mail className="w-3.5 h-3.5" />
              <span>Open Email Draft</span>
            </Button>
          </>
        }
      >
        <div className="space-y-4 text-xs text-ink-secondary leading-relaxed">
          <ol className="space-y-3 list-decimal list-inside">
            <li>
              <strong>Check your hours carefully:</strong> Switch between the current and previous payroll cycles to verify teaching, COD, and Tutoring hours.
            </li>
            <li>
              <strong>Export your copy:</strong> Click <strong>Print / PDF</strong> to save a clean PDF or <strong>Export Excel</strong> for a reconciliation spreadsheet.
            </li>
            <li>
              <strong>Email proactively:</strong> Send the PDF/Excel copy to{' '}
              <strong className="font-mono text-ink-primary">{GCED_CONFIRMATION_EMAIL}</strong>.
            </li>
            <li>
              <strong>Meet the deadline:</strong> Submissions are accepted from the <strong>10th to the 13th of every month</strong>.
            </li>
          </ol>

          <div className="p-3 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] text-ink-muted">Recipient Email</div>
              <div className="font-mono font-bold text-ink-primary">{GCED_CONFIRMATION_EMAIL}</div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleCopy('recipient', GCED_CONFIRMATION_EMAIL)}
            >
              {copiedKey === 'recipient' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'recipient' ? 'Copied' : 'Copy'}</span>
            </Button>
          </div>
        </div>
      </ModalShell>

      {/* Pre-drafted Email Modal */}
      <ModalShell
        isOpen={showEmailModal}
        onClose={() => setShowEmailModal(false)}
        title="Pre-Drafted Confirmation Email"
        subtitle={`To: ${GCED_CONFIRMATION_EMAIL}`}
        icon={<Mail className="w-4 h-4" />}
        maxWidthClass="max-w-2xl"
        footer={
          <>
            <Button variant="outline" onClick={() => setShowEmailModal(false)}>
              Close
            </Button>
            <Button
              variant="outline"
              onClick={() => handleCopy('body', `To: ${GCED_CONFIRMATION_EMAIL}\nSubject: ${emailSubject}\n\n${emailBody}`)}
            >
              {copiedKey === 'body' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedKey === 'body' ? 'Copied Full Email' : 'Copy Full Email'}</span>
            </Button>
            <a
              href={mailtoUrl}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[var(--radius-md)] bg-brand-red text-white hover:bg-brand-red-hover transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Mail App</span>
            </a>
          </>
        }
      >
        <div className="space-y-4 text-xs">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="font-semibold text-ink-muted">To</span>
              <button
                type="button"
                onClick={() => handleCopy('to', GCED_CONFIRMATION_EMAIL)}
                className="text-[11px] font-semibold text-brand-navy hover:underline cursor-pointer"
              >
                {copiedKey === 'to' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline font-mono text-ink-primary">
              {GCED_CONFIRMATION_EMAIL}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="font-semibold text-ink-muted">Subject</span>
              <button
                type="button"
                onClick={() => handleCopy('subject', emailSubject)}
                className="text-[11px] font-semibold text-brand-navy hover:underline cursor-pointer"
              >
                {copiedKey === 'subject' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="px-3 py-2 rounded-[var(--radius-md)] bg-surface-subtle border border-border-hairline font-medium text-ink-primary">
              {emailSubject}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="font-semibold text-ink-muted">Body</span>
              <button
                type="button"
                onClick={() => handleCopy('content', emailBody)}
                className="text-[11px] font-semibold text-brand-navy hover:underline cursor-pointer"
              >
                {copiedKey === 'content' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <textarea
              readOnly
              rows={13}
              value={emailBody}
              className="w-full px-3 py-2.5 rounded-[var(--radius-md)] bg-surface border border-border-hairline text-xs leading-relaxed text-ink-primary font-sans focus:outline-none"
            />
          </div>

          <p className="text-[11px] text-ink-muted">
            Remember to attach your exported PDF or Excel reconciliation copy before sending.
          </p>
        </div>
      </ModalShell>
    </div>
  );
};
