import React, { useEffect, useMemo, useState } from 'react';
import {
  Plus,
  Copy,
  Trash2,
  Save,
  Download,
  Loader2,
  AlertCircle,
  X,
} from 'lucide-react';
import { CourseInfo, IntakeBlock, SheetMapping } from '../../types';
import { Button, ModalShell, EmptyState } from '../ui';
import { parseSemToOrder } from '../../utils/failedCourses';
import { isOjtCourse } from '../../utils/ojtRules';
import {
  MAJOR_SHEET_GROUPS,
  exportSingleTabToExcel,
  saveSequenceSheetToSupabase,
  shiftTermCodeByStep,
} from '../../services/courseSequenceService';

type SequenceUnitCategory = 'Core' | 'Major' | 'Elective' | 'OJT' | 'Missing';

interface SequenceUnitStyle {
  shortCode: 'C' | 'M' | 'E' | 'O' | '?';
  label: string;
  chipClass: string;
  badgeClass: string;
}

const SEQUENCE_UNIT_STYLES: Record<SequenceUnitCategory, SequenceUnitStyle> = {
  Core: {
    shortCode: 'C',
    label: 'Core',
    chipClass: 'bg-status-studying-bg text-status-studying border border-status-studying-border',
    badgeClass: 'bg-sky-600 text-white',
  },
  Major: {
    shortCode: 'M',
    label: 'Major',
    chipClass: 'bg-status-completed-bg text-status-completed border border-status-completed-border',
    badgeClass: 'bg-emerald-600 text-white',
  },
  Elective: {
    shortCode: 'E',
    label: 'Elective',
    chipClass: 'bg-status-elective-bg text-status-elective border border-status-elective-border',
    badgeClass: 'bg-violet-600 text-white',
  },
  OJT: {
    shortCode: 'O',
    label: 'OJT',
    chipClass: 'bg-status-warning-bg text-status-warning border border-status-warning-border',
    badgeClass: 'bg-amber-600 text-white',
  },
  Missing: {
    shortCode: '?',
    label: 'Chưa có trong Subject List',
    chipClass: 'bg-rose-50 text-rose-800 border border-dashed border-rose-300 font-semibold',
    badgeClass: 'bg-rose-600 text-white',
  },
};

function classifySequenceUnit(
  rawCode: string,
  courseCatalog: Map<string, CourseInfo>
): { category: SequenceUnitCategory; catInfo?: CourseInfo; style: SequenceUnitStyle } {
  const upper = rawCode.trim().toUpperCase();
  if (upper === 'ELECTIVE' || upper.includes('ELECTIVE')) {
    return { category: 'Elective', style: SEQUENCE_UNIT_STYLES.Elective };
  }
  const catInfo = courseCatalog.get(upper);
  const typeLower = (catInfo?.type || '').trim().toLowerCase();

  if (isOjtCourse(upper) || upper.startsWith('OJT') || typeLower.includes('ojt')) {
    return { category: 'OJT', catInfo, style: SEQUENCE_UNIT_STYLES.OJT };
  }
  if (!catInfo) {
    return { category: 'Missing', style: SEQUENCE_UNIT_STYLES.Missing };
  }
  if (typeLower.includes('elective')) {
    return { category: 'Elective', catInfo, style: SEQUENCE_UNIT_STYLES.Elective };
  }
  if (typeLower.includes('core') || catInfo.faculty === 'Added') {
    return { category: 'Core', catInfo, style: SEQUENCE_UNIT_STYLES.Core };
  }
  return { category: 'Major', catInfo, style: SEQUENCE_UNIT_STYLES.Major };
}

interface MajorSequenceTabProps {
  sequenceSheets: Map<string, SheetMapping>;
  courseCatalog: Map<string, CourseInfo>;
  onSheetsChange: (nextSheets: Map<string, SheetMapping>) => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
}

function cloneSheet(sheet: SheetMapping): SheetMapping {
  const intakes: Record<string, IntakeBlock> = {};
  for (const [k, b] of Object.entries(sheet.intakes)) {
    intakes[k] = {
      intakeRaw: b.intakeRaw,
      intakeCode: b.intakeCode,
      totalCoursesCount: b.totalCoursesCount,
      terms: b.terms.map((t) => ({
        termIndex: t.termIndex,
        termName: t.termName,
        courses: [...t.courses],
      })),
    };
  }
  return {
    sheetCode: sheet.sheetCode,
    termHeaders: [...sheet.termHeaders],
    intakes,
  };
}

function sortTermHeaders(headers: string[]): string[] {
  return Array.from(new Set(headers.map((h) => h.trim()).filter(Boolean))).sort((a, b) => {
    const oa = parseSemToOrder(a)?.order ?? 0;
    const ob = parseSemToOrder(b)?.order ?? 0;
    if (oa !== ob) return oa - ob;
    return a.localeCompare(b);
  });
}

export const MajorSequenceTab: React.FC<MajorSequenceTabProps> = ({
  sequenceSheets,
  courseCatalog,
  onSheetsChange,
  onNotify,
}) => {
  const [selectedSheetCode, setSelectedSheetCode] = useState<string>('CS-AI');
  const [draftSheet, setDraftSheet] = useState<SheetMapping | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Switch sheet warning when dirty
  const [pendingSwitchCode, setPendingSwitchCode] = useState<string | null>(null);

  // Cell editor state
  const [editingCell, setEditingCell] = useState<{
    intakeCode: string;
    termName: string;
    courses: string[];
  } | null>(null);
  const [newUnitInput, setNewUnitInput] = useState('');

  // Add/Clone intake modal
  const [isAddIntakeOpen, setIsAddIntakeOpen] = useState(false);
  const [newIntakeCode, setNewIntakeCode] = useState('Jan-27');
  const [cloneFromIntake, setCloneFromIntake] = useState<string>('');

  // Add term column modal
  const [isAddTermOpen, setIsAddTermOpen] = useState(false);
  const [newTermName, setNewTermName] = useState('');

  // Confirm delete intake
  const [confirmDeleteIntake, setConfirmDeleteIntake] = useState<string | null>(null);

  useEffect(() => {
    const source = sequenceSheets.get(selectedSheetCode);
    if (source) {
      setDraftSheet(cloneSheet(source));
    } else {
      setDraftSheet({
        sheetCode: selectedSheetCode,
        termHeaders: [],
        intakes: {},
      });
    }
    setIsDirty(false);
  }, [selectedSheetCode, sequenceSheets]);

  const termHeaders = useMemo(() => {
    if (!draftSheet) return [];
    const set = new Set<string>(draftSheet.termHeaders);
    for (const block of Object.values(draftSheet.intakes)) {
      for (const t of block.terms) {
        if (t.termName) set.add(t.termName);
      }
    }
    return sortTermHeaders(Array.from(set));
  }, [draftSheet]);

  const sortedIntakes = useMemo(() => {
    if (!draftSheet) return [];
    return Object.values(draftSheet.intakes).sort((a, b) => {
      const oa = parseSemToOrder(a.intakeCode)?.order ?? 0;
      const ob = parseSemToOrder(b.intakeCode)?.order ?? 0;
      return oa - ob;
    });
  }, [draftSheet]);

  const allCatalogCodes = useMemo(
    () => Array.from(courseCatalog.keys()).sort(),
    [courseCatalog]
  );

  const selectedSheetMeta = useMemo(() => {
    for (const group of MAJOR_SHEET_GROUPS) {
      const found = group.sheets.find((s) => s.code === selectedSheetCode);
      if (found) return { groupLabel: group.label, ...found };
    }
    return { groupLabel: 'Major', code: selectedSheetCode, name: selectedSheetCode };
  }, [selectedSheetCode]);

  const handleSelectSheet = (code: string) => {
    if (code === selectedSheetCode) return;
    if (isDirty) {
      setPendingSwitchCode(code);
      return;
    }
    setSelectedSheetCode(code);
  };

  const openCellEditor = (intakeCode: string, termName: string) => {
    if (!draftSheet) return;
    const block = draftSheet.intakes[intakeCode];
    const existingTerm = block?.terms.find((t) => t.termName === termName);
    setEditingCell({
      intakeCode,
      termName,
      courses: existingTerm ? [...existingTerm.courses] : [],
    });
    setNewUnitInput('');
  };

  const addUnitToCell = (rawCode?: string) => {
    if (!editingCell) return;
    const raw = (rawCode ?? newUnitInput).trim();
    if (!raw) return;
    const normalized = raw.toLowerCase() === 'elective' ? 'Elective' : raw.toUpperCase();
    setEditingCell((prev) =>
      prev ? { ...prev, courses: [...prev.courses, normalized] } : null
    );
    setNewUnitInput('');
  };

  const removeUnitFromCell = (index: number) => {
    setEditingCell((prev) =>
      prev ? { ...prev, courses: prev.courses.filter((_, i) => i !== index) } : null
    );
  };

  const commitCellEdit = () => {
    if (!editingCell || !draftSheet) return;
    const next = cloneSheet(draftSheet);
    const block = next.intakes[editingCell.intakeCode];
    if (!block) return;

    const cleanedCourses = editingCell.courses.map((c) => c.trim()).filter(Boolean);
    const otherTerms = block.terms.filter((t) => t.termName !== editingCell.termName);
    if (cleanedCourses.length > 0) {
      otherTerms.push({
        termIndex: 0,
        termName: editingCell.termName,
        courses: cleanedCourses,
      });
    }

    otherTerms.sort((a, b) => {
      const oa = parseSemToOrder(a.termName)?.order ?? 0;
      const ob = parseSemToOrder(b.termName)?.order ?? 0;
      return oa - ob;
    });
    block.terms = otherTerms.map((t, idx) => ({ ...t, termIndex: idx + 1 }));
    block.totalCoursesCount = block.terms.reduce((acc, t) => acc + t.courses.length, 0);

    setDraftSheet(next);
    setIsDirty(true);
    setEditingCell(null);
  };

  const handleOpenAddIntake = (sourceIntakeCode = '') => {
    setCloneFromIntake(sourceIntakeCode);
    if (sourceIntakeCode) {
      setNewIntakeCode(shiftTermCodeByStep(sourceIntakeCode, 1));
    } else if (sortedIntakes.length > 0) {
      const latest = sortedIntakes[sortedIntakes.length - 1].intakeCode;
      setNewIntakeCode(shiftTermCodeByStep(latest, 1));
    } else {
      setNewIntakeCode('Jan-27');
    }
    setIsAddIntakeOpen(true);
  };

  const handleCreateIntake = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftSheet) return;
    const cleanCode = newIntakeCode.trim();
    if (!cleanCode) return;
    if (draftSheet.intakes[cleanCode]) {
      onNotify(`Intake ${cleanCode} đã tồn tại trong ${selectedSheetCode}.`, 'error');
      return;
    }

    const next = cloneSheet(draftSheet);
    if (cloneFromIntake && next.intakes[cloneFromIntake]) {
      const srcBlock = next.intakes[cloneFromIntake];
      const srcOrder = parseSemToOrder(cloneFromIntake)?.order ?? 0;
      const dstOrder = parseSemToOrder(cleanCode)?.order ?? 0;
      const monthDiff = srcOrder && dstOrder ? dstOrder - srcOrder : 4;
      const stepShift = Math.round(monthDiff / 4);

      const shiftedTerms = srcBlock.terms.map((t, idx) => {
        const nextTermName = shiftTermCodeByStep(t.termName, stepShift);
        if (!next.termHeaders.includes(nextTermName)) {
          next.termHeaders.push(nextTermName);
        }
        return {
          termIndex: idx + 1,
          termName: nextTermName,
          courses: [...t.courses],
        };
      });

      next.intakes[cleanCode] = {
        intakeRaw: `Intake ${cleanCode}`,
        intakeCode: cleanCode,
        terms: shiftedTerms,
        totalCoursesCount: shiftedTerms.reduce((acc, t) => acc + t.courses.length, 0),
      };
      next.termHeaders = sortTermHeaders(next.termHeaders);
    } else {
      next.intakes[cleanCode] = {
        intakeRaw: `Intake ${cleanCode}`,
        intakeCode: cleanCode,
        terms: [],
        totalCoursesCount: 0,
      };
      if (next.termHeaders.length === 0) {
        const initialHeaders: string[] = [];
        for (let i = 0; i < 9; i++) {
          initialHeaders.push(shiftTermCodeByStep(cleanCode, i));
        }
        next.termHeaders = initialHeaders;
      }
    }

    setDraftSheet(next);
    setIsDirty(true);
    setIsAddIntakeOpen(false);
    onNotify(
      cloneFromIntake
        ? `Đã nhân bản ${cloneFromIntake} → ${cleanCode}. Nhấn "Lưu Supabase" để ghi lại.`
        : `Đã thêm Intake ${cleanCode}. Nhấn "Lưu Supabase" để ghi lại.`,
      'info'
    );
  };

  const handleAddTermColumn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftSheet) return;
    const clean = newTermName.trim();
    if (!clean) return;
    if (termHeaders.includes(clean)) {
      onNotify(`Cột kỳ ${clean} đã tồn tại.`, 'error');
      return;
    }
    const next = cloneSheet(draftSheet);
    next.termHeaders = sortTermHeaders([...next.termHeaders, clean]);
    setDraftSheet(next);
    setIsDirty(true);
    setNewTermName('');
    setIsAddTermOpen(false);
  };

  const handleDeleteIntake = () => {
    if (!draftSheet || !confirmDeleteIntake) return;
    const next = cloneSheet(draftSheet);
    delete next.intakes[confirmDeleteIntake];
    setDraftSheet(next);
    setIsDirty(true);
    setConfirmDeleteIntake(null);
    onNotify(`Đã gỡ Intake ${confirmDeleteIntake} khỏi bản nháp. Nhấn "Lưu Supabase" để cập nhật.`, 'info');
  };

  const handleSaveSheet = async () => {
    if (!draftSheet) return;
    setIsSaving(true);
    const res = await saveSequenceSheetToSupabase(draftSheet);
    setIsSaving(false);

    if (!res.success) {
      onNotify(`Lỗi lưu lộ trình ${draftSheet.sheetCode}: ${res.error}`, 'error');
      return;
    }

    const nextMap = new Map(sequenceSheets);
    nextMap.set(draftSheet.sheetCode, cloneSheet(draftSheet));
    onSheetsChange(nextMap);
    setIsDirty(false);
    onNotify(
      `Đã lưu ${draftSheet.sheetCode} (${res.rowCount} dòng term) lên Supabase.`,
      'success'
    );
  };

  const handleResetDraft = () => {
    const source = sequenceSheets.get(selectedSheetCode);
    setDraftSheet(
      source
        ? cloneSheet(source)
        : { sheetCode: selectedSheetCode, termHeaders: [], intakes: {} }
    );
    setIsDirty(false);
  };

  return (
    <div className="space-y-4">
      {/* Grouped selector for 3 Majors / 7 Specializations */}
      <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5">
          {MAJOR_SHEET_GROUPS.map((group) => (
            <div key={group.key} className="flex items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted whitespace-nowrap">
                {group.shortLabel}
              </span>
              <div className="inline-flex items-center gap-1 p-0.5 bg-surface-subtle rounded-[var(--radius-md)]">
                {group.sheets.map((s) => {
                  const active = selectedSheetCode === s.code;
                  const count = Object.keys(sequenceSheets.get(s.code)?.intakes || {}).length;
                  return (
                    <button
                      key={s.code}
                      type="button"
                      onClick={() => handleSelectSheet(s.code)}
                      title={`${group.label} — ${s.name} (${count} intakes)`}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-[var(--radius-sm)] transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-emerald-700 text-white shadow-2xs'
                          : 'text-ink-secondary hover:text-ink-primary hover:bg-surface'
                      }`}
                    >
                      {s.code}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => handleOpenAddIntake('')}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm Intake</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              const latestHeader = termHeaders[termHeaders.length - 1];
              setNewTermName(latestHeader ? shiftTermCodeByStep(latestHeader, 1) : 'Jan-28');
              setIsAddTermOpen(true);
            }}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm cột kỳ</span>
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => draftSheet && exportSingleTabToExcel('major', { sheet: draftSheet })}
            disabled={!draftSheet || sortedIntakes.length === 0}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất sheet</span>
          </Button>
        </div>
      </div>

      {/* Sheet info & Save bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-1">
        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-secondary">
          <span className="font-semibold text-ink-primary">{selectedSheetMeta.code}</span>
          <span aria-hidden="true">·</span>
          <span>{selectedSheetMeta.groupLabel} — {selectedSheetMeta.name}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums text-ink-muted">
            {sortedIntakes.length} intakes · {termHeaders.length} kỳ
          </span>
          {isDirty && (
            <>
              <span aria-hidden="true">·</span>
              <span className="text-amber-700 font-semibold">Có thay đổi chưa lưu</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isDirty && (
            <Button variant="ghost" size="sm" onClick={handleResetDraft} disabled={isSaving}>
              Hoàn tác
            </Button>
          )}
          <Button
            variant="primary"
            size="sm"
            onClick={handleSaveSheet}
            disabled={!isDirty || isSaving}
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Lưu {selectedSheetCode} lên Supabase</span>
          </Button>
        </div>
      </div>

      {/* Matrix table */}
      {!draftSheet || sortedIntakes.length === 0 ? (
        <EmptyState
          title={`Chưa có lộ trình cho ${selectedSheetCode}`}
          description="Thêm Intake đầu tiên hoặc nhấn Import Excel / Nạp mẫu từ file gốc ở phía trên để đồng bộ toàn bộ 7 chuyên ngành."
          action={
            <Button variant="primary" size="sm" onClick={() => handleOpenAddIntake('')}>
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm Intake đầu tiên</span>
            </Button>
          }
        />
      ) : (
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] overflow-hidden">
          <div className="overflow-x-auto max-h-[640px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 z-20 bg-surface-subtle border-b border-border-hairline">
                <tr>
                  <th className="sticky left-0 z-30 bg-surface-subtle py-2.5 px-3 font-semibold text-ink-primary border-r border-border-hairline min-w-[165px] whitespace-nowrap">
                    Intake / Cohort
                  </th>
                  {termHeaders.map((th) => (
                    <th
                      key={th}
                      className="py-2.5 px-2.5 font-mono font-semibold text-ink-secondary border-r border-border-hairline/70 min-w-[128px] text-center whitespace-nowrap"
                    >
                      {th}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline">
                {sortedIntakes.map((block) => {
                  const termMap = new Map(block.terms.map((t) => [t.termName, t]));
                  const totalUnits = block.terms.reduce((sum, t) => sum + t.courses.length, 0);

                  return (
                    <tr key={block.intakeCode} className="align-top group">
                      <td className="sticky left-0 z-10 bg-surface group-hover:bg-surface-subtle/60 py-2.5 px-3 border-r border-border-hairline">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-mono font-bold text-ink-primary">
                              {block.intakeCode}
                            </div>
                            <div className="text-[11px] text-ink-muted font-mono tabular-nums mt-0.5">
                              {block.terms.length} kỳ · {totalUnits} môn
                            </div>
                          </div>
                          <div className="flex items-center gap-0.5 opacity-70 group-hover:opacity-100 transition-opacity">
                            <button
                              type="button"
                              onClick={() => handleOpenAddIntake(block.intakeCode)}
                              title={`Nhân bản từ ${block.intakeCode} (+1 kỳ)`}
                              className="p-1 rounded-[var(--radius-sm)] text-ink-muted hover:text-emerald-700 hover:bg-emerald-50"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteIntake(block.intakeCode)}
                              title={`Xóa Intake ${block.intakeCode}`}
                              className="p-1 rounded-[var(--radius-sm)] text-ink-muted hover:text-brand-red hover:bg-rose-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </td>

                      {termHeaders.map((th) => {
                        const termSeq = termMap.get(th);
                        const courses = termSeq?.courses || [];
                        return (
                          <td
                            key={th}
                            onClick={() => openCellEditor(block.intakeCode, th)}
                            title="Bấm để thêm/sửa môn học trong kỳ này"
                            className="p-1.5 border-r border-border-hairline/70 cursor-pointer hover:bg-emerald-50/40 transition-colors min-w-[128px]"
                          >
                            {courses.length === 0 ? (
                              <div className="h-full min-h-[44px] flex items-center justify-center text-ink-muted/30 text-[11px]">
                                +
                              </div>
                            ) : (
                              <div className="space-y-1">
                                {termSeq && (
                                  <div className="text-[10px] font-mono text-ink-muted px-1">
                                    T{termSeq.termIndex}
                                  </div>
                                )}
                                {courses.map((code, idx) => {
                                  const { category, catInfo, style } = classifySequenceUnit(
                                    code,
                                    courseCatalog
                                  );
                                  const tooltip =
                                    category === 'Elective' && code.trim().toUpperCase().includes('ELECTIVE')
                                      ? 'Môn tự chọn (Elective)'
                                      : catInfo
                                      ? `[${style.label}] ${catInfo.name} (${catInfo.cps} CPS${catInfo.type ? ` · ${catInfo.type}` : ''})`
                                      : category === 'OJT'
                                      ? `[OJT] ${code}`
                                      : `${code} — Chưa có trong Subject List`;
                                  return (
                                    <div
                                      key={`${code}-${idx}`}
                                      title={tooltip}
                                      className={`flex items-center justify-between gap-1.5 px-1.5 py-0.5 rounded-[var(--radius-sm)] font-mono text-[11px] leading-tight ${style.chipClass}`}
                                    >
                                      <span className="truncate">{code}</span>
                                      <span
                                        className={`inline-flex items-center justify-center w-4 h-4 rounded-[3px] text-[10px] font-bold leading-none shrink-0 ${style.badgeClass}`}
                                        aria-label={style.label}
                                      >
                                        {style.shortCode}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[11px] text-ink-secondary px-1">
        <span className="text-ink-muted">Bấm vào bất kỳ ô nào để thêm hoặc xóa môn học trong kỳ.</span>
        <span aria-hidden="true" className="text-ink-muted">·</span>
        {(['Core', 'Major', 'Elective', 'OJT', 'Missing'] as SequenceUnitCategory[]).map((cat) => {
          const s = SEQUENCE_UNIT_STYLES[cat];
          return (
            <span key={cat} className="inline-flex items-center gap-1.5">
              <span
                className={`inline-flex items-center justify-center w-4 h-4 rounded-[3px] text-[10px] font-bold leading-none ${s.badgeClass}`}
              >
                {s.shortCode}
              </span>
              <span className="text-ink-secondary">{s.label}</span>
            </span>
          );
        })}
      </div>

      {/* Edit Cell Modal */}
      <ModalShell
        isOpen={Boolean(editingCell)}
        onClose={() => setEditingCell(null)}
        title={
          editingCell
            ? `${selectedSheetCode} · Intake ${editingCell.intakeCode} · Kỳ ${editingCell.termName}`
            : ''
        }
        subtitle="Thêm mã môn (chọn từ Subject List hoặc nhập 'Elective'). Bấm Lưu lên Supabase để ghi lại."
        maxWidthClass="max-w-xl"
      >
        {editingCell && (
          <div className="space-y-4">
            <div className="flex items-center gap-2">
              <input
                type="text"
                list="course-seq-catalog-codes"
                value={newUnitInput}
                onChange={(e) => setNewUnitInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addUnitToCell();
                  }
                }}
                placeholder="Nhập mã môn (vd: COS10009 hoặc Elective)"
                className="flex-1 h-9 px-3 text-sm font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              />
              <datalist id="course-seq-catalog-codes">
                <option value="Elective">Slot môn tự chọn</option>
                {allCatalogCodes.map((code) => (
                  <option key={code} value={code}>
                    {courseCatalog.get(code)?.name || ''}
                  </option>
                ))}
              </datalist>
              <Button variant="secondary" size="sm" onClick={() => addUnitToCell()}>
                <Plus className="w-3.5 h-3.5" />
                <span>Thêm</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => addUnitToCell('Elective')}
              >
                + Elective
              </Button>
            </div>

            <div className="border border-border-hairline rounded-[var(--radius-md)] divide-y divide-border-hairline/70 max-h-[260px] overflow-y-auto">
              {editingCell.courses.length === 0 ? (
                <div className="py-6 text-center text-xs text-ink-muted">
                  Chưa có môn học nào trong ô này.
                </div>
              ) : (
                editingCell.courses.map((code, idx) => {
                  const { category, catInfo: info, style } = classifySequenceUnit(code, courseCatalog);
                  return (
                    <div
                      key={`${code}-${idx}`}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`inline-flex items-center justify-center w-4 h-4 rounded-[3px] text-[10px] font-bold leading-none shrink-0 ${style.badgeClass}`}
                          title={style.label}
                        >
                          {style.shortCode}
                        </span>
                        <span className="font-mono font-semibold text-ink-primary shrink-0">{code}</span>
                        <span className="text-ink-muted truncate">
                          {category === 'Elective' && code.trim().toUpperCase().includes('ELECTIVE')
                            ? 'Slot tự chọn'
                            : info
                            ? info.name
                            : category === 'OJT'
                            ? 'Thực tập doanh nghiệp (OJT)'
                            : 'Chưa có trong Subject List'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeUnitFromCell(idx)}
                        className="p-1 rounded-[var(--radius-sm)] text-ink-muted hover:text-brand-red hover:bg-rose-50 shrink-0"
                        title="Xóa khỏi kỳ"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-hairline">
              <Button variant="secondary" size="sm" onClick={() => setEditingCell(null)}>
                Hủy
              </Button>
              <Button variant="primary" size="sm" onClick={commitCellEdit}>
                Áp dụng vào bản nháp
              </Button>
            </div>
          </div>
        )}
      </ModalShell>

      {/* Add / Clone Intake Modal */}
      <ModalShell
        isOpen={isAddIntakeOpen}
        onClose={() => setIsAddIntakeOpen(false)}
        title={cloneFromIntake ? `Nhân bản từ Intake ${cloneFromIntake}` : `Thêm Intake mới (${selectedSheetCode})`}
        subtitle={
          cloneFromIntake
            ? 'Copy toàn bộ môn học và tự động dịch chuyển cột kỳ học.'
            : 'Tạo một dòng Intake mới trên bảng lộ trình.'
        }
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleCreateIntake} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Mã Intake mới (chuẩn mmm-yy)
            </label>
            <input
              type="text"
              value={newIntakeCode}
              onChange={(e) => setNewIntakeCode(e.target.value)}
              placeholder="Jan-27, May-27, Sep-27..."
              className="w-full h-9 px-3 text-sm font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-hairline">
            <Button type="button" variant="secondary" size="sm" onClick={() => setIsAddIntakeOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" size="sm">
              {cloneFromIntake ? 'Nhân bản Intake' : 'Tạo Intake'}
            </Button>
          </div>
        </form>
      </ModalShell>

      {/* Add Term Column Modal */}
      <ModalShell
        isOpen={isAddTermOpen}
        onClose={() => setIsAddTermOpen(false)}
        title="Thêm cột kỳ học"
        subtitle="Thêm một cột kỳ (ví dụ Jan-28, May-28, Sep-28) vào ma trận."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleAddTermColumn} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Mã kỳ học
            </label>
            <input
              type="text"
              value={newTermName}
              onChange={(e) => setNewTermName(e.target.value)}
              placeholder="Jan-28"
              className="w-full h-9 px-3 text-sm font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
            />
          </div>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-hairline">
            <Button type="button" variant="secondary" size="sm" onClick={() => setIsAddTermOpen(false)}>
              Hủy
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Thêm cột
            </Button>
          </div>
        </form>
      </ModalShell>

      {/* Confirm Delete Intake */}
      <ModalShell
        isOpen={Boolean(confirmDeleteIntake)}
        onClose={() => setConfirmDeleteIntake(null)}
        title={`Gỡ Intake ${confirmDeleteIntake} khỏi ${selectedSheetCode}?`}
        subtitle="Thao tác chỉ có hiệu lực trên Supabase sau khi nhấn Lưu."
        maxWidthClass="max-w-md"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="secondary" size="sm" onClick={() => setConfirmDeleteIntake(null)}>
            Hủy
          </Button>
          <Button variant="danger" size="sm" onClick={handleDeleteIntake}>
            Gỡ khỏi bản nháp
          </Button>
        </div>
      </ModalShell>

      {/* Unsaved switch sheet confirmation */}
      <ModalShell
        isOpen={Boolean(pendingSwitchCode)}
        onClose={() => setPendingSwitchCode(null)}
        title="Bỏ thay đổi chưa lưu?"
        subtitle={`Chỉnh sửa ở ${selectedSheetCode} chưa được lưu lên Supabase.`}
        maxWidthClass="max-w-md"
      >
        <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-[var(--radius-md)] p-3 mb-3">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>Khuyên dùng: nhấn Hủy rồi lưu {selectedSheetCode} lên Supabase trước khi đổi chuyên ngành.</span>
        </div>
        <div className="flex items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setPendingSwitchCode(null)}>
            Ở lại
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={() => {
              const target = pendingSwitchCode;
              setPendingSwitchCode(null);
              if (target) setSelectedSheetCode(target);
            }}
          >
            Chuyển không lưu
          </Button>
        </div>
      </ModalShell>
    </div>
  );
};
