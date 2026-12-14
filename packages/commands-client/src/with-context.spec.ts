import { describe, expect, it } from 'vitest';
import { NexusClient } from './client.js';
import { createInMemoryTransport, fixtureOk } from './testing/index.js';
import { StaticTokenProvider } from './token-provider.js';

function clientCapturing(envelopes: any[]): NexusClient {
  return new NexusClient({
    baseUrl: 'https://test.local',
    tokenProvider: new StaticTokenProvider('test-token'),
    transport: createInMemoryTransport({
      'anx.crm.project.list': (envelope: any) => {
        envelopes.push(envelope);
        return fixtureOk({ items: [] });
      },
    }),
    maxRetries: 0,
  });
}

describe('NexusClient.withContext', () => {
  it('injects identity.orgId and metadata.routing.targetOrgId', async () => {
    const envelopes: any[] = [];
    const base = clientCapturing(envelopes);
    const scoped = base.withContext({ orgId: 'sphere-1' });

    const res = await scoped.send('anx.crm.project.list', {});
    expect(res.ok).toBe(true);
    expect(envelopes[0].identity.orgId).toBe('sphere-1');
    expect(envelopes[0].metadata.routing.targetOrgId).toBe('sphere-1');
  });

  it('leaves the base client unscoped', async () => {
    const envelopes: any[] = [];
    const base = clientCapturing(envelopes);
    base.withContext({ orgId: 'sphere-1' });
    await base.send('anx.crm.project.list', {});
    expect(envelopes[0].identity?.orgId).toBeUndefined();
    expect(envelopes[0].metadata).toBeUndefined();
  });

  it('carries an explicit nodeSlug and lets explicit routing win', async () => {
    const envelopes: any[] = [];
    const base = clientCapturing(envelopes);
    const scoped = base.withContext({ orgId: 'sphere-1', nodeSlug: 'node-a' });
    await scoped.send('anx.crm.project.list', {}, { metadata: { routing: { hop: 1 } } });
    expect(envelopes[0].metadata.routing).toMatchObject({
      targetOrgId: 'sphere-1',
      nodeSlug: 'node-a',
      hop: 1,
    });
  });
});
