import React, { useState, useMemo } from 'react';
import { Search, CheckCircle2, RotateCw, AlertCircle, Clock, BookOpen, Sparkles } from 'lucide-react';
import { TranscriptEntry, ExemptionEntry } from '../types';
import { formatSemester } from '../utils/formatSemester';
import { StatusBadge } from './ui';

interface TranscriptTableProps {
  transcripts: TranscriptEntry[];
  exemptions?: ExemptionEntry[];
  onSelectCourse: (courseCode: string) => void;
}

export const TranscriptTable: React.FC<TranscriptTableProps> = ({
  transcripts,
  exemptions = [],
  onSelectCourse,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'CORE' | 'MAJOR' | 'ELECTIVE' | 'GC'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Pass' | 'Studying' | 'Fail' | 'Other'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredTranscripts = useMemo(() => {
    return transcripts.filter((t) => {
      // Category filter
      if (categoryFilter !== 'ALL') {
        const cat = (t.category || '').toUpperCase();
        if (categoryFilter === 'GC') {
          if (cat !== 'GC' && !t.unit_code.startsWith('GC') && !t.unit_code.startsWith('VOV')) {
            return false;
          }
        } else if (cat !== categoryFilter) {
          return false;
        }
      }

      // Status filter
      if (statusFilter !== 'ALL') {
        if (statusFilter === 'Pass' && t.status !== 'Pass' && t.status !== 'Transfer') {
          return false;
        }
        if (statusFilter === 'Studying' && t.status !== 'Studying') {
          return false;
        }
        if (statusFilter === 'Fail' && t.status !== 'Fail') {
          return false;
        }
        if (
          statusFilter === 'Other' &&
          (t.status === 'Pass' || t.status === 'Transfer' || t.status === 'Studying' || t.status === 'Fail')
        ) {
          return false;
        }
      }

      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const code = t.unit_code.toLowerCase();
        const name = t.unit_name.toLowerCase();
        return code.includes(q) || name.includes(q);
      }

      return true;
    });
  }, [transcripts, categoryFilter, statusFilter, searchQuery]);

  return (
    <div className="bg-surface rounded-[var(--radius-lg)] border border-border-hairline shadow-(--shadow-card) overflow-hidden">
      {/* Header and Controls */}
      <div className="p-4 sm:p-5 border-b border-border-hairline bg-surface-subtle/60 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-ink-primary tracking-tight flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-ink-secondary" />
            <span>Academic Transcript Details</span>
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Total of <strong className="text-ink-primary font-mono tabular-nums">{transcripts.length} records</strong> for this student
          </p>
        </div>

        {/* Search inside transcript */}
        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter courses by code or title..."
            aria-label="Filter courses by code or title"
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-surface text-ink-primary border border-border-hairline rounded-[var(--radius-md)] focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red"
          />
        </div>
      </div>

      {/* Category Tabs & Status Filters */}
      <div className="p-4 border-b border-border-hairline flex flex-wrap items-center justify-between gap-3 text-xs">
        {/* Category Tabs */}
        <div className="flex items-center gap-1 p-1 bg-surface-subtle rounded-[var(--radius-md)] font-medium">
          <button
            type="button"
            onClick={() => setCategoryFilter('ALL')}
            className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors ${
              categoryFilter === 'ALL'
                ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            All ({transcripts.length})
          </button>
          <button
            type="button"
            onClick={() => setCategoryFilter('CORE')}
            className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors ${
              categoryFilter === 'CORE'
                ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Core
          </button>
          <button
            type="button"
            onClick={() => setCategoryFilter('MAJOR')}
            className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors ${
              categoryFilter === 'MAJOR'
                ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Major
          </button>
          <button
            type="button"
            onClick={() => setCategoryFilter('ELECTIVE')}
            className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors ${
              categoryFilter === 'ELECTIVE'
                ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            Elective
          </button>
          <button
            type="button"
            onClick={() => setCategoryFilter('GC')}
            className={`px-3 py-1 rounded-[var(--radius-sm)] transition-colors ${
              categoryFilter === 'GC'
                ? 'bg-surface text-ink-primary font-semibold shadow-(--shadow-card)'
                : 'text-ink-secondary hover:text-ink-primary'
            }`}
          >
            GC / VOV
          </button>
        </div>

        {/* Status Filter */}
        <div className="flex items-center gap-2">
          <span className="text-ink-muted font-medium">Status:</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            aria-label="Filter by transcript status"
            className="text-xs bg-surface-subtle border border-border-hairline rounded-[var(--radius-md)] px-2.5 py-1.5 font-medium text-ink-primary focus:outline-none focus:ring-2 focus:ring-brand-red/25 focus:border-brand-red"
          >
            <option value="ALL">All results</option>
            <option value="Pass">Pass / Transfer</option>
            <option value="Studying">Studying</option>
            <option value="Fail">Fail</option>
            <option value="Other">Not started (--)</option>
          </select>
        </div>
      </div>

      {/* Transcript Table */}
      <div className="overflow-x-auto max-h-[600px]">
        <table className="w-full text-xs text-left border-collapse">
          <thead className="bg-surface-subtle border-b border-border-hairline text-ink-secondary font-semibold sticky top-0 z-10">
            <tr>
              <th className="py-2.5 px-4 w-12 text-center">#</th>
              <th className="py-2.5 px-3">Category</th>
              <th className="py-2.5 px-3">Unit Code</th>
              <th className="py-2.5 px-4">Unit Title</th>
              <th className="py-2.5 px-3 text-right">CPS</th>
              <th className="py-2.5 px-3 text-right">Mark</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-4">Term</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline/70">
            {filteredTranscripts.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-ink-muted">
                  No records found matching filters
                </td>
              </tr>
            ) : (
              filteredTranscripts.map((t, idx) => {
                const isPass = t.status === 'Pass' || t.status === 'Transfer';
                const isStudying = t.status === 'Studying';
                const isFail = t.status === 'Fail';

                return (
                  <tr
                    key={idx}
                    onClick={() => onSelectCourse(t.unit_code)}
                    className="hover:bg-surface-subtle/60 cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 px-4 text-center font-mono tabular-nums text-ink-muted">
                      {idx + 1}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="font-semibold text-ink-secondary">{t.category}</span>
                    </td>
                    <td className="py-2.5 px-3 font-mono font-bold text-ink-primary">
                      {t.unit_code}
                    </td>
                    <td className="py-2.5 px-4 text-ink-primary font-medium max-w-xs truncate">
                      {t.unit_name}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink-secondary">
                      {t.credit_points}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono font-bold tabular-nums text-ink-primary">
                      {t.mark || '--'}
                    </td>
                    <td className="py-2.5 px-3">
                      {isPass ? (
                        <StatusBadge
                          variant="completed"
                          icon={<CheckCircle2 className="w-3 h-3" />}
                        >
                          {t.status}
                        </StatusBadge>
                      ) : isStudying ? (
                        <StatusBadge
                          variant="studying"
                          icon={<RotateCw className="w-3 h-3" />}
                        >
                          Studying
                        </StatusBadge>
                      ) : isFail ? (
                        <StatusBadge
                          variant="failed"
                          icon={<AlertCircle className="w-3 h-3" />}
                        >
                          Fail
                        </StatusBadge>
                      ) : (
                        <StatusBadge
                          variant="neutral"
                          icon={<Clock className="w-3 h-3" />}
                        >
                          {t.status}
                        </StatusBadge>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-ink-secondary">
                      {formatSemester(t.subject_semester) || '--'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Exemption Block (Supplemental layer from Exemption sheet) */}
      {exemptions && exemptions.length > 0 && (
        <div className="border-t border-border-hairline bg-status-exempt-bg/40 p-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-status-exempt" />
              <h3 className="text-sm font-bold text-ink-primary tracking-tight">
                Recognized Course Exemptions (Exemption List)
              </h3>
              <StatusBadge variant="exempt" mono>
                {exemptions.length} units
              </StatusBadge>
            </div>
            <span className="text-xs text-ink-secondary">
              Total Exempted CPS:{' '}
              <strong className="font-mono tabular-nums font-bold text-status-exempt">
                {exemptions.reduce((sum, e) => sum + (e.number_credit || 0), 0)} CPS
              </strong>
            </span>
          </div>

          <div className="border border-status-exempt-border rounded-[var(--radius-md)] overflow-hidden bg-surface shadow-(--shadow-card)">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-status-exempt-bg/70 border-b border-status-exempt-border text-status-exempt font-semibold">
                  <tr>
                    <th className="py-2.5 px-3 w-12 text-center">#</th>
                    <th className="py-2.5 px-3">Term Recorded</th>
                    <th className="py-2.5 px-3">Unit Code</th>
                    <th className="py-2.5 px-4">Unit Title</th>
                    <th className="py-2.5 px-3">Category</th>
                    <th className="py-2.5 px-3 text-right">Credits (CPS)</th>
                    <th className="py-2.5 px-4">Reason / Note</th>
                    <th className="py-2.5 px-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-hairline/70">
                  {exemptions.map((ex, idx) => (
                    <tr
                      key={idx}
                      onClick={() => onSelectCourse(ex.subject_code)}
                      className="hover:bg-status-exempt-bg/50 cursor-pointer transition-colors"
                    >
                      <td className="py-2.5 px-3 text-center font-mono tabular-nums text-ink-muted">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-ink-secondary">
                        {formatSemester(`${ex.semester} ${ex.year}`)} {ex.half ? `(${ex.half})` : ''}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold text-status-exempt">
                        <span className="bg-status-exempt-bg text-status-exempt px-1.5 py-0.5 rounded-[var(--radius-sm)] border border-status-exempt-border hover:underline">
                          {ex.subject_code}
                        </span>
                      </td>
                      <td className="py-2.5 px-4 text-ink-primary font-medium">
                        {ex.subject_name || (ex.isXM ? 'Elective Credit Transfer' : '--')}
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusBadge variant={ex.isXM ? 'elective' : 'exempt'}>
                          {ex.isXM ? 'Elective (XM)' : 'Standard Unit'}
                        </StatusBadge>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-ink-primary">
                        {ex.number_credit} CPS
                        {ex.number_credit === 0 && (
                          <span className="block text-[11px] text-ink-muted font-sans font-normal">
                            (Non-credit Exemption)
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-ink-secondary max-w-sm truncate" title={ex.note}>
                        {ex.note || '--'}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className="text-[11px] font-medium text-status-exempt hover:underline">
                          View details →
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

