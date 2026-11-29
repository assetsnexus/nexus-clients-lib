/**
 * Live client surfaces (framework-free).
 *
 * A "surface" is an open client view that mirrors backend objects — a canvas,
 * a CRM lead, an OAuth-app screen. The agent gets page tools whose names and
 * schemas match the backend commands, but calling them through the surface
 * applies changes **live in the UI without persisting**. An explicit
 * `surface_save` tool persists after the user confirms.
 *
 * This is the generic overlap between page tools and backend tools: the client
 * decides which commands it can mirror; the agent can choose to edit live
 * (client) or persist directly (backend), and is told that both refer to the
 * same object.
 */

export type SurfaceToolSchema = {
  name: string;
  description?: string;
  parameters?: {
    type?: string;
    properties?: Record<string, unknown>;
    required?: string[];
  };
};

export type SurfaceSaveResult = { ok: boolean; message?: string };

export type SurfaceBinding = {
  id: string;
  /** `canvas` | `crm-lead` | `page` | any app-specific kind. */
  kind: string;
  /** Human label used in tool descriptions and the save prompt. */
  label: string;
  /** Backend command schemas this surface mirrors (identical tool names). */
  tools: SurfaceToolSchema[];
  /**
   * Apply a mirrored command live; never persists. Return the command's result
   * payload so read tools (errors, manifest, file text) can answer the agent;
   * writes may return nothing.
   */
  apply: (name: string, args: Record<string, unknown>) => unknown | Promise<unknown>;
  /** Persist pending live changes (called by `surface_save` after confirmation). */
  save?: () => Promise<SurfaceSaveResult>;
  /** Drop live changes. */
  discard?: () => void;
  /** Stable ids the agent should use with backend tools (canvas id, lead id…). */
  context?: Record<string, unknown>;
  /** Whether live changes are waiting to be saved. */
  dirty?: boolean;
};

export const SURFACE_SAVE_TOOL = 'surface_save';
export const SURFACE_DISCARD_TOOL = 'surface_discard';
export const SURFACE_LIST_TOOL = 'surface_list';

const bindings = new Map<string, SurfaceBinding>();
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      // A listener must never break the surface registry.
    }
  }
}

/** Register a live surface; returns an unregister function. */
export function registerSurfaceBinding(binding: SurfaceBinding): () => void {
  bindings.set(binding.id, binding);
  emit();
  return () => clearSurfaceBinding(binding.id);
}

export function updateSurfaceBinding(id: string, patch: Partial<SurfaceBinding>): void {
  const existing = bindings.get(id);
  if (!existing) return;
  bindings.set(id, { ...existing, ...patch, id });
  emit();
}

export function clearSurfaceBinding(id: string): void {
  if (bindings.delete(id)) emit();
}

export function listSurfaceBindings(): SurfaceBinding[] {
  return [...bindings.values()];
}

export function getSurfaceBinding(id: string): SurfaceBinding | undefined {
  return bindings.get(id);
}

export function subscribeSurfaceBindings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Test-only reset. */
export function resetSurfaceBindingsForTests(): void {
  bindings.clear();
  listeners.clear();
}

/**
 * Prompt context so the agent understands that the page tools it just saw are
 * the *same* object as the backend commands, but live (not yet persisted).
 */
export function surfaceBindingContextNote(list = listSurfaceBindings()): string {
  if (!list.length) return '';
  const lines: string[] = [];
  for (const binding of list) {
    const tools = binding.tools.map((tool) => tool.name).join(', ');
    const ids = binding.context
      ? Object.entries(binding.context)
          .filter(([, value]) => value !== undefined && value !== null)
          .map(([key, value]) => `${key}=${String(value)}`)
          .join(', ')
      : '';
    lines.push(
      `- ${binding.kind} "${binding.label}"${ids ? ` (${ids})` : ''}: ${tools || 'no tools'}.` +
        ' Calls update the open client live but are NOT persisted.' +
        (binding.save ? ` Call ${SURFACE_SAVE_TOOL} (asks the user) to save.` : ''),
    );
  }
  return [
    '## Open client surface(s)',
    'These page tools mirror the same objects as the backend commands. Use them for',
    'live previews; use the backend commands when the change must be saved without UI',
    'confirmation. The tools share names/schemas on purpose.',
    ...lines,
  ].join('\n');
}

export type SurfacePageToolSource = {
  schemas(): SurfaceToolSchema[];
  canExecute(name: string): boolean;
  execute(
    name: string,
    args: Record<string, unknown>,
    context?: Record<string, unknown>,
  ): Promise<unknown>;
};

/**
 * Build a page-tools source from the registered surfaces. The host supplies the
 * save confirmation (a user prompt); the surface persists on confirm.
 */
export function buildSurfacePageTools(options: {
  bindings?: () => SurfaceBinding[];
  confirmSave?: (binding: SurfaceBinding) => Promise<boolean> | boolean;
} = {}): SurfacePageToolSource {
  const getBindings = options.bindings ?? listSurfaceBindings;
  const findForTool = (name: string) => getBindings().find((b) => b.tools.some((t) => t.name === name));

  return {
    schemas() {
      const list = getBindings();
      const byName = new Map<string, SurfaceToolSchema>();
      for (const binding of list) {
        for (const tool of binding.tools) {
          // Tell the model these mirrored tools are live and not persisted, so it
          // can choose live editing vs the backend command. Never override a tool
          // already contributed by another surface.
          if (byName.has(tool.name)) continue;
          byName.set(tool.name, {
            ...tool,
            description:
              `[LIVE surface: ${binding.label}] ${tool.description ?? ''}`.trim() +
              ' Applies to the open client immediately but is NOT persisted; call surface_save to persist.',
          });
        }
      }
      if (list.some((b) => b.save)) {
        byName.set(SURFACE_SAVE_TOOL, {
          name: SURFACE_SAVE_TOOL,
          description:
            'Persist the live changes on the open client surface. Only call after the user agrees; it shows a confirmation prompt.',
          parameters: {
            type: 'object',
            properties: { surfaceId: { type: 'string', description: 'Surface id when several are open' } },
            required: [],
          },
        });
      }
      if (list.some((b) => b.discard)) {
        byName.set(SURFACE_DISCARD_TOOL, {
          name: SURFACE_DISCARD_TOOL,
          description: 'Discard unsaved live changes on the open client surface.',
          parameters: {
            type: 'object',
            properties: { surfaceId: { type: 'string' } },
            required: [],
          },
        });
      }
      byName.set(SURFACE_LIST_TOOL, {
        name: SURFACE_LIST_TOOL,
        description: 'List the live client surfaces currently open and the tools they mirror.',
        parameters: { type: 'object', properties: {}, required: [] },
      });
      return [...byName.values()];
    },
    canExecute(name) {
      if (name === SURFACE_LIST_TOOL) return true;
      if (name === SURFACE_SAVE_TOOL) return getBindings().some((b) => !!b.save);
      if (name === SURFACE_DISCARD_TOOL) return getBindings().some((b) => !!b.discard);
      return Boolean(findForTool(name));
    },
    async execute(name, args) {
      const list = getBindings();
      if (name === SURFACE_LIST_TOOL) {
        return {
          ok: true,
          surfaces: list.map((b) => ({
            id: b.id,
            kind: b.kind,
            label: b.label,
            dirty: b.dirty ?? false,
            tools: b.tools.map((t) => t.name),
            context: b.context ?? {},
          })),
        };
      }
      const targetId = typeof args.surfaceId === 'string' ? args.surfaceId : '';
      const pick = () => (targetId ? list.find((b) => b.id === targetId) : list.find((b) => b.dirty) ?? list[0]);
      if (name === SURFACE_SAVE_TOOL) {
        const binding = pick();
        if (!binding?.save) return { ok: false, message: 'No open surface can be saved' };
        if (options.confirmSave) {
          const confirmed = await options.confirmSave(binding);
          if (!confirmed) return { ok: false, message: 'The user declined to save' };
        }
        return binding.save();
      }
      if (name === SURFACE_DISCARD_TOOL) {
        const binding = pick();
        if (!binding?.discard) return { ok: false, message: 'No open surface can be discarded' };
        binding.discard();
        return { ok: true };
      }
      const binding = findForTool(name);
      if (!binding) return { ok: false, message: `No live surface mirrors ${name}` };
      const data = await binding.apply(name, args);
      return {
        ok: true,
        live: true,
        persisted: false,
        surfaceId: binding.id,
        ...(data !== undefined ? { data } : {}),
      };
    },
  };
}
