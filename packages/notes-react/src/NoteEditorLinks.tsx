import type { NoteLink } from '@nexus/notes-core'

export interface NoteEditorLinksProps {
  links: NoteLink[]
  onOpen: (link: NoteLink) => void
}

export function NoteEditorLinks({ links, onOpen }: NoteEditorLinksProps) {
  return (
    <div className="note-drawer__links px-3 pb-2">
      <div className="small text-muted mb-1">Links</div>
      {links.map((l, i) => (
        <a
          key={i}
          href="#"
          className="d-block small"
          onClick={(e) => {
            e.preventDefault()
            onOpen(l)
          }}
        >
          {l.label || `${l.entityType}:${l.entityId}`}
        </a>
      ))}
    </div>
  )
}
