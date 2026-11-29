import { asRecord, firstStr, unwrapCommandResult } from './command.js';
import type { HomeCommandClient } from './contracts.js';

const DIRECT_URL = /^(https?:\/\/|blob:|data:|bfstorage:\/\/)/i;
const FILE_ID = /^[a-f0-9]{24,32}$/i;
const BF_STORAGE = /^bfstorage:\/\/(?:[^/]+\/)?([a-f0-9]{24,32})$/i;

export function isDirectAssetUrl(value: string): boolean {
  return DIRECT_URL.test(value);
}

export function isFileIdRef(value: string): boolean {
  return FILE_ID.test(value);
}

/**
 * Absolutize a region-relative asset path (`/public-files/...`,
 * `/ai-agents/ve/...`). Mirrors the portal rule: a relative path resolved
 * against an app/SPA origin returns HTML, which is what makes a logo a
 * broken-image placeholder. Absolute and bundled URLs pass through.
 */
export function resolvePublicAssetUrl(
  ref: string | undefined,
  baseUrl?: string,
  portalBaseUrl?: string,
): string | undefined {
  const value = (ref ?? '').trim();
  if (!value) return undefined;
  if (DIRECT_URL.test(value)) return value;
  const base = (baseUrl ?? '').trim().replace(/\/+$/, '');
  const portal = (portalBaseUrl ?? '').trim().replace(/\/+$/, '');
  // Portal-bundled assets live on the portal origin, not the region gateway.
  if (value.startsWith('/static/')) {
    return portal ? `${portal}${value}` : value;
  }
  if (!base) return value;
  if (value.startsWith('/')) return `${base}${value}`;
  return value;
}

function fileIdOf(ref: string): string | undefined {
  if (FILE_ID.test(ref)) return ref;
  const match = BF_STORAGE.exec(ref);
  return match ? match[1] : undefined;
}

/**
 * Resolve an app/agent logo reference to a URL the client can cache normally.
 *
 * - absolute / blob / data / `/static` → unchanged
 * - `/public-files/...` and other root paths → prefixed with the region base
 * - a legacy bare file id (or `bfstorage://…`) → `anx.file.get-url`
 *
 * Returns `undefined` when a file-id lookup fails, so the renderer can fall back
 * to an initial instead of showing a broken image.
 */
export async function resolveLogoUrl(
  ref: string | undefined,
  opts: { baseUrl?: string; portalBaseUrl?: string; command?: HomeCommandClient },
): Promise<string | undefined> {
  const value = (ref ?? '').trim();
  if (!value) return undefined;

  const fileId = fileIdOf(value);
  if (fileId && opts.command) {
    try {
      const raw = unwrapCommandResult(
        await opts.command.send('anx.file.get-url', { fileId }),
      );
      const body = asRecord(raw);
      const url = firstStr(body.url, body.publicUrl, body.downloadUrl);
      if (url) return resolvePublicAssetUrl(url, opts.baseUrl, opts.portalBaseUrl);
    } catch {
      return undefined;
    }
    return undefined;
  }

  return resolvePublicAssetUrl(value, opts.baseUrl, opts.portalBaseUrl);
}
