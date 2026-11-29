import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The dashboard is rendered outside `NexusChatApp` by some hosts (the desktop
 * Home tab), so these selectors are the only thing that styles it. A dropped
 * block previously left every applet as an unstyled native button.
 */
const css = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '../styles.css'),
  'utf8',
);

describe('home applet stylesheet', () => {
  it('ships the base layout and card selectors', () => {
    for (const selector of [
      '.nexus-chat-home {',
      '.nexus-chat-home__grid',
      '.nexus-chat-home__card',
      '.nexus-chat-home__list',
      '.nexus-chat-home__row',
      '.nexus-chat-home__avatar',
      '.nexus-chat-home__logo',
    ]) {
      expect(css, `missing ${selector}`).toContain(selector);
    }
  });

  it('ships the interaction selectors (mark read / show all / retry)', () => {
    for (const selector of [
      '.nexus-chat-home__linkbtn',
      '.nexus-chat-home__showall',
      '.nexus-chat-home__switch',
      '.nexus-chat-applet-error',
      '.nexus-chat-review',
      '.nexus-chat-review__actions',
    ]) {
      expect(css, `missing ${selector}`).toContain(selector);
    }
  });
});
