import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, X, ChevronRight } from 'lucide-react';
import { Student } from '../types';
import { matchesQuery } from '../utils/vietnamese';
import { isTargetStatus, getStatusLabel } from '../utils/mappingRules';
import { formatSemester } from '../utils/formatSemester';
import { StatusBadge } from './ui';

interface StudentSearchProps {
  students: Student[];
  selectedStudent: Student | null;
  onSelectStudent: (student: Student) => void;
}

export const StudentSearch: React.FC<StudentSearchProps> = ({
  students,
  selectedStudent,
  onSelectStudent,
}) => {
  const [query, setQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'target'>('all');
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const targetCount = useMemo(() => {
    return students.filter(s => isTargetStatus(s.status)).length;
  }, [students]);

  // Filter students based on query and filter mode
  const filteredStudents = useMemo(() => {
    const q = query.trim();

    return students.filter((s) => {
      // If user typed a search query, search across ALL students
      if (q) {
        return (
          matchesQuery(s.student_code, q) ||
          matchesQuery(s.full_name, q) ||
          matchesQuery(s.student_login, q) ||
          matchesQuery(s.student_code_au, q) ||
          matchesQuery(s.major_intake, q) ||
          matchesQuery(s.course_intake, q) ||
          matchesQuery(s.curriculum, q) ||
          matchesQuery(s.status, q) ||
          matchesQuery(getStatusLabel(s.status), q)
        );
      }

      // If no query, apply filterMode
      if (filterMode === 'target' && !isTargetStatus(s.status)) {
        return false;
      }

      return true;
    });
  }, [students, query, filterMode]);

  // Dynamic featured sample students from loaded students
  const sampleStudentCodes = useMemo(() => {
    if (students.length === 0) return [];
    // Pick 4 diverse students from loaded data
    return students.slice(0, 6).map(s => ({
      code: s.student_code,
      note: `${s.curriculum || s.major_intake || 'SV'} · ${formatSemester(s.intake_course) || ''}`,
      name: s.full_name,
    }));
  }, [students]);

  const handleSelect = (s: Student) => {
    onSelectStudent(s);
    setQuery(s.student_code);
    setIsDropdownOpen(false);
  };

  const handleClear = () => {
    setQuery('');
    setIsDropdownOpen(true);
  };

  return (
    <div
      className="bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-card) px-4 py-3.5 sm:px-5"
      ref={containerRef}
    >
      <div className="space-y-3">
        {/* Top row: Label & Target Filter Toggles */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-bold uppercase tracking-wider text-ink-primary">
              Student Search
            </span>
            <span className="text-ink-muted" aria-hidden="true">·</span>
            <span className="text-ink-secondary font-medium">
              {students.length > 0 ? (
                <>
                  <span className="font-mono tabular-nums font-semibold text-ink-primary">
                    {students.length}
                  </span>{' '}
                  students loaded from Supabase
                </>
              ) : (
                'Loading data…'
              )}
            </span>
          </div>

          {/* Filter segmented buttons */}
          <div className="inline-flex items-center gap-1 p-1 bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] text-xs font-medium">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors whitespace-nowrap ${
                filterMode === 'all'
                  ? 'bg-surface text-ink-primary shadow-(--shadow-card) font-semibold'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              All Students (<span className="font-mono tabular-nums">{students.length}</span>)
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('target')}
              className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors whitespace-nowrap ${
                filterMode === 'target'
                  ? 'bg-surface text-ink-primary shadow-(--shadow-card) font-semibold'
                  : 'text-ink-secondary hover:text-ink-primary'
              }`}
            >
              Target Group (<span className="font-mono tabular-nums">{targetCount}</span>)
            </button>
          </div>
        </div>

        {/* Search Input Bar with autocomplete */}
        <div className="relative">
          <div className="relative flex items-center">
            <div className="absolute left-3.5 pointer-events-none text-ink-muted">
              <Search className="w-4 h-4" />
            </div>
            <input
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setIsDropdownOpen(true);
              }}
              onFocus={() => setIsDropdownOpen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setIsDropdownOpen(false);
              }}
              aria-label="Search student by name or student ID"
              placeholder="Search student by name or student ID (e.g. SWD00139)..."
              className="w-full pl-10 pr-10 py-2.5 text-sm bg-surface-subtle/60 hover:bg-surface-subtle focus:bg-surface text-ink-primary placeholder:text-ink-muted border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red transition-colors"
            />
            {query && (
              <button
                type="button"
                onClick={handleClear}
                aria-label="Clear search query"
                title="Clear search"
                className="absolute right-3 p-1 text-ink-muted hover:text-ink-primary rounded-[var(--radius-sm)] hover:bg-surface-subtle transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Dropdown list of matching students */}
          {isDropdownOpen && (
            <div className="absolute top-full left-0 right-0 mt-1.5 max-h-80 overflow-y-auto bg-surface border border-border-hairline rounded-[var(--radius-lg)] shadow-(--shadow-overlay) z-50 divide-y divide-border-hairline">
              {filteredStudents.length === 0 ? (
                <div className="p-4 text-center text-xs text-ink-muted">
                  No students found matching &ldquo;{query}&rdquo;
                </div>
              ) : (
                <>
                  <div className="px-3.5 py-2 bg-surface-subtle text-[11px] font-semibold text-ink-muted flex justify-between items-center sticky top-0 border-b border-border-hairline">
                    <span>
                      Found <span className="font-mono tabular-nums text-ink-primary">{filteredStudents.length}</span> students
                    </span>
                    <span>Click to select</span>
                  </div>
                  {filteredStudents.slice(0, 30).map((s) => {
                    const isTarget = isTargetStatus(s.status);
                    const isSelected = selectedStudent?.student_code === s.student_code;

                    return (
                      <button
                        key={s.student_code}
                        type="button"
                        onClick={() => handleSelect(s)}
                        className={`w-full text-left px-3.5 py-2.5 hover:bg-surface-subtle/70 flex items-center justify-between gap-3 transition-colors ${
                          isSelected ? 'bg-brand-red-light/60' : ''
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-ink-primary truncate">
                              {s.full_name}
                            </span>
                            <span className="font-mono text-xs font-medium text-ink-secondary bg-surface-subtle px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-border-hairline">
                              {s.student_code}
                            </span>
                            {isTarget && (
                              <StatusBadge variant="completed">Target</StatusBadge>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted mt-0.5">
                            <span>{s.major_intake || s.course_intake || 'Unassigned Major'}</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              Intake Course:{' '}
                              <span className="font-mono text-ink-secondary">
                                {formatSemester(s.intake_course || s.intake) || '--'}
                              </span>
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="text-ink-secondary font-medium">{getStatusLabel(s.status)}</span>
                          </div>
                        </div>

                        <ChevronRight className="w-4 h-4 text-ink-muted shrink-0" />
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
