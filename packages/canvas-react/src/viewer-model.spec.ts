import { describe, expect, it } from 'vitest';
import type { LoadedCanvas, NexusCanvasManifest } from '@nexus/canvas';
import {
  buildCanvasEditPrompt,
  canvasErrorSummary,
  canvasKindLabel,
  canvasPermissionRows,
  canvasRevision,
  canvasTitle,
} from './viewer-model.js';

const manifest: NexusCanvasManifest = {
  version: 1,
  name: 'Board',
  entry: 'index.html',
  permissions: {
    commands: { required: ['anx.crm.lead.list'], optional: ['anx.crm.lead.update'] },
    http: [{ origin: 'https://api.example.com', methods: ['GET'], reason: 'rates' }],
    clientEvents: [{ type: 'navigate', reason: 'open chat' }],
    libs: [{ name: 'Chart', url: 'https://cdn.example.com/chart.js' }],
    apps: {
      required: [{ clientId: 'xcamp', tools: ['all'], reason: 'rooms' }],
      optional: [{ clientId: 'crm-app', tools: ['anx.crm.*'], capabilities: ['lead'] }],
    },
  },
};

const markdown: LoadedCanvas = {
  kind: 'markdown',
  name: 'notes.canvas.md',
  content: '# hi',
  truncated: false,
  file: { fileId: 'f1', name: 'notes.canvas.md', revisionNo: 3, sha256: 'abc' },
};

const miniApp: LoadedCanvas = {
  kind: 'mini-app',
  name: 'Board',
  folderId: 'fold1',
  workspaceId: 'w1',
  manifest,
  fileIds: { 'manifest.json': 'm1' },
  html: '<main></main>',
  css: '',
  js: '',
  files: [],
  revisionNo: 7,
};

describe('canvasPermissionRows', () => {
  it('lists every declared capability with readable labels', () => {
    const rows = canvasPermissionRows(manifest);
    const byKey = Object.fromEntries(rows.map((row) => [row.key, row]));
    expect(byKey['commands.required'].values).toEqual(['anx.crm.lead.list']);
    expect(byKey.http.values[0]).toContain('api.example.com');
    expect(byKey['apps.required'].values[0]).toContain('tools: all');
    expect(byKey['apps.optional'].values[0]).toContain('anx.crm.*');
  });

  it('returns no rows for a manifest with no permissions', () => {
    expect(canvasPermissionRows({ version: 1, name: 'Empty' })).toEqual([]);
  });
});

describe('title/kind/revision/errors helpers', () => {
  it('derives display fields from either canvas kind', () => {
    expect(canvasTitle(markdown)).toBe('notes.canvas.md');
    expect(canvasTitle(miniApp)).toBe('Board');
    expect(canvasTitle(null, 'Canvas')).toBe('Canvas');
    expect(canvasKindLabel(markdown)).toBe('markdown');
    expect(canvasKindLabel(miniApp)).toBe('mini-app');
    expect(canvasRevision(markdown)).toBe(3);
    expect(canvasRevision(miniApp)).toBe(7);
    expect(canvasRevision(null)).toBe(0);
  });

  it('pluralises the error badge', () => {
    expect(canvasErrorSummary(0)).toBe('No errors');
    expect(canvasErrorSummary(1)).toBe('1 error');
    expect(canvasErrorSummary(4)).toBe('4 errors');
  });
});

describe('buildCanvasEditPrompt', () => {
  it('names the generic file commands for markdown', () => {
    const prompt = buildCanvasEditPrompt(markdown);
    expect(prompt).toContain('notes.canvas.md');
    expect(prompt).toContain('fileId: f1');
    expect(prompt).toContain('anx.storage.file.read-text');
    expect(prompt).toContain('anx.storage.file.apply-edits');
  });

  it('includes the mini-app entry, ids and declared commands', () => {
    const prompt = buildCanvasEditPrompt(miniApp);
    expect(prompt).toContain('index.html');
    expect(prompt).toContain('folderId: fold1');
    expect(prompt).toContain('workspaceId: w1');
    expect(prompt).toContain('anx.crm.lead.list');
    expect(prompt).toContain('anx.crm.lead.update');
  });
});
