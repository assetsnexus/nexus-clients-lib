/**
 * Work request queue (React).
 *
 * Presentational: asset agents and external agents request to create a
 * project/task or link a task to a project; the owner approves or rejects. The
 * host fetches `anx.work.request.list` and wires the actions.
 */
export interface WorkRequestRow {
  id: string;
  kind: string;
  requesterLabel?: string;
  note?: string;
  payload?: Record<string, unknown>;
}

export interface WorkRequestQueueProps {
  requests: WorkRequestRow[];
  onApprove?: (id: string) => void;
  onReject?: (id: string, note?: string) => void;
  emptyLabel?: string;
}

function payloadPreview(payload?: Record<string, unknown>): string {
  if (!payload) return '—';
  const keys = Object.keys(payload);
  return keys.length
    ? keys.map((k) => `${k}: ${String(payload[k]).slice(0, 40)}`).join(', ')
    : '—';
}

export function WorkRequestQueue({
  requests,
  onApprove,
  onReject,
  emptyLabel,
}: WorkRequestQueueProps) {
  if (!requests.length) {
    return (
      <div className="nexus-work-request-queue nexus-work-request-queue--empty">
        {emptyLabel ?? 'No pending requests'}
      </div>
    );
  }
  return (
    <ul className="nexus-work-request-queue">
      {requests.map((r) => (
        <li key={r.id} className="nexus-work-request-queue__row">
          <span className="nexus-work-request-queue__kind">{r.kind}</span>
          <span className="nexus-work-request-queue__requester">{r.requesterLabel || '—'}</span>
          <span className="nexus-work-request-queue__payload">{payloadPreview(r.payload)}</span>
          <span className="nexus-work-request-queue__note">{r.note || '—'}</span>
          <span className="nexus-work-request-queue__actions">
            {onApprove ? (
              <button type="button" onClick={() => onApprove(r.id)}>
                Approve
              </button>
            ) : null}
            {onReject ? (
              <button type="button" onClick={() => onReject(r.id)}>
                Reject
              </button>
            ) : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
