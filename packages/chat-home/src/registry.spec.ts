import { describe, expect, it } from 'vitest';
import {
  defineHomeWidget,
  getHomeWidgets,
  registerHomeWidget,
  resetHomeWidgets,
  resolveHomeLayout,
} from './registry.js';
import type { HomeWidgetDefinition, HomeWidgetLoadResult } from './contracts.js';

function widget(id: string, extra: Partial<HomeWidgetDefinition> = {}): HomeWidgetDefinition {
  return defineHomeWidget({
    id,
    titleKey: `t.${id}`,
    async load(): Promise<HomeWidgetLoadResult> {
      return { status: 'empty', data: [] };
    },
    ...extra,
  });
}

describe('home widget registry', () => {
  it('rejects a widget without an id or loader', () => {
    expect(() => defineHomeWidget({ id: '', titleKey: 'x', load: async () => ({ status: 'empty' }) })).toThrow(
      /stable id/,
    );
    expect(() =>
      defineHomeWidget({ id: 'x', titleKey: 'x', load: undefined as never }),
    ).toThrow(/load\(\)/);
  });

  it('orders by definition order then id', () => {
    resetHomeWidgets();
    registerHomeWidget(widget('b', { order: 20 }));
    registerHomeWidget(widget('a', { order: 10 }));
    registerHomeWidget(widget('c'));
    expect(resolveHomeLayout().map((w) => w.id)).toEqual(['a', 'b', 'c']);
  });

  it('honours hidden and explicit order, and hidden always wins', () => {
    resetHomeWidgets();
    registerHomeWidget(widget('a', { order: 10 }));
    registerHomeWidget(widget('b', { order: 20 }));
    registerHomeWidget(widget('c', { order: 30 }));
    const layout = resolveHomeLayout({ widgets: ['c', 'a'], hidden: ['a'] });
    expect(layout.map((w) => w.id)).toEqual(['c', 'b']);
  });

  it('lets an explicit listing opt in a widget that is not visible by default', () => {
    resetHomeWidgets();
    registerHomeWidget(widget('a'));
    registerHomeWidget(widget('secret', { defaultVisible: false }));
    expect(resolveHomeLayout().map((w) => w.id)).toEqual(['a']);
    expect(resolveHomeLayout({ widgets: ['secret', 'a'] }).map((w) => w.id)).toEqual([
      'secret',
      'a',
    ]);
  });

  it('applies config.order overrides', () => {
    resetHomeWidgets();
    registerHomeWidget(widget('a', { order: 10 }));
    registerHomeWidget(widget('b', { order: 20 }));
    expect(resolveHomeLayout({ order: { a: 99 } }).map((w) => w.id)).toEqual(['b', 'a']);
  });

  it('drops duplicate registrations, keeping the latest', () => {
    resetHomeWidgets();
    registerHomeWidget(widget('a', { titleKey: 'first' }));
    registerHomeWidget(widget('a', { titleKey: 'second' }));
    expect(getHomeWidgets()).toHaveLength(1);
    expect(getHomeWidgets()[0].titleKey).toBe('second');
  });
});
