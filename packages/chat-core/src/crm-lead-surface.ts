/**
 * CRM lead live surface (framework-free).
 *
 * The generic surface rail (`surface-binding.ts`) lets an open client view
 * mirror backend commands as page tools: applying a change updates the UI live
 * without persisting, and an explicit `surface_save` persists after the user
 * confirms. Canvas is one consumer; this is the CRM lead consumer.
 *
 * The agent sees the *same* command names as the backend rail
 * (`anx.crm.lead.update`, `anx.crm.lead.get`). The difference is only where the
 * change lands: the live surface mutates the open lead detail view, the backend
 * command writes immediately. `surfaceBindingContextNote()` teaches that
 * overlap, so the agent can choose.
 *
 * The binding is deliberately field-scoped: `save()` sends only the fields that
 * actually changed, so a live edit of `summary` never wholesale-replaces `tags`
 * or `metadata` (the region's `lead.update` replaces those bags).
 */

import type { SurfaceBinding, SurfaceToolSchema } from './surface-binding.js';

/** Editable lead fields the live surface mirrors. */
export const CRM_LEAD_EDITABLE_FIELDS = [
  'title',
  'summary',
  'priority',
  'expectedValue',
  'currency',
  'tags',
  'fitScore',
  'wave',
  'waveLabel',
  'primaryLanguage',
] as const;

export type CrmLeadEditableField = (typeof CRM_LEAD_EDITABLE_FIELDS)[number];

export type CrmLeadSurfaceSnapshot = {
  leadId: string;
  title?: string;
  summary?: string;
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  expectedValue?: number | null;
  currency?: string;
  tags?: string[];
  fitScore?: number | null;
  wave?: number | null;
  waveLabel?: string | null;
  primaryLanguage?: string | null;
  /** Any extra read-only fields the host wants to expose to the agent. */
  [key: string]: unknown;
};

export type CrmLeadSurfaceOptions = {
  leadId: string;
  /** The lead as currently loaded in the detail view. */
  lead: CrmLeadSurfaceSnapshot;
  /** Send a command through the host's rail (region command envelope). */
  sendCommand: (command: string, payload: Record<string, unknown>) => Promise<unknown>;
  /** Called whenever the live draft changes, so the UI can re-render. */
  onDraftChange?: (draft: CrmLeadSurfaceSnapshot) => void;
  /** Called after a successful save with the persisted lead payload. */
  onSaved?: (lead: unknown) => void;
};

const UPDATE_COMMAND = 'anx.crm.lead.update';
const GET_COMMAND = 'anx.crm.lead.get';

const EDITABLE_SET = new Set<string>(CRM_LEAD_EDITABLE_FIELDS);

/** Unwrap a region command envelope into its payload. */
function unwrap(result: unknown): { ok: boolean; payload: unknown; message?: string } {
  if (!result || typeof result !== 'object') return { ok: false, payload: null, message: 'empty response' };
  const rec = result as Record<string, unknown>;
  const code = Number(rec.responseCode ?? 200);
  if (Number.isFinite(code) && code >= 400) {
    const errors = rec.errorObjects;
    const first = Array.isArray(errors) && errors[0] && typeof errors[0] === 'object'
      ? (errors[0] as Record<string, unknown>)
      : null;
    const message =
      (typeof first?.message === 'string' && first.message) ||
      (typeof rec.message === 'string' && rec.message) ||
      `command failed (${code})`;
    return { ok: false, payload: null, message };
  }
  return { ok: true, payload: rec.responseObject ?? rec.data ?? rec };
}

/** Pick only the editable fields present in `args`. */
function pickEditable(args: Record<string, unknown>): Partial<CrmLeadSurfaceSnapshot> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(args)) {
    if (key === 'leadId' || key === 'metadata' || key === 'metadataMerge') continue;
    if (EDITABLE_SET.has(key)) out[key] = value;
  }
  return out as Partial<CrmLeadSurfaceSnapshot>;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    return a.every((value, index) => sameValue(value, b[index]));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const ak = Object.keys(a as Record<string, unknown>);
    const bk = Object.keys(b as Record<string, unknown>);
    if (ak.length !== bk.length) return false;
    return ak.every((key) =>
      sameValue((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    );
  }
  return false;
}

/** Fields whose draft value differs from the saved snapshot. */
export function changedCrmLeadFields(
  saved: CrmLeadSurfaceSnapshot,
  draft: CrmLeadSurfaceSnapshot,
): Partial<CrmLeadSurfaceSnapshot> {
  const changed: Record<string, unknown> = {};
  for (const field of CRM_LEAD_EDITABLE_FIELDS) {
    if (!sameValue(saved[field], draft[field])) changed[field] = draft[field];
  }
  return changed as Partial<CrmLeadSurfaceSnapshot>;
}

const UPDATE_SCHEMA: SurfaceToolSchema = {
  name: UPDATE_COMMAND,
  description:
    'Update the open CRM lead live (not persisted until surface_save). Field-scoped: ' +
    'only the fields you pass change. Lifecycle fields (status/closedReason) are not ' +
    'editable here — use the dedicated submit/engage/accept/decline/close commands.',
  parameters: {
    type: 'object',
    properties: {
      leadId: { type: 'string', description: 'The open lead id.' },
      title: { type: 'string' },
      summary: { type: 'string' },
      priority: { type: 'string', enum: ['low', 'normal', 'high', 'urgent'] },
      expectedValue: { type: ['number', 'null'] },
      currency: { type: 'string' },
      tags: { type: 'array', items: { type: 'string' } },
      fitScore: { type: ['number', 'null'] },
      wave: { type: ['number', 'null'] },
      waveLabel: { type: ['string', 'null'] },
      primaryLanguage: { type: ['string', 'null'] },
    },
    required: ['leadId'],
  },
};

const GET_SCHEMA: SurfaceToolSchema = {
  name: GET_COMMAND,
  description: 'Read the open CRM lead as currently shown in the detail view (live draft).',
  parameters: {
    type: 'object',
    properties: { leadId: { type: 'string' } },
    required: ['leadId'],
  },
};

/**
 * Build a `SurfaceBinding` for one open CRM lead detail view.
 *
 * Register it with `registerSurfaceBinding()` on mount and call the returned
 * cleanup on unmount. The host's chat page-tools source merges the binding's
 * mirrored tools via `buildSurfacePageTools()`.
 */
export function buildCrmLeadSurfaceBinding(options: CrmLeadSurfaceOptions): SurfaceBinding {
  const { leadId } = options;
  let saved: CrmLeadSurfaceSnapshot = { ...options.lead, leadId };
  let draft: CrmLeadSurfaceSnapshot = { ...saved };
  let saving = false;

  const emit = () => options.onDraftChange?.({ ...draft });

  const binding: SurfaceBinding = {
    id: `crm-lead:${leadId}`,
    kind: 'crm-lead',
    label: draft.title || 'CRM lead',
    tools: [UPDATE_SCHEMA, GET_SCHEMA],
    context: { leadId },
    get dirty() {
      return Object.keys(changedCrmLeadFields(saved, draft)).length > 0;
    },
    apply(name, args) {
      if (name === GET_COMMAND) {
        return { ok: true, lead: { ...draft } };
      }
      if (name !== UPDATE_COMMAND) {
        return { ok: false, error: `unsupported live tool: ${name}` };
      }
      const patch = pickEditable(args || {});
      draft = { ...draft, ...patch, leadId };
      emit();
      return { ok: true, live: true, lead: { ...draft } };
    },
    async save() {
      if (saving) return { ok: false, message: 'A save is already in progress.' };
      const changed = changedCrmLeadFields(saved, draft);
      if (Object.keys(changed).length === 0) {
        return { ok: true, message: 'No changes to save.' };
      }
      saving = true;
      try {
        const result = await options.sendCommand(UPDATE_COMMAND, { leadId, ...changed });
        const { ok, payload, message } = unwrap(result);
        if (!ok) return { ok: false, message: message || 'Could not save the lead.' };
        const lead =
          payload && typeof payload === 'object' && 'lead' in (payload as Record<string, unknown>)
            ? (payload as Record<string, unknown>).lead
            : payload;
        if (lead && typeof lead === 'object') {
          saved = { ...(lead as CrmLeadSurfaceSnapshot), leadId };
          draft = { ...saved };
          emit();
        } else {
          saved = { ...draft };
        }
        options.onSaved?.(lead);
        return { ok: true };
      } catch (error) {
        return {
          ok: false,
          message: error instanceof Error ? error.message : 'Could not save the lead.',
        };
      } finally {
        saving = false;
      }
    },
    discard() {
      draft = { ...saved };
      emit();
    },
  };

  return binding;
}
