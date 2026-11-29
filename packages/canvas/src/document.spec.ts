import { describe, expect, it, vi } from 'vitest';
import { loadCanvasDocument, isCanvasRef } from './document.js';

function client(routes: Record<string, (payload: any) => unknown>) {
  return {
    send: vi.fn(async (command: string, payload?: Record<string, unknown>) => {
      const handler = routes[command];
      if (!handler) throw new Error(`unexpected command ${command}`);
      return handler(payload ?? {});
    }),
  };
}

const wrapped = (responseObject: unknown) => ({ ok: true, responseCode: 200, responseObject });
const failed = (code: string, message: string) => ({
  ok: false,
  responseCode: code === 'FORBIDDEN' ? 403 : 400,
  code,
  message,
});

describe('loadCanvasDocument', () => {
  it('loads a markdown canvas via read-text', async () => {
    const c = client({
      'anx.storage.file.read-text': () =>
        wrapped({ content: '# Hello', revisionNo: 4, sha256: 'abc', sizeBytes: 7, truncated: false }),
    });
    const doc = await loadCanvasDocument(c, { fileId: 'f1', name: 'note.canvas.md' });
    expect(doc.kind).toBe('markdown');
    if (doc.kind !== 'markdown') throw new Error('wrong kind');
    expect(doc.content).toBe('# Hello');
    expect(doc.file.revisionNo).toBe(4);
    expect(c.send).toHaveBeenCalledWith('anx.storage.file.read-text', { fileId: 'f1' });
  });

  it('loads a mini-app folder: manifest + entry + conventional css/js', async () => {
    const files = [
      { _id: 'm1', originalName: 'manifest.json' },
      { _id: 'h1', originalName: 'index.html' },
      { _id: 'c1', originalName: 'styles.css' },
      { _id: 'j1', originalName: 'app.js' },
    ];
    const manifest = { version: 1, name: 'Board', entry: 'index.html', permissions: {} };
    const c = client({
      'anx.storage.bucket.list-files': () => wrapped({ items: files }),
      'anx.storage.file.read-text': (p: any) => {
        if (p.fileId === 'm1') return wrapped({ content: JSON.stringify(manifest), revisionNo: 1 });
        if (p.fileId === 'h1') return wrapped({ content: '<main id="root"></main>', revisionNo: 2 });
        if (p.fileId === 'c1') return wrapped({ content: 'body{color:red}', revisionNo: 2 });
        if (p.fileId === 'j1') return wrapped({ content: 'console.log(1)', revisionNo: 3 });
        return wrapped({ content: '' });
      },
    });

    const doc = await loadCanvasDocument(c, { folderId: 'fold1', workspaceId: 'w1', name: 'board.canvas.md' });
    expect(doc.kind).toBe('mini-app');
    if (doc.kind !== 'mini-app') throw new Error('wrong kind');
    expect(doc.manifest.name).toBe('Board');
    expect(doc.html).toContain('id="root"');
    expect(doc.css).toContain('color:red');
    expect(doc.js).toContain('console.log');
    expect(doc.revisionNo).toBe(3);
  });

  it('throws a clear error for a folder without manifest.json', async () => {
    const c = client({
      'anx.storage.bucket.list-files': () => wrapped({ items: [{ _id: 'h1', originalName: 'index.html' }] }),
    });
    await expect(
      loadCanvasDocument(c, { folderId: 'fold1', workspaceId: 'w1' }),
    ).rejects.toThrow(/manifest\.json/);
  });

  it('surfaces a failed command', async () => {
    const c = client({
      'anx.storage.file.read-text': () => failed('FORBIDDEN', 'nope'),
    });
    await expect(loadCanvasDocument(c, { fileId: 'f1' })).rejects.toThrow('nope');
  });
});

describe('isCanvasRef', () => {
  it('detects a folder canvas and a .canvas.md file', () => {
    expect(isCanvasRef({ folderId: 'f' })).toBe(true);
    expect(isCanvasRef({ fileId: 'f', name: 'a.canvas.md' })).toBe(true);
    expect(isCanvasRef({ fileId: 'f', name: 'a.md' })).toBe(false);
  });
});
