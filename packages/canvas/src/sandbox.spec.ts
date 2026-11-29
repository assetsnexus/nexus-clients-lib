import { describe, expect, it } from 'vitest';
import { parseCanvasManifest } from './manifest.js';
import { buildCanvasCsp, buildCanvasSrcdoc } from './sandbox.js';

const parsed = parseCanvasManifest({
  version: 1,
  name: 'Ops',
  permissions: {
    libs: [{ url: 'https://cdn.jsdelivr.net/npm/chart.js@4/+esm', kind: 'script' }],
  },
});
if (!parsed.ok) throw new Error('fixture invalid');
const manifest = parsed.manifest;

describe('canvas sandbox', () => {
  it('denies all network and only allows declared lib origins', () => {
    const csp = buildCanvasCsp(manifest);
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("connect-src 'none'");
    expect(csp).toContain('https://cdn.jsdelivr.net');
    expect(csp).toContain("script-src 'unsafe-inline' https://cdn.jsdelivr.net");
    expect(csp).not.toContain('*');
  });

  it('injects the CSP + bridge before a full document', () => {
    const srcdoc = buildCanvasSrcdoc(manifest, {
      html: '<!doctype html><html><head><title>x</title></head><body><h1>Hi</h1></body></html>',
    });
    expect(srcdoc).toMatch(/Content-Security-Policy/);
    expect(srcdoc).toContain('window.nexusCanvas');
    expect(srcdoc.indexOf('window.nexusCanvas')).toBeLessThan(srcdoc.indexOf('<h1>'));
  });

  it('wraps a fragment and carries CSS/JS', () => {
    const srcdoc = buildCanvasSrcdoc(manifest, {
      html: '<div id="app"></div>',
      css: 'body{color:red}',
      js: 'document.body.dataset.ready="1"',
    });
    expect(srcdoc).toContain('<div id="app"></div>');
    expect(srcdoc).toContain('body{color:red}');
    expect(srcdoc).toContain('dataset.ready');
  });

  it('builds a blank document when no files are provided', () => {
    expect(buildCanvasSrcdoc(manifest)).toContain('<main id="canvas-root">');
  });

  it('escapes a manifest containing a script-closing sequence', () => {
    const unsafe = parseCanvasManifest({
      version: 1,
      name: 'x</script><script>alert(1)</script>',
    });
    if (!unsafe.ok) throw new Error('fixture invalid');
    const srcdoc = buildCanvasSrcdoc(unsafe.manifest);
    expect(srcdoc).toContain('\\u003c/script');
    expect(srcdoc.match(/<\/script>/g)?.length).toBeGreaterThan(0);
  });
});
