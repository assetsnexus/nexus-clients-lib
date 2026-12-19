import { describe, expect, it } from 'vitest';
import { createDataRail } from '../app-kit/data-rail.js';
import { createMockCall, fixtureObjectList, fixtureObjectRow } from './index.js';

const rail = createDataRail({
  packageName: '@acme/work',
  objects: [{ slug: 'generic:task', label: 'Task', direction: 'both', fields: { title: 'title' } }],
});

describe('createMockCall', () => {
  it('routes anx.objects.list to a fixture', async () => {
    const call = createMockCall({
      'anx.objects.list': async () => fixtureObjectList([{ id: 't1', title: 'Task' }]),
    });
    const out = await rail.query({ type: 'generic:task' }, { call });
    expect(out.items).toEqual([{ id: 't1', title: 'Task' }]);
  });

  it('routes anx.objects.get to a fixture', async () => {
    const call = createMockCall({
      'anx.objects.get': async () => fixtureObjectRow({ id: 't1', title: 'Task', providerId: 'acme' }),
    });
    const out = await rail.resolveRefs([{ ref: 'generic:task', id: 't1' }], { call });
    expect(out['generic:task:t1']).toMatchObject({ resolved: true, origin: { kind: 'app', packageName: 'acme' } });
  });

  it('throws when there is no fixture', async () => {
    const call = createMockCall({});
    await expect(call({ command: 'anx.objects.get' })).rejects.toThrow(/No fixture/);
  });
});
