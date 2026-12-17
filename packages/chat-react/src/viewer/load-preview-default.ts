/**
 * Zero-config preview loader for hosts that do not already bundle a markdown
 * renderer / HTML sanitizer. It wires the same DOMPurify + marked pair the
 * built-in chat viewer uses, so a host can render the SDK's preview model
 * without adding those dependencies itself.
 */
import { loadViewerPreview, type LoadedPreview, type ViewerFileRef } from './load-preview.js';

export async function loadViewerPreviewDefault(file: ViewerFileRef): Promise<LoadedPreview> {
  const [{ default: DOMPurify }, { marked }] = await Promise.all([
    import('dompurify'),
    import('marked'),
  ]);
  return loadViewerPreview(file, {
    purify: DOMPurify as unknown as {
      sanitize: (dirty: string, config?: unknown) => string;
    },
    parseMarkdown: (src) => marked.parse(String(src || ''), { async: false }) as string,
  });
}
