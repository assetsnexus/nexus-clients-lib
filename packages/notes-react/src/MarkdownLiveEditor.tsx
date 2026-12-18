import { useMemo, useState } from 'react'
import { renderSafeMarkdown } from '@nexus/notes-core'

export interface MarkdownLiveEditorProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  rows?: number
  initialMode?: 'live' | 'source' | 'preview'
}

const MODES: Array<'live' | 'source' | 'preview'> = ['live', 'source', 'preview']

export function MarkdownLiveEditor({
  value,
  onChange,
  placeholder = '',
  disabled = false,
  rows = 12,
  initialMode = 'live',
}: MarkdownLiveEditorProps) {
  const [mode, setMode] = useState<'live' | 'source' | 'preview'>(initialMode)
  const html = useMemo(() => renderSafeMarkdown(value), [value])

  return (
    <div className={`md-live-editor${disabled ? ' md-live-editor--disabled' : ''}`}>
      <div className="md-live-editor__modes">
        {MODES.map((m) => (
          <button
            key={m}
            type="button"
            className={`md-live-editor__mode${mode === m ? ' active' : ''}`}
            disabled={disabled}
            onClick={() => setMode(m)}
          >
            {m === 'live' ? 'Live' : m === 'source' ? 'Source' : 'Preview'}
          </button>
        ))}
      </div>
      <div className={`md-live-editor__body md-live-editor__body--${mode}`}>
        {mode === 'source' || mode === 'live' ? (
          <textarea
            className="md-live-editor__source form-control"
            value={value}
            placeholder={placeholder}
            disabled={disabled}
            rows={rows}
            onChange={(e) => onChange(e.target.value)}
          />
        ) : null}
        {mode === 'preview' || mode === 'live' ? (
          <div className="md-live-editor__preview" dangerouslySetInnerHTML={{ __html: html }} />
        ) : null}
      </div>
    </div>
  )
}
