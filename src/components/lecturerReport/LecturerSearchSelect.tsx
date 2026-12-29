/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, ChevronDown, Check, X } from 'lucide-react';
import { getLecturerType } from '../../utils/lecturerReport/calculator';

export interface SearchableLecturerOption {
  localUser: string;
  fullName?: string;
  major?: string;
  lecturerType?: 'GC' | 'Major';
  isFallback?: boolean;
}

interface LecturerSearchSelectProps {
  lecturers: SearchableLecturerOption[];
  value: string;
  onChange: (localUser: string) => void;
  disabled?: boolean;
  placeholder?: string;
  searchPlaceholder?: string;
  includeAllOption?: boolean;
  allLabel?: string;
  showTypeTag?: boolean;
  className?: string;
}

function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export const LecturerSearchSelect: React.FC<LecturerSearchSelectProps> = ({
  lecturers,
  value,
  onChange,
  disabled = false,
  placeholder = 'Chọn giảng viên...',
  searchPlaceholder = 'Gõ tên hoặc mã giảng viên...',
  includeAllOption = false,
  allLabel = 'Tất cả giảng viên',
  showTypeTag = true,
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [highlightIndex, setHighlightIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setHighlightIndex(0);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    }
  }, [isOpen]);

  const normalizedOptions = useMemo(() => {
    return lecturers
      .map((l) => {
        const cleanUser = (l.localUser || '').trim();
        const displayName = l.fullName?.trim() || cleanUser;
        const type = l.lecturerType || getLecturerType(l.major);
        return {
          localUser: cleanUser,
          fullName: displayName,
          type,
          isFallback: Boolean(l.isFallback),
        };
      })
      .sort((a, b) => {
        const aFb = a.isFallback ? 1 : 0;
        const bFb = b.isFallback ? 1 : 0;
        if (aFb !== bFb) return aFb - bFb;
        return a.fullName.localeCompare(b.fullName);
      });
  }, [lecturers]);

  const hasFallbackOptions = useMemo(
    () => normalizedOptions.some((opt) => opt.isFallback),
    [normalizedOptions]
  );

  const selectedOption = useMemo(() => {
    if (includeAllOption && (value === 'all' || !value)) {
      return null;
    }
    const cleanVal = (value || '').toLowerCase().trim().split('@')[0];
    return normalizedOptions.find(
      (opt) => opt.localUser.toLowerCase().split('@')[0] === cleanVal
    );
  }, [normalizedOptions, value, includeAllOption]);

  const filteredOptions = useMemo(() => {
    const q = normalizeSearchText(query);
    if (!q) return normalizedOptions;
    return normalizedOptions.filter((opt) => {
      const nameNorm = normalizeSearchText(opt.fullName);
      const userNorm = normalizeSearchText(opt.localUser);
      const typeNorm = opt.type.toLowerCase();
      return nameNorm.includes(q) || userNorm.includes(q) || typeNorm.includes(q);
    });
  }, [normalizedOptions, query]);

  const totalNavigable = (includeAllOption && !query.trim() ? 1 : 0) + filteredOptions.length;

  const handleSelect = (localUser: string) => {
    onChange(localUser);
    setIsOpen(false);
    setQuery('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (totalNavigable > 0) {
        setHighlightIndex((prev) => (prev + 1) % totalNavigable);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (totalNavigable > 0) {
        setHighlightIndex((prev) => (prev - 1 + totalNavigable) % totalNavigable);
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hasAllRow = includeAllOption && !query.trim();
      if (hasAllRow && highlightIndex === 0) {
        handleSelect('all');
        return;
      }
      const optIdx = hasAllRow ? highlightIndex - 1 : highlightIndex;
      const target = filteredOptions[optIdx];
      if (target) {
        handleSelect(target.localUser);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setIsOpen(false);
    }
  };

  const hasAllRow = includeAllOption && !query.trim();
  const isAllSelected = includeAllOption && (value === 'all' || !value);

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        className={`w-full px-3 py-2 border border-border-hairline rounded-[var(--radius-md)] bg-surface text-xs text-left flex items-center justify-between gap-2 transition-colors focus:ring-2 focus:ring-brand-navy/25 focus:border-brand-navy outline-none ${
          disabled
            ? 'bg-surface-subtle text-ink-muted cursor-not-allowed'
            : 'text-ink-primary hover:border-slate-400 cursor-pointer'
        }`}
      >
        <span className="truncate font-medium">
          {isAllSelected ? (
            allLabel
          ) : selectedOption ? (
            <>
              <span className="font-semibold text-ink-primary">
                {selectedOption.fullName}
                {selectedOption.isFallback && (
                  <span
                    className="ml-0.5 text-amber-600 font-bold"
                    title="Tên fallback (không lấy từ core_people)"
                  >
                    (*)
                  </span>
                )}
              </span>{' '}
              <span className="font-mono text-[11px] text-ink-muted">({selectedOption.localUser})</span>
            </>
          ) : value ? (
            <span className="font-mono">{value}</span>
          ) : (
            <span className="text-ink-muted">{placeholder}</span>
          )}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          {showTypeTag && selectedOption && (
            <span
              className={`text-[10px] font-bold px-1.5 py-0.5 rounded-[var(--radius-sm)] border leading-none ${
                selectedOption.type === 'GC'
                  ? 'bg-status-studying-bg text-brand-navy border-status-studying-border'
                  : 'bg-surface-subtle text-ink-secondary border-border-hairline'
              }`}
            >
              {selectedOption.type}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 text-ink-muted transition-transform ${isOpen ? 'rotate-180' : ''}`}
          />
        </div>
      </button>

      {isOpen && !disabled && (
        <div className="absolute left-0 right-0 top-full mt-1 z-50 bg-surface border border-border-hairline rounded-[var(--radius-md)] shadow-(--shadow-overlay) overflow-hidden min-w-[260px]">
          <div className="p-2 border-b border-border-hairline bg-surface-subtle/60">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setHighlightIndex(0);
                }}
                onKeyDown={handleKeyDown}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-7 py-1.5 text-xs border border-border-hairline rounded-[var(--radius-sm)] bg-surface text-ink-primary focus:ring-2 focus:ring-brand-navy/25 focus:border-brand-navy outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setHighlightIndex(0);
                    inputRef.current?.focus();
                  }}
                  className="absolute right-1.5 top-1.5 p-0.5 text-ink-muted hover:text-ink-primary rounded cursor-pointer"
                  aria-label="Xóa từ khóa tìm kiếm"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto divide-y divide-border-hairline/40">
            {hasAllRow && (
              <button
                type="button"
                onClick={() => handleSelect('all')}
                className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  highlightIndex === 0
                    ? 'bg-status-studying-bg/70 text-brand-navy'
                    : isAllSelected
                    ? 'bg-surface-subtle font-semibold text-ink-primary'
                    : 'hover:bg-surface-subtle/60 text-ink-primary'
                }`}
              >
                <span className="font-semibold">{allLabel}</span>
                {isAllSelected && <Check className="w-3.5 h-3.5 text-brand-navy shrink-0" />}
              </button>
            )}

            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt, idx) => {
                const navIdx = hasAllRow ? idx + 1 : idx;
                const isSelected =
                  !isAllSelected &&
                  opt.localUser.toLowerCase().split('@')[0] ===
                    (value || '').toLowerCase().trim().split('@')[0];
                const isHighlighted = highlightIndex === navIdx;

                return (
                  <button
                    key={opt.localUser}
                    type="button"
                    onClick={() => handleSelect(opt.localUser)}
                    onMouseEnter={() => setHighlightIndex(navIdx)}
                    className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isHighlighted
                        ? 'bg-status-studying-bg/70'
                        : isSelected
                        ? 'bg-surface-subtle'
                        : 'hover:bg-surface-subtle/60'
                    }`}
                  >
                    <div className="min-w-0 truncate">
                      <span className={`font-semibold ${isSelected ? 'text-brand-navy' : 'text-ink-primary'}`}>
                        {opt.fullName}
                        {opt.isFallback && (
                          <span
                            className="ml-0.5 text-amber-600 font-bold"
                            title="Tên fallback (không lấy từ core_people)"
                          >
                            (*)
                          </span>
                        )}
                      </span>{' '}
                      <span className="font-mono text-[11px] text-ink-muted">({opt.localUser})</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {showTypeTag && (
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded-[var(--radius-sm)] border leading-none ${
                            opt.type === 'GC'
                              ? 'bg-status-studying-bg text-brand-navy border-status-studying-border'
                              : 'bg-surface-subtle text-ink-secondary border-border-hairline'
                          }`}
                        >
                          {opt.type}
                        </span>
                      )}
                      {isSelected && <Check className="w-3.5 h-3.5 text-brand-navy shrink-0" />}
                    </div>
                  </button>
                );
              })
            ) : (
              <div className="px-3 py-4 text-center text-xs text-ink-muted italic">
                Không tìm thấy giảng viên phù hợp.
              </div>
            )}
          </div>
          {hasFallbackOptions && (
            <div className="px-3 py-1.5 border-t border-border-hairline bg-surface-subtle/60 text-[10.5px] text-ink-muted">
              <span className="text-amber-600 font-bold">(*)</span> Tên fallback (chưa có đủ dữ liệu trong <code className="font-mono">core_people</code>)
            </div>
          )}
        </div>
      )}
    </div>
  );
};
