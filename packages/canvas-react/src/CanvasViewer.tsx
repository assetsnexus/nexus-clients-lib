import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  buildCanvasSrcdoc,
  canvasLabel,
  CanvasErrorCollector,
  type CanvasErrorEntry,
  createCanvasHostBridge,
  createCanvasPresence,
  createCanvasStreamTransport,
  createCanvasWatcher,
  loadCanvasDocument,
  type CanvasCommandClient,
  type CanvasDocumentRef,
  type CanvasPresencePeer,
  type CanvasWatchTransport,
  type LoadedCanvas,
} from '@nexus/canvas';
import {
  buildCanvasEditPrompt,
  canvasErrorSummary,
  canvasKindLabel,
  canvasPermissionRows,
  canvasRevision,
  canvasTitle,
} from './viewer-model.js';
import {
  applyDraftEdit,
  createCanvasDraft,
  draftSavePayload,
  markDraftSaved,
  type CanvasDraft,
} from './draft.js';

export type CanvasViewerApi = {
  document: LoadedCanvas;
  /** Apply a mirrored backend command live (no persistence). */
  applyLiveEdit: (
    args: Record<string, unknown>,
  ) => { ok: true; slot: string; changed: boolean } | { ok: false; error: string };
  /** Persist the dirty draft through `anx.storage.file.apply-edits`. */
  save: () => Promise<{ ok: boolean; message?: string }>;
  discard: () => void;
  reload: () => Promise<void>;
  isDirty: () => boolean;
  errorsText: () => string;
  /** Structured canvas errors (runtime, command, HTTP, manifest). */
  errorsList: () => readonly CanvasErrorEntry[];
  /** Current live text for a file id (markdown when omitted). */
  readText: (fileId?: string) => string | null;
};

export type CanvasViewerProps = {
  /** The host's command rail (same identity/auth as the applet). */
  command: CanvasCommandClient;
  /** Which canvas to open. `folderId` selects the mini-app runtime. */
  canvas: CanvasDocumentRef;
  theme?: 'dark' | 'light';
  /** Optional markdown renderer (the host usually passes its chat renderer). */
  renderMarkdown?: (markdown: string) => ReactNode;
  /** Prefills the chat composer; never auto-sends. */
  onEditWithAi?: (prompt: string, document: LoadedCanvas) => void;
  /**
   * Render a host-supplied edit action (e.g. a split button with an agent
   * picker) instead of the built-in "Edit with AI" button.
   */
  renderEditAction?: (context: { prompt: string; document: LoadedCanvas }) => ReactNode;
  onClose?: () => void;
  onError?: (error: Error) => void;
  /** Exposes the live draft/save API for a host surface binding. */
  onReady?: (api: CanvasViewerApi | null) => void;
  /** Override the push transport (defaults to the canvas stream rail). */
  watchTransport?: CanvasWatchTransport;
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
};

type Palette = {
  bg: string;
  panel: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  danger: string;
};

function palette(theme: 'dark' | 'light'): Palette {
  if (theme === 'light') {
    return {
      bg: '#ffffff',
      panel: '#f6f8fa',
      border: '#d7dee6',
      text: '#1f2933',
      muted: '#646f7c',
      accent: '#0b6bcb',
      danger: '#b42318',
    };
  }
  return {
    bg: '#0e1318',
    panel: '#141b22',
    border: '#24303b',
    text: '#e8eef6',
    muted: '#93a1b0',
    accent: '#5aa9ff',
    danger: '#ff7b72',
  };
}

function refKey(ref: CanvasDocumentRef): string {
  return [ref.workspaceId ?? '', ref.folderId ?? '', ref.fileId ?? '', ref.name ?? ''].join('|');
}

/**
 * Renders one canvas: markdown inline, or a sandboxed mini-app iframe wired to
 * the host bridge (`sandbox="allow-scripts"`, never same-origin). Manifest
 * permissions are disclosed; canvas-scoped errors are shown with a copy button.
 */
export function CanvasViewer({
  command,
  canvas,
  theme = 'dark',
  renderMarkdown,
  onEditWithAi,
  renderEditAction,
  onClose,
  onError,
  onReady,
  watchTransport,
  compact = false,
  className,
  style,
}: CanvasViewerProps) {
  const colors = useMemo(() => palette(theme), [theme]);
  const [doc, setDoc] = useState<LoadedCanvas | null>(null);
  const [draft, setDraft] = useState<CanvasDraft | null>(null);
  const draftRef = useRef<CanvasDraft | null>(null);
  draftRef.current = draft;
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [showPermissions, setShowPermissions] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [upstreamChanged, setUpstreamChanged] = useState(false);
  const [peers, setPeers] = useState<readonly CanvasPresencePeer[]>([]);
  const [, bumpErrors] = useState(0);

  const errorsRef = useRef(new CanvasErrorCollector());
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const bridgeRef = useRef<ReturnType<typeof createCanvasHostBridge> | null>(null);
  const key = refKey(canvas);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    setUpstreamChanged(false);
    errorsRef.current.clear();
    bumpErrors((n) => n + 1);
    try {
      const next = await loadCanvasDocument(command, canvas);
      setDoc(next);
      setDraft(createCanvasDraft(next));
    } catch (err) {
      const e = err instanceof Error ? err : new Error(String(err ?? 'Canvas failed to load'));
      setError(e.message);
      onError?.(e);
    } finally {
      setLoading(false);
    }
  }, [command, key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    void reload();
  }, [reload]);

  // Phase 4: live reload while this canvas is open. A clean draft reloads; a
  // dirty draft is never clobbered (the user is told and can Reload explicitly).
  useEffect(() => {
    if (!doc) return;
    const target =
      doc.kind === 'markdown'
        ? { fileId: doc.file.fileId, revisionNo: doc.file.revisionNo, sha256: doc.file.sha256 }
        : (() => {
            const entry = (doc.manifest.entry ?? 'index.html').toLowerCase();
            const meta = doc.files.find((file) => file.name.toLowerCase() === entry) ?? doc.files[0];
            return { fileId: meta?.fileId, revisionNo: meta?.revisionNo, sha256: meta?.sha256 };
          })();
    if (!target.fileId) return;
    // A mini-app canvas is a folder: watch the folder so a css/js edit reloads
    // even when the entry file did not change.
    const folderId = doc.kind === 'mini-app' ? doc.folderId : undefined;
    const watcher = createCanvasWatcher(
      command,
      {
        fileId: target.fileId,
        ...(folderId ? { folderId } : {}),
        intervalMs: 3000,
        initial: { revisionNo: target.revisionNo ?? 0, sha256: target.sha256 },
        transport:
          watchTransport ??
          createCanvasStreamTransport(command, {
            fileId: target.fileId,
            ...(folderId ? { folderId } : {}),
          }),
      },
      () => {
        if ((draftRef.current?.dirty.length ?? 0) > 0) setUpstreamChanged(true);
        else void reload();
      },
    );
    watcher.start();
    return () => watcher.stop();
  }, [doc, command, reload, watchTransport]);

  // Phase 6: collaboration presence. Subscribe while the canvas is open so the
  // chip shows who else is editing; the region service keeps peers in Redis.
  useEffect(() => {
    if (!doc) return;
    const target =
      doc.kind === 'markdown'
        ? doc.file.fileId
        : (() => {
            const entry = (doc.manifest.entry ?? 'index.html').toLowerCase();
            const meta = doc.files.find((file) => file.name.toLowerCase() === entry) ?? doc.files[0];
            return meta?.fileId;
          })();
    if (!target) return;
    const presence = createCanvasPresence(command, {
      fileId: target,
      onPeers: (list) => setPeers(list),
    });
    presence.start();
    return () => {
      presence.stop();
      setPeers([]);
    };
  }, [doc, command]);

  // One window listener; forwards to whichever bridge is current.
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      const bridge = bridgeRef.current;
      if (!bridge) return;
      void bridge.handleMessage(event).then(() => bumpErrors((n) => n + 1));
    };
    window.addEventListener('message', handler);
    return () => window.removeEventListener('message', handler);
  }, []);

  const srcdoc = useMemo(() => {
    if (!doc || doc.kind !== 'mini-app') return '';
    const html = draft?.files.html?.text ?? doc.html;
    const css = draft?.files.css?.text ?? doc.css;
    const js = draft?.files.js?.text ?? doc.js;
    return buildCanvasSrcdoc(doc.manifest, { html, css, js });
  }, [doc, draft]);

  const onIframeLoad = useCallback(() => {
    if (!doc || doc.kind !== 'mini-app') return;
    bridgeRef.current = createCanvasHostBridge({
      manifest: doc.manifest,
      target: iframeRef.current?.contentWindow ?? null,
      errors: errorsRef.current,
      host: {
        command: (name, payload) => command.send(name, payload),
      },
      onReady: () => bumpErrors((n) => n + 1),
    });
  }, [doc, command]);

  const errorCount = errorsRef.current.count();
  const permissions = doc && doc.kind === 'mini-app' ? canvasPermissionRows(doc.manifest) : [];
  const title = canvasTitle(doc, canvas.name ? canvasLabel(canvas.name) : 'Canvas');

  const copyErrors = useCallback(async () => {
    const text = errorsRef.current.toText();
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard can be unavailable; the errors panel still shows the text.
    }
  }, []);

  /** Apply a page-tool edit to the live draft (never persists). */
  const applyLiveEdit = useCallback(
    (args: Record<string, unknown>):
      | { ok: true; slot: string; changed: boolean }
      | { ok: false; error: string } => {
      const current = draftRef.current;
      if (!current) return { ok: false, error: 'Canvas is not ready' };
      const { draft: next, result } = applyDraftEdit(current, args);
      if (result.ok) setDraft(next);
      return result;
    },
    [],
  );

  /** Persist every dirty draft slot through the region edit command. */
  const saveDraft = useCallback(async (): Promise<{ ok: boolean; message?: string }> => {
    const current = draftRef.current;
    if (!current || !current.dirty.length) return { ok: true };
    let next = current;
    const failures: string[] = [];
    for (const slot of [...current.dirty]) {
      const file = next.files[slot];
      if (!file?.fileId) {
        failures.push(`${slot}: no file id`);
        continue;
      }
      try {
        const res: any = await command.send('anx.storage.file.apply-edits', draftSavePayload(file));
        if (res?.ok === false || (typeof res?.responseCode === 'number' && res.responseCode >= 400)) {
          const first = res?.errorObjects?.[0];
          throw new Error(first?.message || res?.message || 'Save failed');
        }
        const body = res?.responseObject ?? res?.data ?? res ?? {};
        next = markDraftSaved(next, slot, {
          revisionNo: Number(body.revisionNo) || file.revisionNo,
          sha256: typeof body.sha256 === 'string' ? body.sha256 : file.sha256,
        });
      } catch (err) {
        failures.push(`${slot}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    setDraft(next);
    return failures.length ? { ok: false, message: failures.join('; ') } : { ok: true };
  }, [command]);

  const discardDraft = useCallback(() => {
    setDraft(doc ? createCanvasDraft(doc) : null);
  }, [doc]);

  useEffect(() => {
    if (!doc || !draft || !onReady) return;
    onReady({
      document: doc,
      applyLiveEdit,
      save: saveDraft,
      discard: discardDraft,
      reload,
      isDirty: () => (draftRef.current?.dirty.length ?? 0) > 0,
      errorsText: () => errorsRef.current.toText(),
      errorsList: () => errorsRef.current.list(),
      readText: (fileId?: string) => {
        const current = draftRef.current;
        if (!current) return null;
        if (current.kind === 'markdown') return current.files.markdown?.text ?? null;
        const slot = fileId
          ? Object.values(current.files).find((file) => file.fileId === fileId)?.slot
          : 'html';
        return slot ? current.files[slot]?.text ?? null : null;
      },
    });
    return () => onReady(null);
  }, [doc, draft, onReady, applyLiveEdit, saveDraft, discardDraft, reload]);

  const shell: CSSProperties = {
    display: 'flex',
    flexDirection: 'column',
    minHeight: 0,
    height: compact ? 320 : '100%',
    background: colors.bg,
    color: colors.text,
    border: `1px solid ${colors.border}`,
    borderRadius: 10,
    overflow: 'hidden',
    ...style,
  };
  const bar: CSSProperties = {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    padding: '6px 10px',
    borderBottom: `1px solid ${colors.border}`,
    background: colors.panel,
    fontSize: 12,
  };
  const btn: CSSProperties = {
    font: 'inherit',
    fontSize: 11,
    color: colors.text,
    background: 'transparent',
    border: `1px solid ${colors.border}`,
    borderRadius: 6,
    padding: '2px 8px',
    cursor: 'pointer',
  };
  const badge: CSSProperties = {
    fontSize: 10,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: colors.muted,
    border: `1px solid ${colors.border}`,
    borderRadius: 999,
    padding: '1px 7px',
  };
  const muted: CSSProperties = { color: colors.muted, fontSize: 12 };

  return (
    <section className={className} style={shell} aria-label={`Canvas: ${title}`}>
      <header style={bar}>
        <strong style={{ fontSize: 12, flex: '0 1 auto', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {title}
        </strong>
        {doc ? <span style={badge}>{canvasKindLabel(doc)}</span> : null}
        {doc ? <span style={muted}>rev {canvasRevision(doc)}</span> : null}
        {peers.length > 1 ? (
          <span
            style={{ ...badge, color: colors.accent }}
            title={peers
              .map((peer) => peer.displayName || peer.userId)
              .join(', ')}
          >
            {peers.length} editing
          </span>
        ) : null}
        <span style={{ flex: 1 }} />
        {doc && doc.kind === 'mini-app' && permissions.length ? (
          <button type="button" style={btn} onClick={() => setShowPermissions((v) => !v)}>
            Data access
          </button>
        ) : null}
        <button
          type="button"
          style={{ ...btn, color: errorCount ? colors.danger : colors.text }}
          onClick={() => setShowErrors((v) => !v)}
          title="Canvas errors (copy and paste into agent chat)"
        >
          {canvasErrorSummary(errorCount)}
        </button>
        {draft && draft.dirty.length ? (
          <>
            <span style={{ ...badge, color: colors.accent }}>unsaved</span>
            <button type="button" style={btn} onClick={() => void saveDraft()}>
              Save
            </button>
            <button type="button" style={btn} onClick={discardDraft}>
              Discard
            </button>
          </>
        ) : null}
        {upstreamChanged ? (
          <span
            style={{ ...badge, color: colors.accent }}
            title="The file changed on the server. Reload discards your unsaved edits."
          >
            changed on server
          </span>
        ) : null}
        {renderEditAction && doc ? renderEditAction({ prompt: buildCanvasEditPrompt(doc), document: doc }) : null}
        {!renderEditAction && onEditWithAi && doc ? (
          <button type="button" style={btn} onClick={() => onEditWithAi(buildCanvasEditPrompt(doc), doc)}>
            Edit with AI
          </button>
        ) : null}
        <button type="button" style={btn} onClick={() => void reload()} disabled={loading}>
          {loading ? 'Loading…' : 'Reload'}
        </button>
        {onClose ? (
          <button type="button" style={btn} onClick={onClose} aria-label="Close canvas">
            ✕
          </button>
        ) : null}
      </header>

      {showPermissions && permissions.length ? (
        <div style={{ padding: '8px 10px', borderBottom: `1px solid ${colors.border}`, background: colors.panel }}>
          <p style={{ ...muted, margin: '0 0 6px' }}>This canvas declares access to:</p>
          <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12, lineHeight: 1.5 }}>
            {permissions.map((row) => (
              <li key={row.key}>
                <strong>{row.label}:</strong> {row.values.join(', ')}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {showErrors ? (
        <div style={{ padding: '8px 10px', borderBottom: `1px solid ${colors.border}`, background: colors.panel }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
            <strong style={{ fontSize: 12 }}>{canvasErrorSummary(errorCount)}</strong>
            <button type="button" style={btn} onClick={() => void copyErrors()} disabled={!errorCount}>
              Copy errors
            </button>
            <button
              type="button"
              style={btn}
              onClick={() => {
                errorsRef.current.clear();
                bumpErrors((n) => n + 1);
              }}
              disabled={!errorCount}
            >
              Clear
            </button>
          </div>
          <pre
            style={{
              margin: 0,
              maxHeight: 160,
              overflow: 'auto',
              fontSize: 11,
              color: errorCount ? colors.danger : colors.muted,
              whiteSpace: 'pre-wrap',
            }}
          >
            {errorCount ? errorsRef.current.toText() : 'No errors in this canvas.'}
          </pre>
        </div>
      ) : null}

      <div style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'auto' }}>
        {loading && !doc ? <p style={{ padding: 16, ...muted }}>Loading canvas…</p> : null}
        {error ? (
          <p style={{ padding: 16, color: colors.danger, fontSize: 12 }} role="alert">
            {error}
          </p>
        ) : null}
        {doc?.kind === 'markdown' ? (
          <div style={{ padding: 16, fontSize: 13, lineHeight: 1.6 }}>
            {doc.truncated ? (
              <p style={{ ...muted, marginTop: 0 }}>Preview truncated — open the file to see all of it.</p>
            ) : null}
            {renderMarkdown ? (
              renderMarkdown(draft?.files.markdown?.text ?? doc.content)
            ) : (
              <pre style={{ whiteSpace: 'pre-wrap' }}>{draft?.files.markdown?.text ?? doc.content}</pre>
            )}
          </div>
        ) : null}
        {doc?.kind === 'mini-app' ? (
          <iframe
            ref={iframeRef}
            title={`Canvas: ${title}`}
            sandbox="allow-scripts"
            srcDoc={srcdoc}
            onLoad={onIframeLoad}
            style={{ width: '100%', height: '100%', border: 0, background: '#fff' }}
          />
        ) : null}
      </div>
    </section>
  );
}
