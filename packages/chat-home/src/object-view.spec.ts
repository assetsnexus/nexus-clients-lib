import { afterEach, describe, expect, it } from 'vitest';
import {
  fillObjectViewPath,
  getHomeObjectViewResolvers,
  registerHomeObjectViewResolver,
  resetHomeObjectViewResolvers,
  resolveHomeObjectView,
} from './object-view.js';

afterEach(() => resetHomeObjectViewResolvers());

const ref = {
  id: 't1',
  type: 'generic:task',
  kind: 'task',
  appId: 'self',
  providerId: 'self',
};

describe('home object view resolvers', () => {
  it('runs the lowest priority resolver that accepts the object', async () => {
    registerHomeObjectViewResolver({ id: 'b', priority: 20, resolve: () => '/b' });
    registerHomeObjectViewResolver({
      id: 'a',
      priority: 10,
      canResolve: (value) => value.appId === 'self',
      resolve: () => '/notes?open=t1',
    });
    await expect(resolveHomeObjectView(ref)).resolves.toBe('/notes?open=t1');
    expect(getHomeObjectViewResolvers().map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('skips a throwing or empty resolver', async () => {
    registerHomeObjectViewResolver({
      id: 'broken',
      resolve: () => {
        throw new Error('nope');
      },
    });
    registerHomeObjectViewResolver({ id: 'empty', resolve: () => null });
    registerHomeObjectViewResolver({ id: 'ok', resolve: async () => '/ok' });
    await expect(resolveHomeObjectView(ref)).resolves.toBe('/ok');
  });

  it('returns null when no resolver accepts the object', async () => {
    registerHomeObjectViewResolver({
      id: 'other',
      canResolve: (value) => value.appId === 'other',
      resolve: () => '/other',
    });
    await expect(resolveHomeObjectView(ref)).resolves.toBeNull();
  });

  it('unregisters a resolver', async () => {
    const off = registerHomeObjectViewResolver({ id: 'x', resolve: () => '/x' });
    off();
    await expect(resolveHomeObjectView(ref)).resolves.toBeNull();
  });
});

describe('fillObjectViewPath', () => {
  it('fills and encodes the id placeholder', () => {
    expect(fillObjectViewPath('/notes?open={id}', 'a/b c')).toBe('/notes?open=a%2Fb%20c');
    expect(fillObjectViewPath('/tasks/{id}/edit', 't1')).toBe('/tasks/t1/edit');
  });
});
