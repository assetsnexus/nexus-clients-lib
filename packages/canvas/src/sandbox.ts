import type { NexusCanvasManifest } from './manifest.js';

/**
 * Build the strict CSP for a canvas iframe.
 *
 * Inline script/style are allowed because the canvas is delivered as `srcdoc`;
 * third-party libraries are limited to the origins declared in the manifest.
 * Network is denied entirely (`connect-src 'none'`) — every request goes through
 * the parent bridge, which enforces the manifest HTTP allowlist.
 */
export function buildCanvasCsp(manifest: NexusCanvasManifest): string {
  const libOrigins = new Set<string>();
  for (const lib of manifest.permissions?.libs ?? []) {
    try {
      libOrigins.add(new URL(lib.url).origin);
    } catch {
      // Validated earlier; ignore a malformed URL defensively.
    }
  }
  const origins = [...libOrigins].join(' ');
  const withOrigins = (base: string) => (origins ? `${base} ${origins}` : base);

  return [
    "default-src 'none'",
    withOrigins("script-src 'unsafe-inline'"),
    withOrigins("style-src 'unsafe-inline'"),
    withOrigins('img-src data: blob:'),
    withOrigins('font-src data:'),
    withOrigins('media-src data: blob:'),
    "connect-src 'none'",
    "frame-src 'none'",
    "object-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
  ].join('; ');
}

const BRIDGE_SOURCE = 'nexus-canvas';
const HOST_SOURCE = 'nexus-canvas-host';

function serializeForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/**
 * The in-iframe bridge. It only forwards declared calls to the parent; it has no
 * access to the host DOM or storage. The parent validates every message.
 */
function bridgeScript(manifest: NexusCanvasManifest): string {
  return `
(function () {
  var SOURCE = ${serializeForScript(BRIDGE_SOURCE)};
  var HOST = ${serializeForScript(HOST_SOURCE)};
  var pending = new Map();
  var seq = 0;
  function post(type, payload) {
    var msg = { source: SOURCE, type: type };
    if (payload) for (var k in payload) msg[k] = payload[k];
    window.parent.postMessage(msg, '*');
  }
  function safeString(value) {
    try {
      if (typeof value === 'string') return value;
      if (value instanceof Error) return value.message;
      return JSON.stringify(value);
    } catch (e) {
      return String(value);
    }
  }
  window.addEventListener('error', function (event) {
    post('error', {
      kind: 'error',
      message: safeString(event.message),
      stack: event.error && event.error.stack,
      source: (event.filename || '') + ':' + (event.lineno || 0) + ':' + (event.colno || 0)
    });
  });
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event.reason;
    post('error', {
      kind: 'unhandledrejection',
      message: safeString(reason && reason.message ? reason.message : reason),
      stack: reason && reason.stack
    });
  });
  var __canvasConsoleError = console.error.bind(console);
  console.error = function () {
    try {
      post('error', {
        kind: 'console',
        message: Array.prototype.map.call(arguments, safeString).join(' ')
      });
    } catch (e) { /* never break the canvas' own logging */ }
    return __canvasConsoleError.apply(null, arguments);
  };
  function request(type, payload) {
    return new Promise(function (resolve, reject) {
      var requestId = type + '-' + Date.now() + '-' + (++seq);
      pending.set(requestId, { resolve: resolve, reject: reject });
      post(type, Object.assign({}, payload, { requestId: requestId }));
      setTimeout(function () {
        if (!pending.has(requestId)) return;
        pending.delete(requestId);
        reject(new Error('Canvas ' + type + ' timed out'));
      }, 120000);
    });
  }
  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    var data = event.data;
    if (!data || data.source !== HOST) return;
    if (data.type === 'command-result' || data.type === 'http-result') {
      var entry = pending.get(data.requestId);
      if (!entry) return;
      pending.delete(data.requestId);
      if (data.ok) entry.resolve(data.data);
      else entry.reject(new Error(data.error || 'Canvas request failed'));
      return;
    }
    if (data.type === 'reload') {
      window.dispatchEvent(new CustomEvent('nexus-canvas-reload', { detail: { revisionNo: data.revisionNo } }));
    }
  });
  window.nexusCanvas = {
    manifest: ${serializeForScript(manifest)},
    command: function (command, payload) {
      return request('command', { command: command, payload: payload || {} });
    },
    http: function (url, options) {
      options = options || {};
      return request('http', {
        url: url,
        method: options.method || 'GET',
        headers: options.headers || {},
        body: options.body
      });
    },
    emit: function (eventType, payload) {
      post('event', { eventType: eventType, payload: payload || {} });
    },
    onReload: function (callback) {
      var handler = function (event) { callback(event.detail ? event.detail.revisionNo : undefined); };
      window.addEventListener('nexus-canvas-reload', handler);
      return function () { window.removeEventListener('nexus-canvas-reload', handler); };
    }
  };
  post('ready', {});
})();
`.trim();
}

function cspMeta(manifest: NexusCanvasManifest): string {
  const content = buildCanvasCsp(manifest).replace(/"/g, '&quot;');
  return `<meta http-equiv="Content-Security-Policy" content="${content}">`;
}

export type CanvasSourceFiles = {
  /** Entry HTML (document or fragment). When omitted a minimal document is built. */
  html?: string;
  css?: string;
  js?: string;
};

function injectIntoHead(documentHtml: string, head: string): string {
  const headOpen = /<head[\s>]/i.exec(documentHtml);
  if (headOpen) {
    const index = headOpen.index + headOpen[0].length;
    return `${documentHtml.slice(0, index)}${head}${documentHtml.slice(index)}`;
  }
  const htmlOpen = /<html[\s>]/i.exec(documentHtml);
  if (htmlOpen) {
    const index = htmlOpen.index + htmlOpen[0].length;
    return `${documentHtml.slice(0, index)}<head>${head}</head>${documentHtml.slice(index)}`;
  }
  const doctype = /<!doctype[^>]*>/i.exec(documentHtml);
  if (doctype) {
    const index = doctype.index + doctype[0].length;
    return `${documentHtml.slice(0, index)}<head>${head}</head>${documentHtml.slice(index)}`;
  }
  return `<head>${head}</head>${documentHtml}`;
}

/**
 * Build the iframe `srcdoc` for a mini-app canvas. The CSP + bridge are injected
 * before any canvas script, so a canvas cannot run before the policy applies.
 */
export function buildCanvasSrcdoc(
  manifest: NexusCanvasManifest,
  files: CanvasSourceFiles = {},
): string {
  const head = `${cspMeta(manifest)}<script>${bridgeScript(manifest)}</script>`;
  const html = files.html;

  if (html && html.trim()) {
    if (/<html[\s>]|<!doctype/i.test(html)) {
      return injectIntoHead(html, head);
    }
    return `<!doctype html><html><head><meta charset="utf-8">${head}<style>${files.css ?? ''}</style></head><body>${html}<script>${files.js ?? ''}</script></body></html>`;
  }

  return `<!doctype html><html><head><meta charset="utf-8">${head}<style>${files.css ?? ''}</style></head><body><main id="canvas-root"></main><script>${files.js ?? ''}</script></body></html>`;
}
