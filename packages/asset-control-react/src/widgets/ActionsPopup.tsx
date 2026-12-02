import React from 'react'
import type { ControlCatalog } from '@nexus/asset-control'

export type ActionsPopupProps = {
  catalog: ControlCatalog | null
  onInvoke: (actionId: string) => void
  onClose: () => void
}

export function ActionsPopup({ catalog, onInvoke, onClose }: ActionsPopupProps): React.ReactElement {
  const actions = catalog?.actions || []
  return (
    <div className="nac-popup nac-popup-actions">
      <header className="nac-popup-bar">
        <strong>Actions</strong>
        <span className="nac-spacer" />
        <button type="button" className="nac-hud-btn" onClick={onClose}>
          Close
        </button>
      </header>
      <div className="nac-popup-body">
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
    </div>
  )
}
