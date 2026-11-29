/**
 * Pure view-model helpers for the canvas viewer. Kept framework-free so the
 * React and Vue adapters (and tests) share exactly the same disclosure/prompt
 * wording.
 */
import {
  describeCanvasPermissions,
  type CanvasAppDependency,
  type LoadedCanvas,
  type NexusCanvasManifest,
} from '@nexus/canvas';

export type CanvasPermissionRow = {
  key: string;
  label: string;
  values: string[];
};

function appLabel(dep: CanvasAppDependency): string {
  const tools = dep.tools === 'all' ? 'all tools' : (dep.tools ?? []).join(', ');
  const caps = (dep.capabilities ?? []).join(', ');
  const detail = [tools ? `tools: ${tools}` : '', caps ? `capabilities: ${caps}` : '']
    .filter(Boolean)
    .join('; ');
  return `${dep.clientId}${detail ? ` — ${detail}` : ''}${dep.reason ? ` (${dep.reason})` : ''}`;
}

/** Rows for the manifest disclosure panel (data the canvas can touch). */
export function canvasPermissionRows(manifest: NexusCanvasManifest): CanvasPermissionRow[] {
  const summary = describeCanvasPermissions(manifest);
  const rows: CanvasPermissionRow[] = [];
  if (summary.requiredCommands.length) {
    rows.push({ key: 'commands.required', label: 'Commands · required', values: summary.requiredCommands });
  }
  if (summary.optionalCommands.length) {
    rows.push({ key: 'commands.optional', label: 'Commands · optional', values: summary.optionalCommands });
  }
  if (summary.http.length) {
    rows.push({
      key: 'http',
      label: 'HTTP origins',
      values: summary.http.map(
        (row) => `${row.origin} (${(row.methods ?? ['GET']).join(', ')})${row.reason ? ` — ${row.reason}` : ''}`,
      ),
    });
  }
  if (summary.clientEvents.length) {
    rows.push({ key: 'events', label: 'Client events', values: summary.clientEvents });
  }
  if (summary.libs.length) {
    rows.push({
      key: 'libs',
      label: 'Libraries',
      values: summary.libs.map((lib) => (lib.name ? `${lib.name} — ${lib.url}` : lib.url)),
    });
  }
  if (summary.apps.required.length) {
    rows.push({
      key: 'apps.required',
      label: 'Nexus apps · required',
      values: summary.apps.required.map(appLabel),
    });
  }
  if (summary.apps.optional.length) {
    rows.push({
      key: 'apps.optional',
      label: 'Nexus apps · optional',
      values: summary.apps.optional.map(appLabel),
    });
  }
  return rows;
}

export function canvasTitle(doc: LoadedCanvas | null, fallback = 'Canvas'): string {
  if (!doc) return fallback;
  return doc.name || fallback;
}

export function canvasKindLabel(doc: LoadedCanvas | null): string {
  if (!doc) return '';
  return doc.kind === 'mini-app' ? 'mini-app' : 'markdown';
}

export function canvasRevision(doc: LoadedCanvas | null): number {
  if (!doc) return 0;
  return doc.kind === 'mini-app' ? doc.revisionNo : (doc.file.revisionNo ?? 0);
}

/** Error badge copy ("No errors" / "1 error" / "3 errors"). */
export function canvasErrorSummary(count: number): string {
  if (count <= 0) return 'No errors';
  return count === 1 ? '1 error' : `${count} errors`;
}

/**
 * Prefill for "Edit with AI". It is a *prompt*, never an auto-send: the host
 * inserts it into the composer so the user can adjust it first.
 */
export function buildCanvasEditPrompt(doc: LoadedCanvas): string {
  if (doc.kind === 'markdown') {
    return [
      `Help me edit the canvas "${doc.name}" (markdown).`,
      `fileId: ${doc.file.fileId}.`,
      'Read it with anx.storage.file.read-text, then apply changes with anx.storage.file.apply-edits (pass ifMatchRevision from the read).',
      'Make a minimal, targeted edit and explain what you changed.',
    ].join(' ');
  }
  const entry = doc.manifest.entry ?? 'index.html';
  const commands =
    canvasPermissionRows(doc.manifest)
      .filter((row) => row.key.startsWith('commands'))
      .flatMap((row) => row.values)
      .join(', ') || 'none declared';
  return [
    `Help me edit the canvas "${doc.name}" (mini-app folder).`,
    `folderId: ${doc.folderId}${doc.workspaceId ? `, workspaceId: ${doc.workspaceId}` : ''}.`,
    `Entry: ${entry}. Manifest commands: ${commands}.`,
    'List the folder with anx.storage.bucket.list-files, read files with anx.storage.file.read-text and patch them with anx.storage.file.apply-edits.',
    'Keep the manifest permissions minimal and do not remove existing functionality.',
  ].join(' ');
}
