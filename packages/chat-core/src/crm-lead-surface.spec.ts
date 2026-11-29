import { describe, expect, it, vi } from 'vitest';
import {
  buildCrmLeadSurfaceBinding,
  changedCrmLeadFields,
  type CrmLeadSurfaceSnapshot,
} from './crm-lead-surface.js';

const ok = (responseObject: unknown) => ({ responseCode: 200, responseObject });

function lead(overrides: Partial<CrmLeadSurfaceSnapshot> = {}): CrmLeadSurfaceSnapshot {
  return {
    leadId: 'lead-1',
    title: 'Acme renewal',
    summary: 'Warm intro',
    priority: 'normal',
    tags: ['renewal'],
    ...overrides,
  };
}

describe('changedCrmLeadFields', () => {
  it('returns only fields that differ', () => {
    const saved = lead();
    const draft = lead({ summary: 'Changed', tags: ['renewal', 'vip'] });
    expect(changedCrmLeadFields(saved, draft)).toEqual({
      summary: 'Changed',
      tags: ['renewal', 'vip'],
    });
  });

  it('treats equal arrays as unchanged', () => {
    expect(changedCrmLeadFields(lead(), lead())).toEqual({});
  });

  it('ignores non-editable fields', () => {
    const saved = lead({ status: 'open' });
    const draft = lead({ status: 'closed' });
    expect(changedCrmLeadFields(saved, draft)).toEqual({});
  });
});

describe('buildCrmLeadSurfaceBinding', () => {
  it('mirrors the update and get commands', () => {
    const binding = buildCrmLeadSurfaceBinding({
      leadId: 'lead-1',
      lead: lead(),
      sendCommand: vi.fn(),
    });
    expect(binding.id).toBe('crm-lead:lead-1');
    expect(binding.kind).toBe('crm-lead');
    expect(binding.tools.map((t) => t.name)).toEqual(['anx.crm.lead.update', 'anx.crm.lead.get']);
    expect(binding.context).toEqual({ leadId: 'lead-1' });
  });

  it('applies a live update without persisting and marks dirty', () => {
    const sendCommand = vi.fn();
    const onDraftChange = vi.fn();
    const binding = buildCrmLeadSurfaceBinding({
      leadId: 'lead-1',
      lead: lead(),
      sendCommand,
      onDraftChange,
    });
    expect(binding.dirty).toBe(false);
    const result = binding.apply('anx.crm.lead.update', { leadId: 'lead-1', summary: 'New summary' });
    expect(result).toMatchObject({ ok: true, live: true });
    expect(sendCommand).not.toHaveBeenCalled();
    expect(binding.dirty).toBe(true);
    expect(onDraftChange).toHaveBeenCalledWith(expect.objectContaining({ summary: 'New summary' }));
  });

  it('reads the live draft through the get command', () => {
    const binding = buildCrmLeadSurfaceBinding({
      leadId: 'lead-1',
      lead: lead(),
      sendCommand: vi.fn(),
    });
    binding.apply('anx.crm.lead.update', { leadId: 'lead-1', summary: 'Draft' });
    expect(binding.apply('anx.crm.lead.get', { leadId: 'lead-1' })).toMatchObject({
      ok: true,
      lead: expect.objectContaining({ summary: 'Draft' }),
    });
  });

  it('saves only the changed fields and resets the draft', async () => {
    const sendCommand = vi.fn().mockResolvedValue(ok({ lead: lead({ summary: 'Saved' }) }));
    const onSaved = vi.fn();
    const binding = buildCrmLeadSurfaceBinding({
      leadId: 'lead-1',
      lead: lead(),
      sendCommand,
      onSaved,
    });
    binding.apply('anx.crm.lead.update', { leadId: 'lead-1', summary: 'Saved' });
    const result = await binding.save!();
    expect(result).toEqual({ ok: true });
    expect(sendCommand).toHaveBeenCalledWith('anx.crm.lead.update', {
      leadId: 'lead-1',
      summary: 'Saved',
    });
    expect(binding.dirty).toBe(false);
    expect(onSaved).toHaveBeenCalled();
  });

  it('does not call the backend when nothing changed', async () => {
    const sendCommand = vi.fn();
    const binding = buildCrmLeadSurfaceBinding({
      leadId: 'lead-1',
      lead: lead(),
      sendCommand,
    });
    expect(await binding.save!()).toEqual({ ok: true, message: 'No changes to save.' });
    expect(sendCommand).not.toHaveBeenCalled();
  });

  it('surfaces a command error and keeps the draft dirty', async () => {
    const sendCommand = vi.fn().mockResolvedValue({
      responseCode: 400,
      errorObjects: [{ message: 'CRM_INVALID_PAYLOAD' }],
    });
    const binding = buildCrmLeadSurfaceBinding({
      leadId: 'lead-1',
      lead: lead(),
      sendCommand,
    });
    binding.apply('anx.crm.lead.update', { leadId: 'lead-1', summary: 'Bad' });
    expect(await binding.save!()).toEqual({ ok: false, message: 'CRM_INVALID_PAYLOAD' });
    expect(binding.dirty).toBe(true);
  });

  it('discards the draft back to the saved snapshot', () => {
    const binding = buildCrmLeadSurfaceBinding({
      leadId: 'lead-1',
      lead: lead(),
      sendCommand: vi.fn(),
    });
    binding.apply('anx.crm.lead.update', { leadId: 'lead-1', summary: 'Draft' });
    expect(binding.dirty).toBe(true);
    binding.discard!();
    expect(binding.dirty).toBe(false);
    expect(binding.apply('anx.crm.lead.get', { leadId: 'lead-1' })).toMatchObject({
      lead: expect.objectContaining({ summary: 'Warm intro' }),
    });
  });

  it('rejects unknown live tools', () => {
    const binding = buildCrmLeadSurfaceBinding({
      leadId: 'lead-1',
      lead: lead(),
      sendCommand: vi.fn(),
    });
    expect(binding.apply('anx.crm.lead.close', { leadId: 'lead-1' })).toMatchObject({ ok: false });
  });
});
