/**
 * Share dialog (React).
 *
 * Presentational: the host wires `anx.work.share.add`; this collects the target
 * (org/user/team/agent/asset-agent), access, AI access and optional region
 * (federation) and calls `onSubmit`.
 */
import { useEffect, useState } from 'react';
import { shareTargetOptions, type WorkShareTargetKind } from '@nexus/work-core';

export type ShareAccess = 'read' | 'comment' | 'write';
export type ShareAiAccess = 'none' | 'read' | 'read_write';

export interface ShareDraft {
  targetKind: 'task' | 'project' | 'note';
  targetId: string;
  target: { kind: WorkShareTargetKind; id: string; regionId?: string };
  access: ShareAccess;
  aiAccess: ShareAiAccess;
}

export interface ShareDialogProps {
  open: boolean;
  targetKind: 'task' | 'project' | 'note';
  targetId: string;
  submitting?: boolean;
  error?: string | null;
  onSubmit: (share: ShareDraft) => void;
  onClose: () => void;
}

const ACCESS: ReadonlyArray<{ value: ShareAccess; label: string }> = [
  { value: 'read', label: 'Can view' },
  { value: 'comment', label: 'Can comment' },
  { value: 'write', label: 'Can edit' },
];

const AI_ACCESS: ReadonlyArray<{ value: ShareAiAccess; label: string }> = [
  { value: 'none', label: 'No AI access' },
  { value: 'read', label: 'AI may read' },
  { value: 'read_write', label: 'AI may read and write' },
];

export function ShareDialog({
  open,
  targetKind,
  targetId,
  submitting,
  error,
  onSubmit,
  onClose,
}: ShareDialogProps) {
  const [kind, setKind] = useState<WorkShareTargetKind>('org');
  const [targetIdValue, setTargetIdValue] = useState('');
  const [access, setAccess] = useState<ShareAccess>('read');
  const [aiAccess, setAiAccess] = useState<ShareAiAccess>('none');
  const [regionId, setRegionId] = useState('');

  useEffect(() => {
    if (!open) return;
    setKind('org');
    setTargetIdValue('');
    setAccess('read');
    setAiAccess('none');
    setRegionId('');
  }, [open]);

  if (!open) return null;

  const canSubmit = !submitting && !!targetIdValue.trim();

  const submit = () => {
    if (!canSubmit) return;
    onSubmit({
      targetKind,
      targetId,
      target: {
        kind,
        id: targetIdValue.trim(),
        ...(regionId.trim() ? { regionId: regionId.trim() } : {}),
      },
      access,
      aiAccess,
    });
  };

  return (
    <div className="nexus-work-share-dialog" role="dialog" aria-modal="true" aria-label="Share">
      <div className="nexus-work-share-dialog__panel">
        <h3 className="nexus-work-share-dialog__title">Share this {targetKind}</h3>

        <label className="nexus-work-field">
          <span>Share with</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as WorkShareTargetKind)}>
            {shareTargetOptions().map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>

        <label className="nexus-work-field">
          <span>Target id</span>
          <input
            type="text"
            value={targetIdValue}
            onChange={(e) => setTargetIdValue(e.target.value)}
            placeholder="org / user / team / agent id"
          />
        </label>

        <label className="nexus-work-field">
          <span>Access</span>
          <select value={access} onChange={(e) => setAccess(e.target.value as ShareAccess)}>
            {ACCESS.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>
        </label>

        <label className="nexus-work-field">
          <span>AI access</span>
          <select value={aiAccess} onChange={(e) => setAiAccess(e.target.value as ShareAiAccess)}>
            {AI_ACCESS.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>
        </label>

        <label className="nexus-work-field">
          <span>Region (optional — federated share)</span>
          <input
            type="text"
            value={regionId}
            onChange={(e) => setRegionId(e.target.value)}
            placeholder="e.g. eu-west"
          />
        </label>
        {regionId.trim() ? (
          <p className="nexus-work-share-dialog__hint">
            This share is federated and stays pending until that region accepts it.
          </p>
        ) : null}

        {error ? <div className="nexus-work-share-dialog__error">{error}</div> : null}

        <div className="nexus-work-share-dialog__actions">
          <button type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button type="button" onClick={submit} disabled={!canSubmit}>
            {submitting ? 'Sharing…' : 'Share'}
          </button>
        </div>
      </div>
    </div>
  );
}
