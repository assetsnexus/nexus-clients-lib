import { useMemo } from 'react'
import { diffWords } from '@nexus/notes-core'

export interface MarkdownWordDiffProps {
  oldText?: string
  newText?: string
}

export function MarkdownWordDiff({ oldText = '', newText = '' }: MarkdownWordDiffProps) {
  const parts = useMemo(() => diffWords(oldText || '', newText || ''), [oldText, newText])
  return (
    <pre className="md-word-diff">
      {parts.map((p, i) => (
        <span
          key={i}
          className={
            p.type === 'equal'
              ? 'md-word-diff__eq'
              : p.type === 'insert'
                ? 'md-word-diff__ins'
                : 'md-word-diff__del'
          }
        >
          {p.text}
        </span>
      ))}
    </pre>
  )
}
