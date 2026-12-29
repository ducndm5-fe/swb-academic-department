/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Calendar,
  Layers,
  Users,
  Check,
  Search,
  Plus,
  RefreshCw,
  UserCheck,
  ChevronDown,
  ChevronUp,
  FileText,
  ArrowRight,
  RotateCcw,
  AlertTriangle,
  Database,
} from 'lucide-react';
import {
  FilterSettings,
  LecturerRecord,
  ScheduleRecord,
  FacultyHeadSigner,
  TeachingSession,
} from '../../types/lecturerReport';
import { FACULTY_HEAD_OPTIONS } from '../../utils/lecturerReport/constants';
import { getCrossFilterOptions, LecturerType } from '../../utils/lecturerReport/calculator';
import { formatDisplayDateVN, computeNextMonth15thIf16th } from '../../utils/lecturerReport/dateUtils';

interface FilterBarProps {
  filter: FilterSettings;
  setFilter: React.Dispatch<React.SetStateAction<FilterSettings>>;
  schedules: ScheduleRecord[];
  manualSessions?: TeachingSession[];
  lecturers: LecturerRecord[];
  isLoadingData: boolean;
  dataSourceLabel?: string;
  onRefreshData: () => void;
  onOpenAddSession: () => void;
  onRequestDateRangeChange?: (nextFromDate: string, nextToDate: string) => void;
  isReportGenerated?: boolean;
  onGenerateReport?: () => void;
  onResetReport?: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filter,
  setFilter,
  schedules,
  manualSessions = [],
  lecturers,
  isLoadingData,
  dataSourceLabel,
  onRefreshData,
  onOpenAddSession,
  onRequestDateRangeChange,
  isReportGenerated = false,
  onGenerateReport,
  onResetReport,
}) => {
  const [classSearch, setClassSearch] = useState('');
  const [lecturerSearch, setLecturerSearch] = useState('');
  const [lecturerTypeFilter, setLecturerTypeFilter] = useState<'all' | LecturerType>('all');
  const [showSigners, setShowSigners] = useState(true);
  const [facultyDropdownOpen, setFacultyDropdownOpen] = useState(false);
  const facultyDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (facultyDropdownRef.current && !facultyDropdownRef.current.contains(event.target as Node)) {
        setFacultyDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const currentFacultyHeads: FacultyHeadSigner[] = useMemo(() => {
    if (filter.facultyHeads && Array.isArray(filter.facultyHeads)) {
      return filter.facultyHeads;
    }
    if (filter.facultyHead) {
      return [{ name: filter.facultyHead, showSignature: filter.showFacultyHead ?? false }];
    }
    return [];
  }, [filter.facultyHeads, filter.facultyHead, filter.showFacultyHead]);

  const handleToggleFacultyHead = (name: string, checked: boolean) => {
    setFilter((prev) => {
      let heads = prev.facultyHeads ? [...prev.facultyHeads] : [];
      if (!prev.facultyHeads && prev.facultyHead) {
        heads = [{ name: prev.facultyHead, showSignature: prev.showFacultyHead ?? false }];
      }
      if (checked) {
        if (!heads.some((h) => h.name === name)) {
          heads.push({ name, showSignature: true });
        }
      } else {
        heads = heads.filter((h) => h.name !== name);
      }
      return {
        ...prev,
        facultyHeads: heads,
        facultyHead: heads[0]?.name || '',
        showFacultyHead: heads[0]?.showSignature ?? false,
      };
    });
  };

  const handleToggleFacultyHeadSignature = (name: string, showSignature: boolean) => {
    setFilter((prev) => {
      let heads = prev.facultyHeads ? [...prev.facultyHeads] : [];
      if (!prev.facultyHeads && prev.facultyHead) {
        heads = [{ name: prev.facultyHead, showSignature: prev.showFacultyHead ?? false }];
      }
      heads = heads.map((h) => (h.name === name ? { ...h, showSignature } : h));
      return {
        ...prev,
        facultyHeads: heads,
        showFacultyHead: heads[0]?.showSignature ?? false,
      };
    });
  };

  const cross = useMemo(() => {
    return getCrossFilterOptions(
      schedules,
      lecturers,
      filter.selectedClasses || [],
      filter.selectedLecturers || [],
      manualSessions
    );
  }, [schedules, lecturers, filter.selectedClasses, filter.selectedLecturers, manualSessions]);

  const handleFieldChange = (field: keyof FilterSettings, val: any) => {
    setFilter((prev) => ({
      ...prev,
      [field]: val,
    }));
  };

  const handleDateRangeUpdate = (nextFrom: string, nextTo: string) => {
    if (onRequestDateRangeChange) {
      onRequestDateRangeChange(nextFrom, nextTo);
    } else {
      setFilter((prev) => ({
        ...prev,
        fromDate: nextFrom,
        toDate: nextTo,
      }));
    }
  };

  const handleToggleLecturer = (user: string) => {
    const cleanUser = user.toLowerCase().trim().split('@')[0];
    setFilter((prev) => {
      const current = prev.selectedLecturers || [];
      const exists = current.some((u) => u.toLowerCase().trim().split('@')[0] === cleanUser);
      return {
        ...prev,
        selectedLecturers: exists
          ? current.filter((u) => u.toLowerCase().trim().split('@')[0] !== cleanUser)
          : [...current, cleanUser],
      };
    });
  };

  const handleSelectAllLecturers = () => {
    const pool =
      lecturerTypeFilter === 'all'
        ? cross.availableLecturers
        : cross.availableLecturers.filter((l) => l.lecturerType === lecturerTypeFilter);
    setFilter((prev) => ({
      ...prev,
      selectedLecturers: pool.map((l) => l.localUser),
    }));
  };

  const handleDeselectAllLecturers = () => {
    setFilter((prev) => ({
      ...prev,
      selectedLecturers: [],
    }));
  };

  const handleToggleClass = (cls: string) => {
    setFilter((prev) => {
      const exists = prev.selectedClasses.includes(cls);
      return {
        ...prev,
        selectedClasses: exists
          ? prev.selectedClasses.filter((c) => c !== cls)
          : [...prev.selectedClasses, cls],
      };
    });
  };

  const handleSelectAllClasses = () => {
    setFilter((prev) => ({
      ...prev,
      selectedClasses: [...cross.availableClasses],
    }));
  };

  const handleDeselectAllClasses = () => {
    setFilter((prev) => ({
      ...prev,
      selectedClasses: [],
    }));
  };

  const filteredLecturerList = cross.availableLecturers.filter((l) => {
    if (lecturerTypeFilter !== 'all' && l.lecturerType !== lecturerTypeFilter) {
      return false;
    }
    const q = lecturerSearch.toLowerCase().trim();
    if (!q) return true;
    return (
      l.fullName.toLowerCase().includes(q) ||
      l.localUser.toLowerCase().includes(q)
    );
  });

  const filteredClassList = cross.availableClasses.filter((c) =>
    c.toLowerCase().includes(classSearch.toLowerCase().trim())
  );

  const selectedLecturerCount = (filter.selectedLecturers || []).length;
  const selectedClassCount = (filter.selectedClasses || []).length;

  if (isReportGenerated) {
    return (
      <div className="bg-surface rounded-[var(--radius-lg)] shadow-(--shadow-card) border border-border-hairline p-4 sm:p-5 no-print flex flex-col md:flex-row items-start md:items-center justify-between gap-4 w-full">
        <div className="space-y-1.5 flex-1 min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="text-[10px] font-bold uppercase tracking-wider bg-status-completed-bg text-status-completed border border-status-completed-border px-2 py-0.5 rounded-[var(--radius-sm)] inline-flex items-center gap-1 shrink-0">
              <Check className="w-3 h-3" />
              <span>Active</span>
            </span>
            <h2 className="text-sm font-bold text-ink-primary truncate" title={filter.reportName}>
              {filter.reportName}
            </h2>
          </div>

          <div className="text-xs text-ink-secondary flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink-primary font-mono tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-ink-muted" />
              <span>{formatDisplayDateVN(filter.fromDate)} – {formatDisplayDateVN(filter.toDate)}</span>
            </span>
            <span className="text-slate-300">·</span>
            <span className="inline-flex items-center gap-1.5 text-ink-secondary">
              <Users className="w-3.5 h-3.5 text-brand-navy" />
              <span>{selectedLecturerCount === 0 ? 'Tất cả giảng viên' : `${selectedLecturerCount} giảng viên`}</span>
            </span>
            <span className="text-slate-300">·</span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-status-completed bg-status-completed-bg px-2 py-0.5 rounded-[var(--radius-sm)] border border-status-completed-border" title="Nguồn dữ liệu">
              <Database className="w-3 h-3" />
              <span>{dataSourceLabel || 'Supabase'}</span>
            </span>
          </div>
        </div>

        <div className="flex items-center flex-wrap gap-2 justify-end shrink-0">
          <button
            type="button"
            onClick={onResetReport}
            className="px-3 py-2 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-md)] transition-colors border border-border-hairline flex items-center gap-1.5 cursor-pointer shadow-(--shadow-card) whitespace-nowrap shrink-0"
            title="Quay lại biểu mẫu thiết lập bộ lọc ban đầu"
          >
            <RotateCcw className="w-3.5 h-3.5 text-ink-secondary" />
            <span>Edit Filters</span>
          </button>

          <button
            type="button"
            disabled={isLoadingData}
            onClick={onRefreshData}
            className="px-3 py-2 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-md)] transition-colors border border-border-hairline flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-(--shadow-card) whitespace-nowrap shrink-0"
            title="Đồng bộ lại từ Supabase"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-ink-secondary ${isLoadingData ? 'animate-spin' : ''}`} />
            <span>Reload</span>
          </button>

          <button
            type="button"
            onClick={onOpenAddSession}
            className="px-3.5 py-2 bg-brand-navy hover:bg-brand-navy-hover text-white text-xs font-semibold rounded-[var(--radius-md)] transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 shadow-(--shadow-card)"
            title="Thêm session tăng tiết không có trong thời khóa biểu"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add COD</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-surface rounded-[var(--radius-lg)] shadow-(--shadow-card) border border-border-hairline p-4 sm:p-5 no-print space-y-4 w-full">
      <div className="pb-3.5 border-b border-border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-wider text-brand-red mb-0.5">
            Step 1 · Report Setup
          </div>
          <h2 className="text-sm sm:text-base font-bold text-ink-primary">
            Khởi tạo Biên bản Tính giờ dạy Giảng viên
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Nhập tên biên bản, chọn khoảng thời gian, giảng viên và thông tin người ký rồi nhấn &quot;Generate&quot;.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={isLoadingData}
            onClick={onRefreshData}
            className="px-3 py-2 bg-surface hover:bg-surface-subtle text-ink-primary text-xs font-semibold rounded-[var(--radius-md)] transition-colors border border-border-hairline flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-(--shadow-card) whitespace-nowrap shrink-0"
            title="Đồng bộ lại từ Supabase"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-ink-secondary ${isLoadingData ? 'animate-spin' : ''}`} />
            <span>Reload</span>
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3.5 py-2.5 rounded-[var(--radius-md)] border text-xs bg-surface-subtle/70 border-border-hairline">
        <div className="flex items-center gap-2 min-w-0">
          {isLoadingData ? (
            <div className="w-3.5 h-3.5 border-2 border-brand-red border-t-transparent rounded-full animate-spin shrink-0"></div>
          ) : schedules.length > 0 ? (
            <span className="w-2 h-2 rounded-full bg-status-completed shrink-0"></span>
          ) : (
            <AlertTriangle className="w-4 h-4 text-status-warning shrink-0" />
          )}

          <div className="truncate">
            <span className="font-medium text-ink-secondary">Nguồn dữ liệu: </span>
            <strong className={schedules.length === 0 && !isLoadingData ? 'text-status-warning font-bold' : 'text-ink-primary font-semibold'}>
              {isLoadingData ? 'Đang tải dữ liệu từ Supabase...' : (dataSourceLabel || 'Đang kết nối...')}
            </strong>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[11px] text-ink-secondary bg-surface px-2.5 py-1 rounded-[var(--radius-sm)] border border-border-hairline font-mono tabular-nums font-medium">
            {schedules.length.toLocaleString('vi-VN')} ca TKB
            {manualSessions.length > 0 ? ` + ${manualSessions.length} thủ công` : ''}
          </span>
          <button
            type="button"
            disabled={isLoadingData}
            onClick={onRefreshData}
            className="text-xs font-semibold text-brand-navy hover:bg-sky-50 bg-surface px-2.5 py-1 rounded-[var(--radius-sm)] border border-border-hairline transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
            title="Nạp lại từ Supabase"
          >
            <RefreshCw className={`w-3 h-3 ${isLoadingData ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {!isLoadingData && schedules.length === 0 && manualSessions.length === 0 && (
        <div className="p-3 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-2.5 text-xs text-amber-950">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold text-amber-900">
              Không có lịch học trong khoảng ngày đã chọn ({formatDisplayDateVN(filter.fromDate)} – {formatDisplayDateVN(filter.toDate)})
            </div>
            <div className="text-[11.5px] text-amber-800">
              Hệ thống đã kiểm tra bảng thời khóa biểu <code>sched_list</code> trên Supabase nhưng không tìm thấy ca dạy nào trong khoảng thời gian này. Vui lòng chọn khoảng thời gian khác.
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 pb-3.5 border-b border-border-hairline items-end">
        <div className="lg:col-span-6">
          <label className="block text-[11px] font-semibold text-ink-secondary uppercase tracking-wider mb-1">
            Tên biên bản báo cáo chấm công <span className="text-brand-red">*</span>
          </label>
          <input
            type="text"
            value={filter.reportName}
            onChange={(e) => handleFieldChange('reportName', e.target.value)}
            placeholder="Ví dụ: GC_LecturesHoursReport_16/09/26-15/10/26 hoặc Báo cáo tháng 09/2026..."
            className="w-full px-3 py-2 text-xs sm:text-sm font-semibold text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red outline-none bg-surface-subtle/50 focus:bg-surface transition-colors"
          />
        </div>

        <div className="lg:col-span-3">
          <label className="block text-[11px] font-semibold text-ink-secondary mb-1 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-ink-muted" />
            <span>Từ ngày <span className="text-brand-red">*</span></span>
          </label>
          <input
            type="date"
            value={filter.fromDate}
            onChange={(e) => {
              const nextFrom = e.target.value;
              const autoTo = computeNextMonth15thIf16th(nextFrom);
              handleDateRangeUpdate(nextFrom, autoTo ?? filter.toDate);
            }}
            className="w-full px-2.5 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface font-mono tabular-nums font-medium text-ink-primary focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red outline-none text-xs"
          />
        </div>

        <div className="lg:col-span-3">
          <label className="block text-[11px] font-semibold text-ink-secondary mb-1 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-ink-muted" />
            <span>Đến ngày <span className="text-brand-red">*</span></span>
          </label>
          <input
            type="date"
            value={filter.toDate}
            onChange={(e) => handleDateRangeUpdate(filter.fromDate, e.target.value)}
            className="w-full px-2.5 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface font-mono tabular-nums font-medium text-ink-primary focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red outline-none text-xs"
          />
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <div className="text-[11px] font-bold text-ink-secondary uppercase tracking-wider flex items-center gap-1.5">
            <UserCheck className="w-3.5 h-3.5 text-brand-navy" />
            <span>Thông tin người ký biên bản (Tick chọn để hiện chữ ký khi in/PDF)</span>
          </div>

          <button
            type="button"
            onClick={() => setShowSigners(!showSigners)}
            className="text-[11px] text-ink-secondary hover:text-ink-primary font-semibold flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] hover:bg-surface-subtle transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <span>{showSigners ? 'Collapse' : 'Expand'}</span>
            {showSigners ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        {showSigners && (
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs items-start">
            <div className="space-y-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={filter.showAcademicOfficer}
                  onChange={(e) => handleFieldChange('showAcademicOfficer', e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-[#C8102E] focus:ring-[#C8102E] cursor-pointer"
                />
                <span className="text-[11px] font-semibold text-slate-700">
                  Cán bộ TC&amp;QLĐT:
                </span>
                {filter.showAcademicOfficer ? (
                  <span className="text-[9.5px] text-emerald-600 font-medium">(Hiện)</span>
                ) : (
                  <span className="text-[9.5px] text-slate-400">(Ẩn)</span>
                )}
              </label>
              <input
                type="text"
                value={filter.academicOfficer}
                onChange={(e) => handleFieldChange('academicOfficer', e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white font-medium text-xs focus:ring-1 focus:ring-[#002D72] outline-none"
              />
            </div>

            <div className="space-y-1 relative" ref={facultyDropdownRef}>
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-700">
                  Chủ nhiệm bộ môn:
                </span>
                <span className="text-[9.5px] text-blue-700 font-semibold">
                  {currentFacultyHeads.length === 0
                    ? '(Chưa chọn)'
                    : `(${currentFacultyHeads.length} CNBM · ${currentFacultyHeads.filter((h) => h.showSignature).length} ký)`}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setFacultyDropdownOpen(!facultyDropdownOpen)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white font-medium text-xs text-left flex items-center justify-between focus:ring-1 focus:ring-[#002D72] outline-none cursor-pointer hover:border-slate-400"
              >
                <span className="truncate text-slate-800">
                  {currentFacultyHeads.length === 0
                    ? 'Chọn Chủ nhiệm bộ môn...'
                    : currentFacultyHeads.map((h) => h.name).join(', ')}
                </span>
                <ChevronDown className={`w-3.5 h-3.5 text-slate-500 shrink-0 ml-1 transition-transform ${facultyDropdownOpen ? 'rotate-180' : ''}`} />
              </button>

              {facultyDropdownOpen && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-slate-300 rounded-lg shadow-xl z-50 p-2.5 space-y-1.5 min-w-[280px]">
                  <div className="text-[10px] font-bold text-slate-500 uppercase tracking-wider px-1 pb-1.5 border-b border-slate-100 flex items-center justify-between">
                    <span>Chọn CNBM</span>
                    <span>Hiện chữ ký khi in</span>
                  </div>
                  {FACULTY_HEAD_OPTIONS.map((name) => {
                    const item = currentFacultyHeads.find((h) => h.name === name);
                    const isSelected = !!item;
                    const showSig = item?.showSignature ?? true;

                    return (
                      <div
                        key={name}
                        className={`flex items-center justify-between p-1.5 rounded text-xs gap-2 transition-colors ${
                          isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                        }`}
                      >
                        <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-800 flex-1 truncate select-none">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={(e) => handleToggleFacultyHead(name, e.target.checked)}
                            className="w-3.5 h-3.5 rounded border-slate-300 text-[#002D72] focus:ring-[#002D72] cursor-pointer"
                          />
                          <span className="truncate text-[11.5px]" title={name}>
                            {name}
                          </span>
                        </label>

                        {isSelected && (
                          <label className="flex items-center gap-1 cursor-pointer shrink-0 text-[10px] text-status-completed font-bold bg-surface px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-completed-border select-none">
                            <input
                              type="checkbox"
                              checked={showSig}
                              onChange={(e) =>
                                handleToggleFacultyHeadSignature(name, e.target.checked)
                              }
                              className="w-3 h-3 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                            />
                            <span>Sign</span>
                          </label>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {currentFacultyHeads.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1 max-h-20 overflow-y-auto">
                  {currentFacultyHeads.map((h) => (
                    <span
                      key={h.name}
                      className={`inline-flex items-center gap-1 text-[10px] px-1.5 py-0.5 rounded-[var(--radius-sm)] border ${
                        h.showSignature
                          ? 'bg-status-completed-bg text-status-completed border-status-completed-border font-medium'
                          : 'bg-surface-subtle text-ink-secondary border-border-hairline'
                      }`}
                    >
                      <span className="truncate max-w-[130px]" title={h.name}>
                        {h.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleFacultyHeadSignature(h.name, !h.showSignature)}
                        className={`text-[9px] font-bold px-1 py-0.2 rounded cursor-pointer ${
                          h.showSignature
                            ? 'bg-emerald-200 text-emerald-900'
                            : 'bg-slate-200 text-slate-600'
                        }`}
                        title={h.showSignature ? 'Đang hiện chữ ký - bấm để ẩn' : 'Đang ẩn chữ ký - bấm để hiện'}
                      >
                        {h.showSignature ? 'Show' : 'Hide'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFacultyHead(h.name, false)}
                        className="text-slate-400 hover:text-brand-red ml-0.5 font-bold cursor-pointer"
                        title="Remove"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={filter.showHeadOfAcademic}
                  onChange={(e) => handleFieldChange('showHeadOfAcademic', e.target.checked)}
                  className="w-3.5 h-3.5 rounded border-slate-300 text-[#C8102E] focus:ring-[#C8102E] cursor-pointer"
                />
                <span className="text-[11px] font-semibold text-slate-700">
                  Trưởng ban Đào tạo:
                </span>
                {filter.showHeadOfAcademic ? (
                  <span className="text-[9.5px] text-emerald-600 font-medium">(Hiện)</span>
                ) : (
                  <span className="text-[9.5px] text-slate-400">(Ẩn)</span>
                )}
              </label>
              <input
                type="text"
                value={filter.headOfAcademic}
                onChange={(e) => handleFieldChange('headOfAcademic', e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white font-medium text-xs focus:ring-1 focus:ring-[#002D72] outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-semibold text-slate-700">
                Ngày lập chứng từ:
              </label>
              <input
                type="date"
                value={filter.documentDate}
                onChange={(e) => handleFieldChange('documentDate', e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-md bg-white font-medium text-xs focus:ring-1 focus:ring-[#002D72] outline-none"
              />
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2 border-t border-border-hairline">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between text-xs gap-2">
            <div className="flex items-center gap-1.5">
              <Users className="w-4 h-4 text-brand-navy" />
              <span className="font-bold text-ink-primary uppercase tracking-wide">
                Giảng viên
              </span>
              <span className="text-[11px] text-brand-navy font-semibold bg-status-studying-bg px-2 py-0.5 rounded-[var(--radius-sm)] border border-status-studying-border font-mono tabular-nums">
                {selectedLecturerCount === 0 ? 'All' : selectedLecturerCount}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <div className="inline-flex items-center bg-surface-subtle p-0.5 rounded-[var(--radius-sm)] border border-border-hairline">
                {(['all', 'GC', 'Major'] as const).map((typeKey) => {
                  const active = lecturerTypeFilter === typeKey;
                  const label =
                    typeKey === 'all' ? 'All' : typeKey === 'GC' ? 'GC lecturers' : 'Major lecturers';
                  return (
                    <button
                      key={typeKey}
                      type="button"
                      onClick={() => setLecturerTypeFilter(typeKey)}
                      className={`px-2 py-0.5 text-[10.5px] font-semibold rounded-[var(--radius-xs)] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-brand-navy text-white shadow-2xs'
                          : 'text-ink-secondary hover:text-ink-primary'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <input
                  type="text"
                  placeholder="Tìm giảng viên..."
                  value={lecturerSearch}
                  onChange={(e) => setLecturerSearch(e.target.value)}
                  className="pl-6 pr-2 py-1 text-xs border border-border-hairline rounded-[var(--radius-sm)] bg-surface focus:ring-1 focus:ring-brand-navy outline-none w-32 sm:w-40"
                />
                <Search className="w-3 h-3 text-ink-muted absolute left-2 top-2 pointer-events-none" />
              </div>
              <button
                type="button"
                onClick={handleSelectAllLecturers}
                className="text-[11px] font-semibold text-brand-navy bg-status-studying-bg hover:bg-sky-100 border border-status-studying-border px-2.5 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                All
              </button>
              <button
                type="button"
                onClick={handleDeselectAllLecturers}
                className="text-[11px] font-medium text-ink-secondary hover:text-ink-primary bg-surface-subtle hover:bg-slate-200 border border-border-hairline px-2.5 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="p-2.5 bg-surface-subtle/70 border border-border-hairline rounded-[var(--radius-md)] max-h-44 overflow-y-auto">
            {filteredLecturerList.length > 0 ? (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 text-xs">
                  {filteredLecturerList.map((lec) => {
                    const isSelected = (filter.selectedLecturers || []).some(
                      (u) => u.toLowerCase().trim().split('@')[0] === lec.localUser
                    );
                    return (
                      <button
                        key={lec.localUser}
                        type="button"
                        onClick={() => handleToggleLecturer(lec.localUser)}
                        title={
                          lec.isFallback
                            ? 'Tên fallback (chưa có đủ dữ liệu trong core_people)'
                            : undefined
                        }
                        className={`flex items-center justify-between px-2.5 py-1.5 rounded-[var(--radius-sm)] text-left transition-colors cursor-pointer border truncate ${
                          isSelected
                            ? 'bg-brand-navy text-white border-brand-navy font-semibold'
                            : lec.isFallback
                            ? 'bg-amber-50/40 hover:bg-amber-50 text-ink-primary border-amber-200/80'
                            : 'bg-surface hover:bg-surface-subtle text-ink-primary border-border-hairline'
                        }`}
                      >
                        <div className="truncate mr-1 text-[11.5px]">
                          <span>{lec.fullName}</span>
                          {lec.isFallback && (
                            <span
                              className={`ml-0.5 font-bold ${
                                isSelected ? 'text-amber-300' : 'text-amber-600'
                              }`}
                            >
                              (*)
                            </span>
                          )}{' '}
                          <span className={`text-[10px] font-mono ${isSelected ? 'text-sky-200' : 'text-ink-muted'}`}>
                            ({lec.localUser})
                          </span>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className={`text-[9.5px] font-bold px-1 py-0.2 rounded-[var(--radius-xs)] leading-tight ${
                              isSelected
                                ? 'bg-white/20 text-white'
                                : lec.lecturerType === 'GC'
                                ? 'bg-status-studying-bg text-brand-navy'
                                : 'bg-surface-subtle text-ink-muted'
                            }`}
                          >
                            {lec.lecturerType}
                          </span>
                          {isSelected && <Check className="w-3 h-3 shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
                {filteredLecturerList.some((l) => l.isFallback) && (
                  <div className="mt-2 pt-1.5 border-t border-border-hairline/70 text-[10.5px] text-ink-muted">
                    <span className="text-amber-600 font-bold">(*)</span> Tên fallback (hiển thị phía dưới, không lấy trực tiếp từ <code className="font-mono">core_people</code>)
                  </div>
                )}
              </>
            ) : (
              <div className="text-center py-3 text-xs text-ink-muted italic">
                Không tìm thấy giảng viên nào.
              </div>
            )}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs gap-2">
            <div className="flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-brand-red" />
              <span className="font-bold text-ink-primary uppercase tracking-wide">
                Lớp học
              </span>
              <span className="text-[11px] text-brand-red font-semibold bg-brand-red-light px-2 py-0.5 rounded-[var(--radius-sm)] border border-rose-200 font-mono tabular-nums">
                {selectedClassCount === 0 ? 'All' : selectedClassCount}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <div className="relative">
                <input
                  type="text"
                  placeholder="Tìm lớp..."
                  value={classSearch}
                  onChange={(e) => setClassSearch(e.target.value)}
                  className="pl-6 pr-2 py-1 text-xs border border-border-hairline rounded-[var(--radius-sm)] bg-surface focus:ring-1 focus:ring-brand-red outline-none w-32 sm:w-40"
                />
                <Search className="w-3 h-3 text-ink-muted absolute left-2 top-2 pointer-events-none" />
              </div>
              <button
                type="button"
                onClick={handleSelectAllClasses}
                className="text-[11px] font-semibold text-brand-navy bg-status-studying-bg hover:bg-sky-100 border border-status-studying-border px-2.5 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                All
              </button>
              <button
                type="button"
                onClick={handleDeselectAllClasses}
                className="text-[11px] font-medium text-ink-secondary hover:text-ink-primary bg-surface-subtle hover:bg-slate-200 border border-border-hairline px-2.5 py-1 rounded-[var(--radius-sm)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Clear
              </button>
            </div>
          </div>

          <div className="p-2.5 bg-surface-subtle/70 border border-border-hairline rounded-[var(--radius-md)] max-h-44 overflow-y-auto">
            {filteredClassList.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5 text-xs">
                {filteredClassList.map((cls) => {
                  const isSelected = filter.selectedClasses.includes(cls);
                  return (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => handleToggleClass(cls)}
                      className={`flex items-center justify-between px-2.5 py-1.5 rounded-[var(--radius-sm)] text-left transition-colors cursor-pointer border truncate ${
                        isSelected
                          ? 'bg-brand-red text-white border-brand-red font-semibold'
                          : 'bg-surface hover:bg-surface-subtle text-ink-primary border-border-hairline'
                      }`}
                    >
                      <span className="truncate mr-1 text-[11.5px] font-mono">{cls}</span>
                      {isSelected && <Check className="w-3 h-3 shrink-0" />}
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="text-center py-3 text-xs text-ink-muted italic">
                Không tìm thấy lớp học nào.
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-border-hairline flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="text-xs text-ink-muted">
          * Nếu không chọn giảng viên nào, hệ thống sẽ tự động tổng hợp toàn bộ giảng viên có lịch trong khoảng thời gian đã chọn.
        </div>

        <button
          type="button"
          disabled={isLoadingData}
          onClick={onGenerateReport}
          className="w-full sm:w-auto px-6 py-2.5 bg-brand-red hover:bg-brand-red-hover text-white text-xs sm:text-sm font-bold rounded-[var(--radius-md)] shadow-(--shadow-elevated) transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          <FileText className="w-4 h-4" />
          <span>Generate</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
