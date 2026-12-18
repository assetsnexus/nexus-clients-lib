import { describe, expect, it } from 'vitest';
import { formatPastConversationTime, pastConversationViews } from './past-conversation-row.js';

const now = new Date('2026-10-15T12:00:00.000Z');

describe('past conversation rows', () => {
  it('shows a title and the last-message time, newest first', () => {
    const views = pastConversationViews(
      [
        {
          conversationId: 'old',
          title: 'Launch plan',
          oneLineSummary: 'Need a date',
          lastMessageAt: '2026-10-14T09:00:00.000Z',
          agentName: 'Brain',
        },
        {
          conversationId: 'new',
          title: 'Budget',
          lastMessageAt: '2026-10-15T11:30:00.000Z',
          agentName: 'Brain',
        },
      ],
      now,
      'en',
    );
    expect(views.map((row) => row.title)).toEqual(['Budget', 'Launch plan']);
    expect(views[1]?.summary).toBe('Need a date');
    expect(views[0]?.timeLabel).not.toBe('');
    expect(views[1]?.timeLabel.toLowerCase()).toContain('yesterday');
  });

  it('does not use the agent name as a title', () => {
    const views = pastConversationViews(
      [{ conversationId: 'bare', agentName: 'Brain', lastMessagePreview: 'Hello there', updatedAt: '2026-10-15T08:00:00.000Z' }],
      now,
      'en',
    );
    expect(views[0]?.title).toBe('Brain');
    expect(views[0]?.summary).toBe('');
  });

  it('prefers the region displayTitle and never renders a raw conversation id', () => {
    const CONVERSATION_ID = '1792316062792-nm26u6zve';
    const views = pastConversationViews(
      [
        { conversationId: CONVERSATION_ID, displayTitle: 'Support thread', title: 'Old title' },
        { conversationId: 'untitled' },
      ],
      now,
      'en',
    );
    expect(views.find((v) => v.id === CONVERSATION_ID)?.title).toBe('Support thread');
    expect(views.find((v) => v.id === 'untitled')?.title).toBe('Untitled conversation');
    expect(views.map((v) => v.title)).not.toContain(CONVERSATION_ID);
  });

  it('keeps a last-message preview as the summary for a named row', () => {
    const views = pastConversationViews(
      [
        {
          conversationId: 'named',
          displayTitle: 'Support thread',
          oneLineSummary: 'Waiting on you',
          lastMessageAt: '2026-10-15T08:00:00.000Z',
        },
      ],
      now,
      'en',
    );
    expect(views[0]?.title).toBe('Support thread');
    expect(views[0]?.summary).toBe('Waiting on you');
  });

  it('formats a same-day time and an older date', () => {
    expect(formatPastConversationTime('2026-10-15T11:05:00.000Z', now, 'en-GB')).toMatch(/\d/);
    expect(formatPastConversationTime('2025-03-02T11:05:00.000Z', now, 'en-GB')).toMatch(/2025/);
  });
});
