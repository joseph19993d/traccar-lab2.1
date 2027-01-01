import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface SearchableSelectOption {
  value: string;
  label: string;
  sublabel?: string;
  searchText?: string;
}

interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyOptionLabel?: string;
  pageSize?: number;
  compact?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  searchPlaceholder?: string;
}

const normalize = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  options,
  value,
  onChange,
  placeholder = 'Seleccionar...',
  emptyOptionLabel,
  pageSize = 10,
  compact = false,
  disabled = false,
  ariaLabel,
  className = '',
  searchPlaceholder = 'Buscar...',
}) => {
  const safePageSize = Math.max(5, pageSize || 10);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [visibleCount, setVisibleCount] = useState(safePageSize);
  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    width: number;
    maxListHeight: number;
  } | null>(null);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selectedOption = useMemo(
    () => (value !== '' ? options.find((o) => o.value === value) ?? null : null),
    [options, value]
  );

  const normalizedQuery = useMemo(() => normalize(query.trim()), [query]);

  const filteredOptions = useMemo(() => {
    if (!normalizedQuery) return options;
    return options.filter((o) => {
      const haystack = normalize(
        `${o.label} ${o.sublabel ?? ''} ${o.searchText ?? ''}`
      );
      return haystack.includes(normalizedQuery);
    });
  }, [options, normalizedQuery]);

  const showEmptyOption = useMemo(() => {
    if (!emptyOptionLabel) return false;
    if (!normalizedQuery) return true;
    return normalize(emptyOptionLabel).includes(normalizedQuery);
  }, [emptyOptionLabel, normalizedQuery]);

  const displayedOptions = useMemo(
    () => filteredOptions.slice(0, visibleCount),
    [filteredOptions, visibleCount]
  );

  const remaining = Math.max(0, filteredOptions.length - displayedOptions.length);

  const computeCoords = () => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const desiredWidth = Math.min(Math.max(rect.width, 250), Math.min(380, vw - 16));
    const left = Math.max(8, Math.min(rect.left, vw - desiredWidth - 8));
    const spaceBelow = vh - rect.bottom - 10;
    const spaceAbove = rect.top - 10;
    const flipUp = spaceBelow < 260 && spaceAbove > spaceBelow;
    const available = Math.max(180, (flipUp ? spaceAbove : spaceBelow) - 86);
    setCoords(
      flipUp
        ? {
            bottom: vh - rect.top + 4,
            left,
            width: desiredWidth,
            maxListHeight: Math.min(260, available),
          }
        : {
            top: rect.bottom + 4,
            left,
            width: desiredWidth,
            maxListHeight: Math.min(260, available),
          }
    );
  };

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setVisibleCount(safePageSize);
    computeCoords();
    const raf = window.requestAnimationFrame(() => {
      searchRef.current?.focus();
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    };
    const onScrollOrResize = (e: Event) => {
      if (e.target && popoverRef.current?.contains(e.target as Node)) return;
      computeCoords();
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('mousedown', onMouseDown);
    window.addEventListener('scroll', onScrollOrResize, true);
    window.addEventListener('resize', onScrollOrResize);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [open, safePageSize]);

  useEffect(() => {
    setVisibleCount(safePageSize);
  }, [normalizedQuery, safePageSize]);

  const handleSelect = (val: string) => {
    onChange(val);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const displayText = selectedOption
    ? selectedOption.label
    : value === '' && emptyOptionLabel
    ? emptyOptionLabel
    : placeholder;

  const isPlaceholder = !selectedOption && !(value === '' && emptyOptionLabel);
  const canClear = Boolean(emptyOptionLabel && value !== '' && !disabled);

  return (
    <div className={`searchable-select ${compact ? 'compact' : ''} ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel || placeholder}
        aria-expanded={open}
        aria-haspopup="listbox"
        className={`ss-trigger ${compact ? 'compact' : ''} ${open ? 'open' : ''}`}
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        title={
          selectedOption?.sublabel
            ? `${selectedOption.label} — ${selectedOption.sublabel}`
            : displayText
        }
      >
        <span className={`ss-trigger-label ${isPlaceholder ? 'placeholder' : ''}`}>
          {displayText}
        </span>
        <span className="ss-trigger-icons">
          {canClear && (
            <span
              role="button"
              tabIndex={-1}
              className="ss-clear-btn"
              title="Limpiar selección"
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
              }}
            >
              <X size={compact ? 11 : 13} />
            </span>
          )}
          <ChevronDown
            size={compact ? 13 : 15}
            className={`ss-chevron ${open ? 'rotated' : ''}`}
          />
        </span>
      </button>

      {open &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            className="ss-popover"
            role="listbox"
            style={{
              top: coords.top,
              bottom: coords.bottom,
              left: coords.left,
              width: coords.width,
            }}
          >
            <div className="ss-search-wrap">
              <Search size={13} className="ss-search-icon" />
              <input
                ref={searchRef}
                type="text"
                className="ss-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (displayedOptions.length === 1) {
                      handleSelect(displayedOptions[0].value);
                    } else if (displayedOptions.length === 0 && showEmptyOption) {
                      handleSelect('');
                    }
                  }
                }}
                placeholder={searchPlaceholder}
              />
              {query && (
                <button
                  type="button"
                  className="ss-search-clear"
                  onClick={() => setQuery('')}
                  title="Borrar búsqueda"
                >
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="ss-meta">
              <span>
                Mostrando {displayedOptions.length} de {filteredOptions.length}
                {options.length !== filteredOptions.length ? ` (total ${options.length})` : ''}
              </span>
              {safePageSize && <span>Tanda: {safePageSize}</span>}
            </div>

            <div className="ss-list" style={{ maxHeight: coords.maxListHeight }}>
              {showEmptyOption && (
                <button
                  type="button"
                  role="option"
                  aria-selected={value === ''}
                  className={`ss-option ${value === '' ? 'selected' : ''}`}
                  onClick={() => handleSelect('')}
                >
                  <span className="ss-option-main">
                    <span className="ss-option-label">{emptyOptionLabel}</span>
                  </span>
                  {value === '' && <Check size={13} className="ss-check" />}
                </button>
              )}

              {displayedOptions.map((opt) => {
                const selected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    className={`ss-option ${selected ? 'selected' : ''}`}
                    onClick={() => handleSelect(opt.value)}
                  >
                    <span className="ss-option-main">
                      <span className="ss-option-label">{opt.label}</span>
                      {opt.sublabel && (
                        <span className="ss-option-sub">{opt.sublabel}</span>
                      )}
                    </span>
                    {selected && <Check size={13} className="ss-check" />}
                  </button>
                );
              })}

              {!showEmptyOption && displayedOptions.length === 0 && (
                <div className="ss-empty">
                  Sin coincidencias para &ldquo;{query.trim()}&rdquo;
                </div>
              )}

              {remaining > 0 && (
                <button
                  type="button"
                  className="ss-load-more"
                  onClick={() => setVisibleCount((prev) => prev + safePageSize)}
                >
                  Mostrar {Math.min(safePageSize, remaining)} más ({remaining} restantes)
                </button>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
