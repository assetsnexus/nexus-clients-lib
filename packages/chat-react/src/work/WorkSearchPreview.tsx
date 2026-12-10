/**
 * Search + preview (React, email-style master-detail).
 *
 * Presentational: the host runs `anx.tasks.search` / `anx.notes.search` for the
 * left list and `anx.tasks.get` / `anx.notes.get` for the right preview (both
 * RBAC-gated). This renders the two-pane layout.
 */
import type { ReactNode } from 'react';

export interface WorkSearchResultRow {
  id: string;
  kind: 'task' | 'note';
  title: string;
  snippet?: string;
  status?: string;
  priority?: string;
  updatedAt?: string;
}

export interface WorkSearchPreviewProps {
  results: WorkSearchResultRow[];
  selectedId?: string | null;
  preview?: ReactNode | null;
  query?: string;
  loading?: boolean;
  onQueryChange?: (q: string) => void;
  onSelect?: (id: string) => void;
  emptyLabel?: string;
  previewEmptyLabel?: string;
}

export function WorkSearchPreview({
  results,
  selectedId,
  preview,
  query,
  loading,
  onQueryChange,
  onSelect,
  emptyLabel,
  previewEmptyLabel,
}: WorkSearchPreviewProps) {
  return (
    <div className="nexus-work-search-preview">
      <div className="nexus-work-search-preview__list">
        <input
          className="nexus-work-search-preview__input"
          type="search"
          value={query ?? ''}
          placeholder="Search…"
          onChange={(e) => onQueryChange?.(e.target.value)}
        />
        {loading ? (
          <div className="nexus-work-search-preview__loading">Loading…</div>
        ) : results.length === 0 ? (
          <div className="nexus-work-search-preview__empty">{emptyLabel ?? 'No results'}</div>
        ) : (
          <ul>
            {results.map((r) => (
              <li
                key={r.id}
                className={`nexus-work-search-preview__row${r.id === selectedId ? ' nexus-work-search-preview__row--active' : ''}`}
                onClick={() => onSelect?.(r.id)}
              >
                <div className="nexus-work-search-preview__row-title">{r.title}</div>
                {r.snippet ? (
                  <div className="nexus-work-search-preview__row-snippet">{r.snippet}</div>
                ) : null}
                <div className="nexus-work-search-preview__row-meta">
                  <span className="nexus-work-search-preview__kind">{r.kind}</span>
                  {r.status ? <span>{r.status}</span> : null}
                  {r.priority ? <span>{r.priority}</span> : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="nexus-work-search-preview__preview">
        {preview ?? (
          <div className="nexus-work-search-preview__preview-empty">
            {previewEmptyLabel ?? 'Select an item to preview'}
          </div>
        )}
      </div>
    </div>
  );
}
