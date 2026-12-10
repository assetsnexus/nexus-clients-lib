import { describe, expect, it } from 'vitest';
import { isAiGenerated, needsReview, provenanceBadge } from './provenance';

describe('provenance badges', () => {
  it('returns no badge for human-authored content', () => {
    expect(provenanceBadge({ aiGenerated: false, autonomous: false, reviewState: 'unreviewed' })).toBeNull();
    expect(isAiGenerated({ aiGenerated: false, autonomous: false, reviewState: 'unreviewed' })).toBe(false);
  });

  it('flags autonomous AI content', () => {
    expect(provenanceBadge({ aiGenerated: true, autonomous: true, reviewState: 'unreviewed' })).toEqual({
      label: 'AI · autonomous',
      tone: 'warning',
    });
  });

  it('marks reviewed AI content', () => {
    expect(provenanceBadge({ aiGenerated: true, autonomous: true, reviewState: 'reviewed' })).toEqual({
      label: 'AI · reviewed',
      tone: 'success',
    });
  });

  it('lets a flagged row win', () => {
    expect(provenanceBadge({ aiGenerated: true, autonomous: false, reviewState: 'flagged' })).toEqual({
      label: 'AI · flagged',
      tone: 'danger',
    });
  });

  it('labels AI-assisted (human in the loop) content', () => {
    expect(provenanceBadge({ aiGenerated: true, autonomous: false, reviewState: 'unreviewed' })).toEqual({
      label: 'AI-assisted',
      tone: 'info',
    });
  });

  it('needsReview is true only for unreviewed AI content', () => {
    expect(needsReview({ aiGenerated: true, autonomous: false, reviewState: 'unreviewed' })).toBe(true);
    expect(needsReview({ aiGenerated: true, autonomous: false, reviewState: 'reviewed' })).toBe(false);
    expect(needsReview({ aiGenerated: false, autonomous: false, reviewState: 'unreviewed' })).toBe(false);
  });
});
