import { describe, expect, it, beforeEach, vi } from 'vitest';
import {
  SURFACE_SAVE_TOOL,
  buildSurfacePageTools,
  clearSurfaceBinding,
  listSurfaceBindings,
  registerSurfaceBinding,
  resetSurfaceBindingsForTests,
  subscribeSurfaceBindings,
  surfaceBindingContextNote,
  updateSurfaceBinding,
  type SurfaceBinding,
} from './surface-binding.js';

function binding(overrides: Partial<SurfaceBinding> = {}): SurfaceBinding {
  return {
    id: 'canvas:1',
    kind: 'canvas',
    label: 'Ops board',
    tools: [{ name: 'anx.storage.file.apply-edits', parameters: { type: 'object' } }],
    apply: vi.fn(),
    context: { fileId: 'f1' },
    ...overrides,
  };
}

describe('surface binding registry', () => {
  beforeEach(() => resetSurfaceBindingsForTests());

  it('registers, updates and clears a surface (notifying listeners)', () => {
    const listener = vi.fn();
    subscribeSurfaceBindings(listener);
    const off = registerSurfaceBinding(binding());
    expect(listSurfaceBindings()).toHaveLength(1);
    expect(listener).toHaveBeenCalledTimes(1);

    updateSurfaceBinding('canvas:1', { dirty: true });
    expect(listSurfaceBindings()[0].dirty).toBe(true);

    off();
    expect(listSurfaceBindings()).toHaveLength(0);
    clearSurfaceBinding('canvas:1'); // idempotent
  });

  it('describes the live surface for the agent', () => {
    registerSurfaceBinding(binding({ save: vi.fn().mockResolvedValue({ ok: true }) }));
    const note = surfaceBindingContextNote();
    expect(note).toContain('Open client surface');
    expect(note).toContain('Ops board');
    expect(note).toContain('anx.storage.file.apply-edits');
    expect(note).toContain('surface_save');
    expect(note).toContain('fileId=f1');
  });
});

describe('surface page tools', () => {
  beforeEach(() => resetSurfaceBindingsForTests());

  it('mirrors the command name and applies live without persisting', async () => {
    const apply = vi.fn();
    registerSurfaceBinding(binding({ apply }));
    const source = buildSurfacePageTools();
    expect(source.canExecute('anx.storage.file.apply-edits')).toBe(true);
    const args = { start: 0, end: 0, content: 'x' };
    const result = await source.execute('anx.storage.file.apply-edits', args);
    expect(apply).toHaveBeenCalledWith('anx.storage.file.apply-edits', args);
    expect(result).toMatchObject({ ok: true, live: true, persisted: false });
  });

  it('asks for confirmation before saving and persists on confirm', async () => {
    const save = vi.fn().mockResolvedValue({ ok: true });
    registerSurfaceBinding(binding({ save, dirty: true }));
    const confirmSave = vi.fn().mockResolvedValue(false);
    const source = buildSurfacePageTools({ confirmSave });

    const declined = await source.execute(SURFACE_SAVE_TOOL, {});
    expect(confirmSave).toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
    expect(declined).toMatchObject({ ok: false });

    confirmSave.mockResolvedValue(true);
    await source.execute(SURFACE_SAVE_TOOL, {});
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('returns no surface when the tool is not mirrored', async () => {
    const source = buildSurfacePageTools();
    expect(source.canExecute('anx.crm.lead.update')).toBe(false);
    expect(await source.execute('anx.crm.lead.update', {})).toMatchObject({ ok: false });
  });

  it('passes read-tool result data back to the agent', async () => {
    const apply = vi.fn().mockResolvedValue({ count: 2, errors: [{ message: 'boom' }] });
    registerSurfaceBinding(binding({ apply }));
    const source = buildSurfacePageTools();
    const result: any = await source.execute('anx.storage.file.apply-edits', {});
    expect(result).toMatchObject({ ok: true, live: true, persisted: false });
    expect(result.data).toEqual({ count: 2, errors: [{ message: 'boom' }] });
  });

  it('lists open surfaces', async () => {
    registerSurfaceBinding(binding());
    const source = buildSurfacePageTools();
    const result: any = await source.execute('surface_list', {});
    expect(result.surfaces[0]).toMatchObject({ id: 'canvas:1', kind: 'canvas', label: 'Ops board' });
  });
});
