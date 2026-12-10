/**
 * Provenance badge helpers.
 *
 * `ContentProvenanceV2` records whether content was AI-generated, fully
 * autonomous, and whether a human reviewed it. The UI shows a badge so a reader
 * always knows the content's origin (EU AI Act Art. 50).
 */

export type ContentReviewState = 'unreviewed' | 'reviewed' | 'flagged';

export interface ProvenanceLike {
  aiGenerated: boolean;
  autonomous: boolean;
  reviewState: ContentReviewState;
}

export interface ProvenanceBadge {
  label: string;
  tone: 'info' | 'warning' | 'success' | 'danger';
}

/** True when the content was produced by AI (badge required). */
export function isAiGenerated(p: ProvenanceLike | null | undefined): boolean {
  return !!p?.aiGenerated;
}

/** True when the content is AI-generated and has not been reviewed yet. */
export function needsReview(p: ProvenanceLike | null | undefined): boolean {
  return !!p?.aiGenerated && p.reviewState === 'unreviewed';
}

/**
 * The provenance badge, or null for human-authored content (no badge). A
 * flagged row always wins over the autonomous/reviewed distinction.
 */
export function provenanceBadge(p: ProvenanceLike | null | undefined): ProvenanceBadge | null {
  if (!p?.aiGenerated) return null;
  if (p.reviewState === 'flagged') return { label: 'AI · flagged', tone: 'danger' };
  if (p.reviewState === 'reviewed') return { label: 'AI · reviewed', tone: 'success' };
  if (p.autonomous) return { label: 'AI · autonomous', tone: 'warning' };
  return { label: 'AI-assisted', tone: 'info' };
}
