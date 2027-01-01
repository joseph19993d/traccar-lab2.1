import React from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

interface PaginationBarProps {
  totalItems: number;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (size: number) => void;
  compact?: boolean;
  itemLabel?: string;
  pageSizeOptions?: number[];
}

const DEFAULT_SIZES = [5, 10, 15, 20, 25, 50, 100];

export const PaginationBar: React.FC<PaginationBarProps> = ({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  compact = false,
  itemLabel = 'elementos',
  pageSizeOptions = DEFAULT_SIZES,
}) => {
  if (totalItems <= 0) return null;

  const safeSize = Math.max(1, pageSize || 10);
  const totalPages = Math.max(1, Math.ceil(totalItems / safeSize));
  const currentPage = Math.max(1, Math.min(page, totalPages));
  const startIdx = (currentPage - 1) * safeSize + 1;
  const endIdx = Math.min(totalItems, currentPage * safeSize);

  const normalizedSizeOptions = pageSizeOptions.includes(safeSize)
    ? pageSizeOptions
    : [...pageSizeOptions, safeSize].sort((a, b) => a - b);

  return (
    <div className={`pagination-bar ${compact ? 'compact' : ''}`}>
      <span className="pg-info">
        {compact
          ? `${startIdx}–${endIdx} / ${totalItems}`
          : `Mostrando ${startIdx}–${endIdx} de ${totalItems} ${itemLabel}`}
      </span>

      <div className="pg-controls">
        <button
          type="button"
          className="pg-btn"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(1)}
          title="Primera página"
          aria-label="Primera página"
        >
          <ChevronsLeft size={13} />
        </button>
        <button
          type="button"
          className="pg-btn"
          disabled={currentPage <= 1}
          onClick={() => onPageChange(currentPage - 1)}
          title="Anterior"
          aria-label="Página anterior"
        >
          <ChevronLeft size={13} />
        </button>
        <span className="pg-page-indicator">
          {compact ? `${currentPage}/${totalPages}` : `Pág. ${currentPage} / ${totalPages}`}
        </span>
        <button
          type="button"
          className="pg-btn"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(currentPage + 1)}
          title="Siguiente"
          aria-label="Página siguiente"
        >
          <ChevronRight size={13} />
        </button>
        <button
          type="button"
          className="pg-btn"
          disabled={currentPage >= totalPages}
          onClick={() => onPageChange(totalPages)}
          title="Última página"
          aria-label="Última página"
        >
          <ChevronsRight size={13} />
        </button>

        {onPageSizeChange && (
          <select
            className="pg-size"
            value={safeSize}
            aria-label="Elementos por página"
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value));
              onPageChange(1);
            }}
          >
            {normalizedSizeOptions.map((n) => (
              <option key={n} value={n}>
                {n} / pág
              </option>
            ))}
          </select>
        )}
      </div>
    </div>
  );
};
