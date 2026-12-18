import { marked } from 'marked'
import DOMPurify from 'dompurify'

marked.setOptions({ gfm: true, breaks: true })

const CHECKBOX_HOOK_FLAG = '__anxCheckboxHook'

function installCheckboxHooks(purify: any) {
  if (!purify || typeof purify.addHook !== 'function' || purify[CHECKBOX_HOOK_FLAG]) {
    return purify
  }
  purify.addHook('uponSanitizeElement', (node: any, data: any) => {
    if (!node || !data || data.tagName !== 'input') return
    const type = (node.getAttribute && node.getAttribute('type')) || ''
    if (type && type.toLowerCase() !== 'checkbox' && node.parentNode) {
      node.parentNode.removeChild(node)
    }
  })
  purify.addHook('afterSanitizeAttributes', (node: any) => {
    if (!node || node.tagName !== 'INPUT') return
    node.setAttribute('type', 'checkbox')
    node.setAttribute('disabled', '')
    const keep = new Set(['type', 'checked', 'disabled'])
    for (const attr of Array.from(node.attributes || [])) {
      if (!keep.has((attr as any).name)) node.removeAttribute((attr as any).name)
    }
  })
  purify[CHECKBOX_HOOK_FLAG] = true
  return purify
}

installCheckboxHooks(DOMPurify)

/**
 * Normalize task/decision markdown into the shape the plan and file viewers
 * understand:
 *   - bare `[]` / `[ ]` / `[x]` lines become GFM task-list items
 *   - a standalone `Phase 1:` / `Phase 1` line becomes a `## Phase 1` heading
 *   - a standalone `Decision` / `Decisions:` line becomes `## Decisions`
 */
export function normalizeTaskMarkdown(markdown: string): string {
  const lines = String(markdown || '').split(/\r?\n/)
  const out: string[] = []
  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+$/, '')
    const checkbox = line.match(/^(\s*)\[([ xX]?)\]\s*(.*)$/)
    if (checkbox) {
      const mark = checkbox[2].toLowerCase() === 'x' ? 'x' : ' '
      out.push(`${checkbox[1]}- [${mark}] ${checkbox[3]}`.trimEnd())
      continue
    }
    const phase = line.match(/^\s*Phase\s+(\d+|[IVXLC]+)\s*:?\s*$/i)
    if (phase) {
      out.push(`## Phase ${phase[1]}`)
      continue
    }
    if (/^\s*Decisions?\s*:?\s*$/i.test(line)) {
      out.push('## Decisions')
      continue
    }
    const labeled = line.match(/^\s*(Decision|Subtask|Sub-task|Todo|To-do|Task)\s*:\s*(.+)$/i)
    if (labeled) {
      out.push(`- [ ] ${labeled[1]}: ${labeled[2]}`.trimEnd())
      continue
    }
    out.push(line)
  }
  return out.join('\n')
}

/** Render markdown to sanitized HTML for preview panes. */
export function renderSafeMarkdown(markdown: string): string {
  const raw = normalizeTaskMarkdown(markdown)
  const html = marked.parse(raw, { async: false })
  return DOMPurify.sanitize(typeof html === 'string' ? html : String(html || ''), {
    USE_PROFILES: { html: true },
    ADD_TAGS: ['input'],
    ADD_ATTR: ['type', 'checked', 'disabled'],
  })
}

export interface TextDiffPart {
  type: 'equal' | 'insert' | 'delete'
  text: string
}

function tokenize(text: string): string[] {
  if (!text) return []
  return text.match(/\s+|[^\s]+/g) || []
}

function lcsTable(a: string[], b: string[]): number[][] {
  const m = a.length
  const n = b.length
  const dp = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0))
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) dp[i][j] = dp[i - 1][j - 1] + 1
      else dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1])
    }
  }
  return dp
}

/** Word-level LCS diff for inline prose highlighting. */
export function diffWords(oldText: string, newText: string): TextDiffPart[] {
  if (oldText === newText) return [{ type: 'equal', text: newText }]
  const a = tokenize(oldText)
  const b = tokenize(newText)
  const dp = lcsTable(a, b)
  const raw: TextDiffPart[] = []
  let i = a.length
  let j = b.length
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && a[i - 1] === b[j - 1]) {
      raw.push({ type: 'equal', text: a[i - 1] })
      i--
      j--
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      raw.push({ type: 'insert', text: b[j - 1] })
      j--
    } else if (i > 0) {
      raw.push({ type: 'delete', text: a[i - 1] })
      i--
    }
  }
  raw.reverse()

  const merged: TextDiffPart[] = []
  for (const part of raw) {
    const last = merged[merged.length - 1]
    if (last && last.type === part.type) last.text += part.text
    else merged.push({ ...part })
  }
  return merged
}

export function hasDiffChanges(parts: TextDiffPart[]): boolean {
  return parts.some((p) => p.type !== 'equal')
}
