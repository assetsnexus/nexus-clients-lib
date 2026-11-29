/**
 * Canvas-scoped error log.
 *
 * Only errors produced by this canvas (iframe runtime errors, failed command /
 * HTTP / app-dependency calls) are collected. The log stays in the client; the
 * user copies it explicitly or an agent reads it through the canvas page tools.
 */

export type CanvasErrorKind =
  | 'error'
  | 'unhandledrejection'
  | 'console'
  | 'command'
  | 'http'
  | 'app'
  | 'manifest';

export type CanvasErrorEntry = {
  id: number;
  at: string;
  kind: CanvasErrorKind;
  message: string;
  stack?: string;
  source?: string;
  requestId?: string;
  context?: string;
};

export type CanvasErrorInput = {
  kind: CanvasErrorKind;
  message: string;
  stack?: string | null;
  source?: string | null;
  requestId?: string | null;
  context?: string | null;
};

export const CANVAS_ERROR_LIMIT = 200;

/** Bounded, append-only log for one open canvas. */
export class CanvasErrorCollector {
  private readonly entries: CanvasErrorEntry[] = [];
  private nextId = 1;

  constructor(
    private readonly limit = CANVAS_ERROR_LIMIT,
    private readonly now: () => Date = () => new Date(),
  ) {}

  push(input: CanvasErrorInput): CanvasErrorEntry {
    const entry: CanvasErrorEntry = {
      id: this.nextId++,
      at: this.now().toISOString(),
      kind: input.kind,
      message: String(input.message || 'Unknown error').slice(0, 4000),
      ...(input.stack ? { stack: String(input.stack).slice(0, 8000) } : {}),
      ...(input.source ? { source: String(input.source).slice(0, 1000) } : {}),
      ...(input.requestId ? { requestId: String(input.requestId) } : {}),
      ...(input.context ? { context: String(input.context).slice(0, 2000) } : {}),
    };
    this.entries.push(entry);
    if (this.entries.length > this.limit) {
      this.entries.splice(0, this.entries.length - this.limit);
    }
    return entry;
  }

  list(): readonly CanvasErrorEntry[] {
    return this.entries;
  }

  count(): number {
    return this.entries.length;
  }

  clear(): void {
    this.entries.length = 0;
  }

  /** Plain text for the copy button / paste into chat. */
  toText(): string {
    return this.entries
      .map((entry) => {
        const head = `[${entry.at}] ${entry.kind}: ${entry.message}`;
        const source = entry.source ? `\n  at ${entry.source}` : '';
        const context = entry.context ? `\n  context: ${entry.context}` : '';
        const stack = entry.stack ? `\n${entry.stack}` : '';
        return `${head}${source}${context}${stack}`;
      })
      .join('\n\n');
  }
}
