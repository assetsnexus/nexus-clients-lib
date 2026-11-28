import { describe, expect, it } from 'vitest';
import {
  mergeParticipantPresenceV1,
  parseParticipantPresenceV1,
} from './participant-presence.js';

describe('ParticipantPresenceV1 profilePictureIndex', () => {
  it('parses an integer picture index', () => {
    const doc = parseParticipantPresenceV1({ vrmUrl: null, profilePictureIndex: 2 });
    expect(doc?.profilePictureIndex).toBe(2);
  });

  it('parses an explicit null (clear)', () => {
    const doc = parseParticipantPresenceV1({ profilePictureIndex: null });
    expect(doc?.profilePictureIndex).toBeNull();
  });

  it('ignores a non-integer value', () => {
    const doc = parseParticipantPresenceV1({ profilePictureIndex: 'x' });
    expect(doc?.profilePictureIndex).toBeUndefined();
  });

  it('merges the picture index alongside the VRM overwrite', () => {
    const base = parseParticipantPresenceV1({ vrmUrl: 'https://cdn/a.vrm' });
    const merged = mergeParticipantPresenceV1(base, {
      vrmUrl: null,
      profilePictureIndex: 1,
    });
    expect(merged.vrmUrl).toBeNull();
    expect(merged.profilePictureIndex).toBe(1);
  });

  it('keeps the base index when the patch omits it', () => {
    const base = parseParticipantPresenceV1({ profilePictureIndex: 3 });
    const merged = mergeParticipantPresenceV1(base, { vrmUrl: 'https://cdn/a.vrm' });
    expect(merged.profilePictureIndex).toBe(3);
  });
});
