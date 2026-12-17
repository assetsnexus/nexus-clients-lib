import { describe, expect, it } from 'vitest';
import { loadViewerPreview } from './load-preview.js';
import { PREVIEW_KIND, detectPreviewKind } from './preview-kind.js';

const deps = {
  purify: { sanitize: (dirty: string) => dirty },
  parseMarkdown: (src: string) => src,
};

describe('detectPreviewKind media', () => {
  it('detects audio by content type and by extension', () => {
    expect(detectPreviewKind('audio/wav', 'recording.wav')).toBe(PREVIEW_KIND.AUDIO);
    expect(detectPreviewKind(null, 'recording.wav')).toBe(PREVIEW_KIND.AUDIO);
    expect(detectPreviewKind('audio/mpeg', 'track.mp3')).toBe(PREVIEW_KIND.AUDIO);
    // The shared `.webm` extension follows the content type.
    expect(detectPreviewKind('audio/webm', 'recording.webm')).toBe(PREVIEW_KIND.AUDIO);
  });

  it('detects video by content type and by extension', () => {
    expect(detectPreviewKind('video/mp4', 'clip.mp4')).toBe(PREVIEW_KIND.VIDEO);
    expect(detectPreviewKind(null, 'clip.mp4')).toBe(PREVIEW_KIND.VIDEO);
    expect(detectPreviewKind('video/webm', 'clip.webm')).toBe(PREVIEW_KIND.VIDEO);
    expect(detectPreviewKind(null, 'clip.mov')).toBe(PREVIEW_KIND.VIDEO);
  });
});

describe('loadViewerPreview media', () => {
  it('streams audio from its URL without buffering the file', async () => {
    await expect(
      loadViewerPreview(
        {
          id: 'a1',
          name: 'recording.wav',
          mimeType: 'audio/wav',
          url: 'https://files.example/a1.wav',
        },
        deps,
      ),
    ).resolves.toEqual({ kind: 'audio', objectUrl: 'https://files.example/a1.wav' });
  });

  it('streams video from its URL without buffering the file', async () => {
    await expect(
      loadViewerPreview(
        {
          id: 'v1',
          name: 'clip.mp4',
          mimeType: 'video/mp4',
          url: 'https://files.example/v1.mp4',
        },
        deps,
      ),
    ).resolves.toEqual({ kind: 'video', objectUrl: 'https://files.example/v1.mp4' });
  });
});
