import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Pencil,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { useAuth } from './AuthGate';
import { Button, ErrorCard, ModalShell, SectionCard } from './ui';
import { fetchMonthDutyRoster, saveDutyRosterChanges } from '../services/dutyRosterService';
import {
  buildMonthWeeks,
  DUTY_OFFICER_OPTIONS,
  DutyAssignment,
  formatDutyFullDate,
  getChangedDutyEntries,
  getCurrentMonthInHoChiMinh,
  getMonthRange,
  getOfficerDisplayName,
  HQ_DUTY_DAYS,
  isIsoDateSunday,
  MonthSelection,
  parseRosterRows,
  shiftMonth,
} from '../utils/dutyRoster';

interface HqDutyRosterSectionProps {
  regulationsSlot: React.ReactNode;
}

type PendingNavigationIntent =
  | { type: 'month'; nextMonth: MonthSelection }
  | { type: 'exit_edit' };

interface SaveBannerState {
  type: 'success' | 'error';
  message: string;
}

const CuteFlowerIcon: React.FC<{ className?: string }> = ({ className = 'w-3.5 h-3.5 shrink-0' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <circle cx="12" cy="5.5" r="3.4" fill="#FB7185" stroke="#E11D48" strokeWidth="1.2" />
    <circle cx="18.18" cy="9.99" r="3.4" fill="#FB7185" stroke="#E11D48" strokeWidth="1.2" />
    <circle cx="15.82" cy="17.26" r="3.4" fill="#FB7185" stroke="#E11D48" strokeWidth="1.2" />
    <circle cx="8.18" cy="17.26" r="3.4" fill="#FB7185" stroke="#E11D48" strokeWidth="1.2" />
    <circle cx="5.82" cy="9.99" r="3.4" fill="#FB7185" stroke="#E11D48" strokeWidth="1.2" />
    <circle cx="12" cy="12" r="3.1" fill="#FDE047" stroke="#E11D48" strokeWidth="1.2" />
  </svg>
);

export const HqDutyRosterSection: React.FC<HqDutyRosterSectionProps> = ({
  regulationsSlot,
}) => {
  const { user } = useAuth();

  const [selectedMonth, setSelectedMonth] = useState<MonthSelection>(() =>
    getCurrentMonthInHoChiMinh()
  );
  const [savedAssignments, setSavedAssignments] = useState<Record<string, DutyAssignment>>({});
  const [draftAssignments, setDraftAssignments] = useState<Record<string, DutyAssignment>>({});
  const [warnings, setWarnings] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveBanner, setSaveBanner] = useState<SaveBannerState | null>(null);

  const [pickerDateIso, setPickerDateIso] = useState<string | null>(null);
  const [pendingIntent, setPendingIntent] = useState<PendingNavigationIntent | null>(null);

  const loadRequestIdRef = useRef<number>(0);

  const monthInfo = useMemo(
    () => getMonthRange(selectedMonth.year, selectedMonth.month),
    [selectedMonth.year, selectedMonth.month]
  );

  const weeks = useMemo(
    () => buildMonthWeeks(selectedMonth.year, selectedMonth.month),
    [selectedMonth.year, selectedMonth.month]
  );

  const changedEntries = useMemo(
    () => getChangedDutyEntries(savedAssignments, draftAssignments),
    [savedAssignments, draftAssignments]
  );

  const hasUnsavedChanges = isEditing && changedEntries.length > 0;

  const loadMonthData = useCallback(async (target: MonthSelection) => {
    const requestId = ++loadRequestIdRef.current;
    setIsLoading(true);
    setLoadError(null);

    const res = await fetchMonthDutyRoster(target.year, target.month);
    if (requestId !== loadRequestIdRef.current) {
      return;
    }

    if (res.error) {
      setSavedAssignments({});
      setDraftAssignments({});
      setWarnings([]);
      setLoadError(res.error);
      setIsLoading(false);
      return;
    }

    const parsed = parseRosterRows(res.rows);
    setSavedAssignments(parsed.assignmentsByDate);
    setDraftAssignments(parsed.assignmentsByDate);
    setWarnings(parsed.warnings);
    setLoadError(null);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadMonthData(selectedMonth);
  }, [selectedMonth, loadMonthData]);

  const handleSelectOfficer = (dateIso: string, officer: DutyAssignment) => {
    if (isIsoDateSunday(dateIso)) {
      setPickerDateIso(null);
      return;
    }
    setSaveBanner(null);
    setDraftAssignments((prev) => ({
      ...prev,
      [dateIso]: officer,
    }));
    setPickerDateIso(null);
  };

  const handleEnterEditMode = () => {
    setSaveBanner(null);
    setDraftAssignments({ ...savedAssignments });
    setIsEditing(true);
  };

  const handleCancelChanges = () => {
    setDraftAssignments({ ...savedAssignments });
    setPickerDateIso(null);
    setSaveBanner(null);
  };

  const handleRequestMonthChange = (delta: number) => {
    const nextMonth = shiftMonth(selectedMonth.year, selectedMonth.month, delta);
    if (hasUnsavedChanges) {
      setPendingIntent({ type: 'month', nextMonth });
      return;
    }
    setPickerDateIso(null);
    setSaveBanner(null);
    setSelectedMonth(nextMonth);
  };

  const handleDoneEditing = () => {
    if (hasUnsavedChanges) {
      setPendingIntent({ type: 'exit_edit' });
      return;
    }
    setPickerDateIso(null);
    setSaveBanner(null);
    setIsEditing(false);
  };

  const handleDiscardAndProceed = () => {
    if (!pendingIntent) return;
    setDraftAssignments({ ...savedAssignments });
    setPickerDateIso(null);
    setSaveBanner(null);

    if (pendingIntent.type === 'month') {
      setSelectedMonth(pendingIntent.nextMonth);
    } else {
      setIsEditing(false);
    }
    setPendingIntent(null);
  };

  const handleKeepEditing = () => {
    setPendingIntent(null);
  };

  const handleSave = async () => {
    if (changedEntries.length === 0 || isSaving) return;

    setIsSaving(true);
    setSaveBanner(null);

    const res = await saveDutyRosterChanges(changedEntries, user?.email ?? null);
    setIsSaving(false);

    if (!res.success) {
      const isCheckConstraint = Boolean(
        res.error && res.error.includes('hq_duty_roster_officer_check')
      );
      setSaveBanner({
        type: 'error',
        message: isCheckConstraint
          ? 'Could not save Holiday: please run the updated hq_duty_roster CHECK constraint SQL in Supabase.'
          : 'Could not save schedule',
      });
      return;
    }

    const updatedSaved = { ...savedAssignments };
    for (const item of changedEntries) {
      updatedSaved[item.duty_date] = item.officer;
    }
    setSavedAssignments(updatedSaved);
    setDraftAssignments(updatedSaved);
    setSaveBanner({
      type: 'success',
      message: 'Schedule saved',
    });
  };

  const currentPickerValue: DutyAssignment = pickerDateIso
    ? (draftAssignments[pickerDateIso] ?? null)
    : null;

  return (
    <section aria-labelledby="section-hq-duty-schedule">
      {/* Section Heading & Month / Edit Toolbar */}
      <div className="pb-3 mb-5 border-b border-border-hairline flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div>
          <h2
            id="section-hq-duty-schedule"
            className="text-lg sm:text-xl font-bold text-brand-navy"
          >
            HQ Duty Schedule · {monthInfo.monthTitle}
          </h2>
          <p className="mt-0.5 text-sm text-ink-secondary">
            Headquarters duty roster and operational regulations for Academic Officers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleRequestMonthChange(-1)}
            disabled={isSaving}
            aria-label="Previous month"
          >
            ← Previous month
          </Button>
          <span className="px-2.5 py-1 rounded-[var(--radius-sm)] bg-surface border border-border-hairline text-xs font-semibold text-brand-navy whitespace-nowrap">
            {monthInfo.monthTitle}
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => handleRequestMonthChange(1)}
            disabled={isSaving}
            aria-label="Next month"
          >
            Next month →
          </Button>

          <span className="hidden sm:inline-block w-px h-5 bg-border-hairline mx-0.5" aria-hidden="true" />

          {!isEditing ? (
            <Button
              variant="outline"
              size="sm"
              onClick={handleEnterEditMode}
              disabled={isLoading || Boolean(loadError)}
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Edit schedule</span>
            </Button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => void handleSave()}
                loading={isSaving}
                disabled={isSaving || changedEntries.length === 0}
              >
                {isSaving ? 'Saving...' : 'Save'}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleCancelChanges}
                disabled={isSaving || changedEntries.length === 0}
              >
                Cancel
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={handleDoneEditing}
                disabled={isSaving}
              >
                Done
              </Button>
            </div>
          )}
        </div>
      </div>

      <SectionCard padding="md">
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* Calendar Panel */}
          <div className="xl:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-10 h-10 rounded-[var(--radius-md)] bg-brand-red-light text-brand-red flex items-center justify-center shrink-0"
                  aria-hidden="true"
                >
                  <Clock className="w-5 h-5" strokeWidth={2} />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-semibold text-brand-navy">
                    {monthInfo.monthTitle} Duty Roster
                  </h3>
                  <p className="text-xs text-ink-secondary">
                    HQ shift coverage by date (check-in at 8:00 AM and 2:00 PM)
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-ink-secondary">
                <span className="font-mono tabular-nums text-ink-muted">
                  {monthInfo.displayRange}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-3 h-3 rounded-sm bg-status-studying-bg border border-status-studying-border inline-block"
                    aria-hidden="true"
                  />
                  <span className="font-medium text-brand-navy">Duty shift (Duc / Ha)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-3 h-3 rounded-sm bg-rose-100 border border-rose-300 inline-block"
                    aria-hidden="true"
                  />
                  <span className="font-medium text-rose-700">Holiday</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="w-3 h-3 rounded-sm bg-slate-200 border border-slate-300 inline-block"
                    aria-hidden="true"
                  />
                  <span>Sunday (Off)</span>
                </span>
              </div>
            </div>

            {/* Edit mode guidance & unsaved counter */}
            {isEditing && !loadError && (
              <div className="rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
                <span>
                  Editing mode: Click any Monday–Saturday cell to assign <strong>Minh Duc</strong>,{' '}
                  <strong>Thu Ha</strong>, <strong>Holiday</strong>, or <strong>Unassigned</strong>.
                </span>
                {changedEntries.length > 0 && (
                  <span className="font-semibold text-status-warning bg-status-warning-bg border border-status-warning-border px-2 py-0.5 rounded-[var(--radius-sm)] whitespace-nowrap">
                    {changedEntries.length} unsaved {changedEntries.length === 1 ? 'change' : 'changes'}
                  </span>
                )}
              </div>
            )}

            {/* Loading Indicator */}
            {isLoading && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-[var(--radius-md)] border border-border-hairline bg-surface-subtle/60 px-4 py-2.5 flex items-center gap-2.5 text-xs font-medium text-ink-secondary"
              >
                <span className="w-3.5 h-3.5 rounded-full border-2 border-border-hairline border-t-brand-red animate-spin shrink-0" />
                <span>Loading schedule...</span>
              </div>
            )}

            {/* Fetch / Supabase Error */}
            {loadError && !isLoading && (
              <ErrorCard
                title={loadError}
                message="Could not retrieve HQ duty roster records from Supabase. Please verify the connection or try again."
                action={
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void loadMonthData(selectedMonth)}
                  >
                    Retry
                  </Button>
                }
              />
            )}

            {/* Save Result Banner */}
            {saveBanner && saveBanner.type === 'success' && (
              <div
                role="status"
                className="rounded-[var(--radius-md)] border border-status-completed-border bg-status-completed-bg px-4 py-2.5 text-xs text-status-completed flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{saveBanner.message}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSaveBanner(null)}
                  aria-label="Dismiss notification"
                  className="p-1 rounded-[var(--radius-sm)] text-status-completed/80 hover:text-status-completed hover:bg-emerald-100 transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {saveBanner && saveBanner.type === 'error' && (
              <ErrorCard
                title={saveBanner.message}
                message="Your unsaved edits have been preserved. Please try saving again."
                action={
                  <button
                    type="button"
                    onClick={() => setSaveBanner(null)}
                    aria-label="Dismiss error"
                    className="p-1 rounded-[var(--radius-sm)] text-status-failed/80 hover:text-status-failed hover:bg-rose-100 transition-colors"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                }
              />
            )}

            {/* Data Integrity Warnings (Sunday assignments or invalid officer values) */}
            {warnings.length > 0 && (
              <div
                role="alert"
                className="rounded-[var(--radius-md)] border border-status-warning-border bg-status-warning-bg px-4 py-3 text-xs text-status-warning flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <div className="font-bold">Roster data warning</div>
                  <ul className="list-disc pl-4 space-y-0.5 leading-relaxed">
                    {warnings.map((warn, idx) => (
                      <li key={idx}>{warn}</li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* Calendar Table */}
            <div className="overflow-x-auto rounded-[var(--radius-md)] border border-border-hairline">
              <table className="w-full min-w-[600px] table-fixed text-left border-collapse">
                <thead>
                  <tr className="border-b border-border-hairline">
                    {HQ_DUTY_DAYS.map((day) => (
                      <th
                        key={day}
                        scope="col"
                        className={
                          day === 'Sunday'
                            ? 'py-3 px-2.5 text-xs font-semibold text-ink-secondary bg-slate-200/80 border-l border-border-hairline text-center align-middle'
                            : 'py-2.5 px-2.5 text-xs font-semibold text-brand-navy bg-surface-subtle border-l first:border-l-0 border-border-hairline text-center align-middle'
                        }
                      >
                        {day === 'Saturday' ? (
                          <div className="flex flex-col items-center leading-tight">
                            <span>Saturday</span>
                            <span className="text-[10px] font-medium text-ink-muted mt-0.5 whitespace-nowrap">
                              Morning only
                            </span>
                          </div>
                        ) : (
                          day
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline">
                  {weeks.map((week, weekIndex) => (
                    <tr key={weekIndex}>
                      {week.map((cell, dayIndex) => {
                        const dateIso = cell.dateIso;
                        const isEmptyOutsideMonth = !dateIso;

                        if (isEmptyOutsideMonth) {
                          return (
                            <td
                              key={`${weekIndex}-${dayIndex}`}
                              className={`align-top h-20 p-2 border-l first:border-l-0 border-border-hairline ${
                                cell.isSunday ? 'bg-slate-200/75' : 'bg-surface-subtle/50'
                              }`}
                            />
                          );
                        }

                        if (cell.isSunday) {
                          return (
                            <td
                              key={dateIso}
                              className="align-top h-20 p-2 border-l first:border-l-0 border-border-hairline bg-slate-200/75"
                            >
                              <div className="h-full flex flex-col justify-between gap-1.5">
                                <span className="text-xs font-mono tabular-nums text-ink-secondary">
                                  {cell.dayLabel}
                                </span>
                                <div className="rounded-[var(--radius-sm)] bg-slate-300/60 border border-slate-300 px-2 py-1 text-center text-xs font-medium text-ink-secondary">
                                  Off
                                </div>
                              </div>
                            </td>
                          );
                        }

                        const activeMap = isEditing ? draftAssignments : savedAssignments;
                        const officer: DutyAssignment = activeMap[dateIso] ?? null;
                        const savedOfficer: DutyAssignment = savedAssignments[dateIso] ?? null;
                        const isCellDirty = isEditing && officer !== savedOfficer;

                        return (
                          <td
                            key={dateIso}
                            className={`align-top h-20 p-0 border-l first:border-l-0 border-border-hairline transition-colors ${
                              isCellDirty
                                ? 'bg-amber-50/75 ring-2 ring-inset ring-amber-400'
                                : 'bg-surface'
                            }`}
                          >
                            {isEditing ? (
                              <button
                                type="button"
                                onClick={() => setPickerDateIso(dateIso)}
                                aria-label={`Edit duty shift for ${formatDutyFullDate(dateIso)}, currently ${getOfficerDisplayName(officer)}`}
                                className="w-full h-20 p-2 text-left flex flex-col justify-between gap-1.5 transition-colors hover:bg-brand-red-light/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-red"
                              >
                                <div className="flex items-center justify-between gap-1 w-full">
                                  <span className="text-xs font-mono tabular-nums font-medium text-ink-muted">
                                    {cell.dayLabel}
                                  </span>
                                  {isCellDirty && (
                                    <span
                                      className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
                                      title="Unsaved change"
                                      aria-hidden="true"
                                    />
                                  )}
                                </div>

                                {officer === 'Holiday' ? (
                                  <div className="w-full rounded-[var(--radius-sm)] bg-rose-50 border border-rose-300 px-1.5 py-1 text-center text-xs sm:text-[13px] font-semibold text-rose-700 inline-flex items-center justify-center gap-1 truncate">
                                    <CuteFlowerIcon className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">Holiday</span>
                                  </div>
                                ) : officer ? (
                                  <div className="w-full rounded-[var(--radius-sm)] bg-status-studying-bg border border-status-studying-border px-1.5 py-1 text-center text-xs sm:text-[13px] font-semibold text-brand-navy truncate">
                                    {getOfficerDisplayName(officer)}
                                  </div>
                                ) : (
                                  <div className="w-full rounded-[var(--radius-sm)] border border-dashed border-border-hairline px-1.5 py-1 text-center text-[11px] font-medium text-ink-muted">
                                    Unassigned
                                  </div>
                                )}
                              </button>
                            ) : (
                              <div className="h-20 p-2 flex flex-col justify-between gap-1.5">
                                <span className="text-xs font-mono tabular-nums font-medium text-ink-muted">
                                  {cell.dayLabel}
                                </span>

                                {officer === 'Holiday' ? (
                                  <div className="rounded-[var(--radius-sm)] bg-rose-50 border border-rose-300 px-1.5 py-1 text-center text-xs sm:text-[13px] font-semibold text-rose-700 inline-flex items-center justify-center gap-1 truncate">
                                    <CuteFlowerIcon className="w-3.5 h-3.5 shrink-0" />
                                    <span className="truncate">Holiday</span>
                                  </div>
                                ) : officer ? (
                                  <div className="rounded-[var(--radius-sm)] bg-status-studying-bg border border-status-studying-border px-1.5 py-1 text-center text-xs sm:text-[13px] font-semibold text-brand-navy truncate">
                                    {getOfficerDisplayName(officer)}
                                  </div>
                                ) : null}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Right Column: Existing Duty Regulations */}
          <div className="xl:col-span-5">{regulationsSlot}</div>
        </div>
      </SectionCard>

      {/* Cell Officer Assignment Picker Modal */}
      <ModalShell
        isOpen={Boolean(pickerDateIso)}
        onClose={() => setPickerDateIso(null)}
        title="Assign Duty Shift"
        subtitle={pickerDateIso ? formatDutyFullDate(pickerDateIso) : undefined}
        icon={<UserCheck className="w-4 h-4 text-brand-red" />}
        maxWidthClass="max-w-xs"
      >
        {pickerDateIso && (
          <div className="space-y-2.5">
            {DUTY_OFFICER_OPTIONS.map((option) => {
              const isSelected = currentPickerValue === option;
              const isHoliday = option === 'Holiday';
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => handleSelectOfficer(pickerDateIso, option)}
                  className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-[var(--radius-md)] border text-sm font-semibold transition-colors ${
                    isHoliday
                      ? isSelected
                        ? 'bg-rose-50 border-rose-500 text-rose-700'
                        : 'bg-rose-50/40 border-rose-200 text-rose-700 hover:bg-rose-50'
                      : isSelected
                        ? 'bg-status-studying-bg border-brand-navy text-brand-navy'
                        : 'bg-surface border-border-hairline text-ink-primary hover:bg-surface-subtle'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    {isHoliday && <CuteFlowerIcon className="w-4 h-4 shrink-0" />}
                    <span>{getOfficerDisplayName(option)}</span>
                  </span>
                  {isSelected && (
                    <Check
                      className={`w-4 h-4 shrink-0 ${
                        isHoliday ? 'text-rose-700' : 'text-brand-navy'
                      }`}
                    />
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => handleSelectOfficer(pickerDateIso, null)}
              className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-[var(--radius-md)] border text-sm font-semibold transition-colors ${
                currentPickerValue === null
                  ? 'bg-surface-subtle border-ink-secondary text-ink-primary'
                  : 'bg-surface border-border-hairline text-ink-secondary hover:bg-surface-subtle'
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <UserX className="w-4 h-4 text-ink-muted shrink-0" aria-hidden="true" />
                <span>Unassigned</span>
              </span>
              {currentPickerValue === null && (
                <Check className="w-4 h-4 text-ink-primary shrink-0" />
              )}
            </button>
          </div>
        )}
      </ModalShell>

      {/* Unsaved Changes Confirmation Dialog */}
      <ModalShell
        isOpen={Boolean(pendingIntent)}
        onClose={handleKeepEditing}
        title="Unsaved schedule changes"
        subtitle={`${changedEntries.length} unsaved ${changedEntries.length === 1 ? 'change' : 'changes'} in ${monthInfo.monthTitle}`}
        icon={<AlertTriangle className="w-4 h-4 text-status-warning" />}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button variant="outline" size="md" onClick={handleKeepEditing}>
              Keep editing
            </Button>
            <Button variant="danger" size="md" onClick={handleDiscardAndProceed}>
              Discard changes
            </Button>
          </>
        }
      >
        <p className="text-sm text-ink-secondary leading-relaxed">
          You have unsaved duty assignment changes for <strong>{monthInfo.monthTitle}</strong>. If
          you leave now, those pending edits will be discarded.
        </p>
      </ModalShell>
    </section>
  );
};
