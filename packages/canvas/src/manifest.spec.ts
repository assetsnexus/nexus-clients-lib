import { describe, expect, it } from 'vitest';
import {
  describeCanvasPermissions,
  isClientEventAllowed,
  isCommandAllowed,
  isHttpAllowed,
  parseCanvasManifest,
} from './manifest.js';

const valid = {
  version: 1,
  name: 'Ops board',
  description: 'Leads and tasks',
  entry: 'index.html',
  permissions: {
    commands: {
      required: ['anx.crm.lead.list'],
      optional: ['anx.storage.workspace.*'],
    },
    http: [
      { origin: 'https://api.example.com/v1', methods: ['get'], reason: 'Status' },
    ],
    clientEvents: [{ type: 'navigate', reason: 'Open a lead' }],
    libs: [{ url: 'https://cdn.jsdelivr.net/npm/chart.js@4/+esm', kind: 'script' }],
  },
};

describe('canvas manifest', () => {
  it('parses and normalizes a valid manifest', () => {
    const parsed = parseCanvasManifest(valid);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.manifest.name).toBe('Ops board');
    expect(parsed.manifest.permissions?.http?.[0]).toMatchObject({
      origin: 'https://api.example.com',
      methods: ['GET'],
    });
    expect(describeCanvasPermissions(parsed.manifest)).toMatchObject({
      requiredCommands: ['anx.crm.lead.list'],
      optionalCommands: ['anx.storage.workspace.*'],
      clientEvents: ['navigate'],
    });
  });

  it('rejects malformed known fields with field-named errors', () => {
    const parsed = parseCanvasManifest({
      version: 2,
      name: '',
      entry: '../escape.html',
      permissions: {
        commands: { required: ['not-a-command'], optional: ['anx.x.y'] },
        http: [{ origin: 'ftp://example.com' }],
      },
    });
    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    const text = parsed.errors.join('\n');
    expect(text).toContain('version must be 1');
    expect(text).toContain('name is required');
    expect(text).toContain('entry must be a relative path');
    expect(text).toContain('required[0]');
    expect(text).toContain('http[0].origin');
  });

  it('ignores unknown fields (forward compatible)', () => {
    const parsed = parseCanvasManifest({ ...valid, futureField: true });
    expect(parsed.ok).toBe(true);
  });

  it('enforces required and user-granted optional commands', () => {
    const parsed = parseCanvasManifest(valid);
    if (!parsed.ok) throw new Error('fixture invalid');
    expect(isCommandAllowed(parsed.manifest, 'anx.crm.lead.list')).toBe(true);
    expect(isCommandAllowed(parsed.manifest, 'anx.storage.workspace.list')).toBe(false);
    expect(
      isCommandAllowed(parsed.manifest, 'anx.storage.workspace.list', [
        'anx.storage.workspace.*',
      ]),
    ).toBe(true);
    expect(isCommandAllowed(parsed.manifest, 'anx.wallet.list')).toBe(false);
  });

  it('enforces the HTTP origin/method allowlist', () => {
    const parsed = parseCanvasManifest(valid);
    if (!parsed.ok) throw new Error('fixture invalid');
    expect(isHttpAllowed(parsed.manifest, 'https://api.example.com/status', 'get')).toBe(true);
    expect(isHttpAllowed(parsed.manifest, 'https://api.example.com/status', 'POST')).toBe(false);
    expect(isHttpAllowed(parsed.manifest, 'https://evil.example.com/status', 'GET')).toBe(false);
  });

  it('enforces client event declarations', () => {
    const parsed = parseCanvasManifest(valid);
    if (!parsed.ok) throw new Error('fixture invalid');
    expect(isClientEventAllowed(parsed.manifest, 'navigate')).toBe(true);
    expect(isClientEventAllowed(parsed.manifest, 'openFile')).toBe(false);
  });
});
