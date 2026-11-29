// Emits hand-authored .d.ts for the library build (React JSX -> types).
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

const dist = resolve(import.meta.dirname, '..', 'dist');
mkdirSync(dist, { recursive: true });

writeFileSync(
  resolve(dist, 'index.d.ts'),
  `import type { CSSProperties, ReactNode } from 'react';
import type {
  CanvasCommandClient,
  CanvasDocumentRef,
  CanvasErrorEntry,
  CanvasWatchTransport,
  LoadedCanvas,
  NexusCanvasManifest,
} from '@nexus/canvas';

export type CanvasViewerProps = {
  command: CanvasCommandClient;
  canvas: CanvasDocumentRef;
  theme?: 'dark' | 'light';
  renderMarkdown?: (markdown: string) => ReactNode;
  onEditWithAi?: (prompt: string, document: LoadedCanvas) => void;
  renderEditAction?: (context: { prompt: string; document: LoadedCanvas }) => ReactNode;
  onClose?: () => void;
  onError?: (error: Error) => void;
  onReady?: (api: CanvasViewerApi | null) => void;
  watchTransport?: CanvasWatchTransport;
  compact?: boolean;
  className?: string;
  style?: CSSProperties;
};
export type CanvasViewerApi = {
  document: LoadedCanvas;
  applyLiveEdit: (
    args: Record<string, unknown>,
  ) => { ok: true; slot: string; changed: boolean } | { ok: false; error: string };
  save: () => Promise<{ ok: boolean; message?: string }>;
  discard: () => void;
  reload: () => Promise<void>;
  isDirty: () => boolean;
  errorsText: () => string;
  errorsList: () => readonly CanvasErrorEntry[];
  readText: (fileId?: string) => string | null;
};
export declare function CanvasViewer(props: CanvasViewerProps): JSX.Element;

export type CanvasPermissionRow = {
  key: string;
  label: string;
  values: string[];
};
export declare function canvasPermissionRows(manifest: NexusCanvasManifest): CanvasPermissionRow[];
export declare function canvasTitle(doc: LoadedCanvas | null, fallback?: string): string;
export declare function canvasKindLabel(doc: LoadedCanvas | null): string;
export declare function canvasRevision(doc: LoadedCanvas | null): number;
export declare function canvasErrorSummary(count: number): string;
export declare function buildCanvasEditPrompt(doc: LoadedCanvas): string;
`,
  'utf8',
);
console.log('[canvas-react] wrote d.ts');
