import React, { useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Pencil,
  Trash2,
  Download,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { CourseInfo } from '../../types';
import { Button, ModalShell, EmptyState } from '../ui';
import { parseCourseLevel } from '../../utils/courseLevel';
import { isGCOrVOVCourse } from '../../utils/studentProfile';
import {
  deleteSubjectItem,
  exportSingleTabToExcel,
  upsertSubjectItem,
} from '../../services/courseSequenceService';

interface SubjectListTabProps {
  courseCatalog: Map<string, CourseInfo>;
  onCatalogChange: (nextCatalog: Map<string, CourseInfo>) => void;
  onNotify: (message: string, type: 'success' | 'error' | 'info') => void;
  hasLevelColumn: boolean;
}

const EMPTY_FORM: CourseInfo = {
  faculty: 'CS',
  code: '',
  type: 'Core',
  name: '',
  cps: 12.5,
  requisites: 'None',
  level: 1,
  note: '',
};

export const SubjectListTab: React.FC<SubjectListTabProps> = ({
  courseCatalog,
  onCatalogChange,
  onNotify,
  hasLevelColumn,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [facultyFilter, setFacultyFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [form, setForm] = useState<CourseInfo>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const allCourses = useMemo(
    () =>
      Array.from(courseCatalog.values()).sort((a, b) => {
        const fac = (a.faculty || '').localeCompare(b.faculty || '');
        if (fac !== 0) return fac;
        return a.code.localeCompare(b.code);
      }),
    [courseCatalog]
  );

  const facultyOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of allCourses) {
      if (c.faculty) set.add(c.faculty);
    }
    return Array.from(set).sort();
  }, [allCourses]);

  const typeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const c of allCourses) {
      if (c.type) set.add(c.type);
    }
    return Array.from(set).sort();
  }, [allCourses]);

  const filteredCourses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allCourses.filter((c) => {
      if (facultyFilter !== 'ALL' && c.faculty !== facultyFilter) return false;
      if (typeFilter !== 'ALL' && c.type !== typeFilter) return false;
      if (levelFilter !== 'ALL') {
        const lvl = String(parseCourseLevel(c.level, c.code) ?? '');
        if (lvl !== levelFilter) return false;
      }
      if (!q) return true;
      return (
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        (c.requisites || '').toLowerCase().includes(q) ||
        (c.faculty || '').toLowerCase().includes(q) ||
        (c.type || '').toLowerCase().includes(q)
      );
    });
  }, [allCourses, facultyFilter, typeFilter, levelFilter, searchQuery]);

  const openAddModal = () => {
    setEditingCode(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (course: CourseInfo) => {
    setEditingCode(course.code);
    setForm({
      ...course,
      level: parseCourseLevel(course.level, course.code) ?? 1,
      requisites: course.requisites || 'None',
      note: course.note || '',
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = form.code.trim().toUpperCase();
    const cleanName = form.name.trim();

    if (!cleanCode) {
      setFormError('Vui lòng nhập mã môn (ví dụ: COS10009).');
      return;
    }
    if (!cleanName) {
      setFormError('Vui lòng nhập tên môn học.');
      return;
    }
    if (!editingCode && courseCatalog.has(cleanCode)) {
      setFormError(`Mã môn ${cleanCode} đã tồn tại trong Subject List.`);
      return;
    }

    const isGcOrVov = isGCOrVOVCourse(cleanCode, form.type, cleanName);
    const cleaned: CourseInfo = {
      faculty: form.faculty.trim() || 'GEN',
      code: cleanCode,
      type: form.type.trim() || 'Core',
      name: cleanName,
      cps: isGcOrVov ? 0 : Number(form.cps) || 12.5,
      requisites: form.requisites.trim() || 'None',
      level: parseCourseLevel(form.level, cleanCode) ?? undefined,
      sourceType: form.sourceType || 'sequence',
      note: form.note?.trim() || undefined,
    };

    setIsSaving(true);
    setFormError(null);
    const res = await upsertSubjectItem(cleaned);
    setIsSaving(false);

    if (!res.success) {
      setFormError(res.error || 'Không thể lưu vào Supabase.');
      return;
    }

    const next = new Map(courseCatalog);
    next.set(cleanCode, cleaned);
    onCatalogChange(next);
    setIsModalOpen(false);
    onNotify(
      editingCode
        ? `Đã cập nhật môn ${cleanCode} trên Supabase.`
        : `Đã thêm môn ${cleanCode} vào Supabase.`,
      'success'
    );
  };

  const handleDelete = async () => {
    if (!confirmDeleteCode) return;
    setIsDeleting(true);
    const res = await deleteSubjectItem(confirmDeleteCode);
    setIsDeleting(false);

    if (!res.success) {
      onNotify(`Lỗi xóa môn ${confirmDeleteCode}: ${res.error}`, 'error');
      setConfirmDeleteCode(null);
      return;
    }

    const next = new Map(courseCatalog);
    next.delete(confirmDeleteCode);
    onCatalogChange(next);
    onNotify(`Đã xóa môn ${confirmDeleteCode} khỏi Supabase.`, 'success');
    setConfirmDeleteCode(null);
  };

  return (
    <div className="space-y-4">
      {!hasLevelColumn && (
        <div className="flex items-start gap-2.5 px-4 py-3 rounded-[var(--radius-lg)] bg-amber-50/80 border border-amber-200 text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <span>
            Bảng <code className="font-mono font-semibold">public.subject_list</code> trên Supabase chưa có cột{' '}
            <code className="font-mono font-semibold">level</code> / <code className="font-mono font-semibold">note</code>.
            Chạy file <code className="font-mono">supabase/course_sequence.sql</code> để lưu đầy đủ các trường mở rộng.
          </span>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative flex-1 min-w-[220px] max-w-[360px]">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm mã môn, tên môn, điều kiện tiên quyết..."
              className="w-full h-9 pl-9 pr-3 text-xs sm:text-[13px] bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-emerald-600/25 focus:border-emerald-600"
            />
          </div>

          <select
            value={facultyFilter}
            onChange={(e) => setFacultyFilter(e.target.value)}
            aria-label="Filter by faculty"
            className="h-9 px-2.5 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
          >
            <option value="ALL">Tất cả ngành ({facultyOptions.length})</option>
            {facultyOptions.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            aria-label="Filter by type"
            className="h-9 px-2.5 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
          >
            <option value="ALL">Tất cả loại môn</option>
            {typeOptions.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
            aria-label="Filter by level"
            className="h-9 px-2.5 text-xs bg-surface border border-border-hairline rounded-[var(--radius-md)] text-ink-primary focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
          >
            <option value="ALL">Mọi level</option>
            <option value="1">Level 1</option>
            <option value="2">Level 2</option>
            <option value="3">Level 3</option>
            <option value="4">Level 4</option>
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-ink-muted font-mono tabular-nums mr-1 whitespace-nowrap">
            {filteredCourses.length} / {allCourses.length} môn
          </span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => exportSingleTabToExcel('subjects', { courseCatalog })}
            disabled={allCourses.length === 0}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Xuất Excel</span>
          </Button>
          <Button variant="primary" size="sm" onClick={openAddModal}>
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm môn</span>
          </Button>
        </div>
      </div>

      {/* Data table */}
      {allCourses.length === 0 ? (
        <EmptyState
          title="Chưa có dữ liệu Subject List"
          description="Nhấn Import Excel hoặc Nạp mẫu từ file gốc ở phía trên để đồng bộ danh mục môn học vào Supabase, hoặc thêm môn đầu tiên."
          action={
            <Button variant="primary" size="sm" onClick={openAddModal}>
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm môn đầu tiên</span>
            </Button>
          }
        />
      ) : (
        <div className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] overflow-hidden">
          <div className="overflow-x-auto max-h-[620px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-[13px]">
              <thead className="sticky top-0 z-10 bg-surface-subtle border-b border-border-hairline text-ink-secondary">
                <tr>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap w-[110px]">Mã môn</th>
                  <th className="py-2.5 px-3 font-semibold min-w-[220px]">Tên môn học</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap w-[100px]">Ngành</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap w-[110px]">Loại</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-right w-[68px]">CPS</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-center w-[68px]">Level</th>
                  <th className="py-2.5 px-3 font-semibold min-w-[240px]">Điều kiện tiên quyết</th>
                  <th className="py-2.5 px-3 font-semibold whitespace-nowrap text-right w-[88px]">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-hairline/70">
                {filteredCourses.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-ink-muted">
                      Không tìm thấy môn học khớp bộ lọc hiện tại.
                    </td>
                  </tr>
                ) : (
                  filteredCourses.map((c) => {
                    const lvl = parseCourseLevel(c.level, c.code);
                    const hasReq =
                      c.requisites &&
                      c.requisites.trim() &&
                      c.requisites.trim().toLowerCase() !== 'none';
                    return (
                      <tr
                        key={c.code}
                        className="hover:bg-surface-subtle/60 transition-colors"
                      >
                        <td className="py-2.5 px-3 font-mono font-semibold text-ink-primary whitespace-nowrap">
                          {c.code}
                        </td>
                        <td className="py-2.5 px-3 text-ink-primary">
                          <div className="font-medium leading-snug">{c.name}</div>
                          {c.note && (
                            <div className="text-[11px] text-ink-muted mt-0.5 truncate max-w-[340px]">
                              {c.note}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-ink-secondary whitespace-nowrap">
                          {c.faculty || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-ink-secondary whitespace-nowrap">
                          {c.type || '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-right text-ink-primary whitespace-nowrap">
                          {c.cps}
                        </td>
                        <td className="py-2.5 px-3 font-mono tabular-nums text-center text-ink-secondary whitespace-nowrap">
                          {lvl ? `L${lvl}` : '—'}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[12px] leading-snug">
                          {hasReq ? (
                            <span className="text-ink-primary">{c.requisites}</span>
                          ) : (
                            <span className="text-ink-muted">None</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(c)}
                              title={`Chỉnh sửa ${c.code}`}
                              className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-emerald-700 hover:bg-emerald-50 transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCode(c.code)}
                              title={`Xóa ${c.code}`}
                              className="p-1.5 rounded-[var(--radius-sm)] text-ink-muted hover:text-brand-red hover:bg-rose-50 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add / Edit Subject Modal */}
      <ModalShell
        isOpen={isModalOpen}
        onClose={() => !isSaving && setIsModalOpen(false)}
        title={editingCode ? `Chỉnh sửa môn ${editingCode}` : 'Thêm môn học mới'}
        subtitle="Lưu trực tiếp vào bảng public.subject_list trên Supabase và cập nhật ngay cho các tab khác."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {formError && (
            <div className="px-3 py-2 rounded-[var(--radius-md)] bg-rose-50 border border-rose-200 text-xs text-brand-red">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Mã môn <span className="text-brand-red">*</span>
              </label>
              <input
                type="text"
                value={form.code}
                disabled={Boolean(editingCode)}
                onChange={(e) => setForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                placeholder="COS10009"
                className="w-full h-9 px-3 text-sm font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] disabled:bg-surface-subtle disabled:text-ink-muted focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Ngành / Faculty
              </label>
              <input
                type="text"
                value={form.faculty}
                onChange={(e) => setForm((p) => ({ ...p, faculty: e.target.value }))}
                placeholder="CS / BUS / MCMN / VOV"
                className="w-full h-9 px-3 text-sm bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Loại môn (Type)
              </label>
              <input
                type="text"
                value={form.type}
                onChange={(e) => setForm((p) => ({ ...p, type: e.target.value }))}
                placeholder="Core / AI / SD / MKT / Elective"
                className="w-full h-9 px-3 text-sm bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Tên môn học <span className="text-brand-red">*</span>
            </label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
              placeholder="Introduction to Programming"
              className="w-full h-9 px-3 text-sm bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Số tín chỉ (CPS)
              </label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={form.cps}
                onChange={(e) => setForm((p) => ({ ...p, cps: parseFloat(e.target.value) || 0 }))}
                className="w-full h-9 px-3 text-sm font-mono tabular-nums bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-ink-secondary mb-1">
                Level (1–4)
              </label>
              <select
                value={form.level ?? ''}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    level: e.target.value ? Number(e.target.value) : undefined,
                  }))
                }
                className="w-full h-9 px-3 text-sm bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
              >
                <option value="">Tự suy luận từ mã môn</option>
                <option value="1">Level 1</option>
                <option value="2">Level 2</option>
                <option value="3">Level 3</option>
                <option value="4">Level 4</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Điều kiện tiên quyết (Requisites)
            </label>
            <textarea
              rows={2}
              value={form.requisites}
              onChange={(e) => setForm((p) => ({ ...p, requisites: e.target.value }))}
              placeholder="None hoặc (P) COS10009 AND 50 cps Level-1"
              className="w-full p-2.5 text-sm font-mono bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
            />
            <p className="text-[11px] text-ink-muted mt-1">
              Hỗ trợ các tag chuẩn: <code className="font-mono">(P)</code>,{' '}
              <code className="font-mono">(Concurrent-Req)</code>,{' '}
              <code className="font-mono">(E)</code>,{' '}
              <code className="font-mono">(A)</code>,{' '}
              <code className="font-mono">(AK)</code>. Để <code className="font-mono">None</code> nếu không yêu cầu.
            </p>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-secondary mb-1">
              Ghi chú (tùy chọn)
            </label>
            <input
              type="text"
              value={form.note || ''}
              onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
              placeholder="Ghi chú nội bộ về môn học"
              className="w-full h-9 px-3 text-sm bg-surface border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-emerald-600/25"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border-hairline">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setIsModalOpen(false)}
              disabled={isSaving}
            >
              Hủy
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={isSaving}>
              {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{editingCode ? 'Lưu thay đổi' : 'Thêm môn học'}</span>
            </Button>
          </div>
        </form>
      </ModalShell>

      {/* Confirm Delete Modal */}
      <ModalShell
        isOpen={Boolean(confirmDeleteCode)}
        onClose={() => !isDeleting && setConfirmDeleteCode(null)}
        title={`Xóa môn ${confirmDeleteCode}?`}
        subtitle="Hành động này sẽ xóa môn khỏi bảng public.subject_list trên Supabase."
        maxWidthClass="max-w-md"
      >
        <div className="flex items-center justify-end gap-2 pt-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setConfirmDeleteCode(null)}
            disabled={isDeleting}
          >
            Hủy
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={handleDelete}
            disabled={isDeleting}
          >
            {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Xác nhận xóa</span>
          </Button>
        </div>
      </ModalShell>
    </div>
  );
};
