import React from 'react'
import type { ControlCatalog } from '@nexus/asset-control'

export type OperatorActionsProps = {
  catalog: ControlCatalog | null
  onInvoke: (actionId: string) => void
}

export function OperatorActions({ catalog, onInvoke }: OperatorActionsProps): React.ReactElement {
  const actions = catalog?.actions || []
  return (
    <div className="nac-actions">
      <h4>Actions</h4>
      {actions.length ? (
        <div className="nac-action-grid">
          {actions.map((action) => (
            <button key={action.id} type="button" className="nac-btn" onClick={() => onInvoke(action.id)}>
              {action.label || action.id}
            </button>
          ))}
        </div>
      ) : (
        <p className="nac-muted">No actions</p>
      )}
    </div>
  )
}
