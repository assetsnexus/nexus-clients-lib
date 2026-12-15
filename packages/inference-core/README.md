# @nexus/inference-core

A thin, provider-generic AI client. One call site for chat + embeddings.

- Uses **Nexus AI** (`NEXUS_AI_API_URL` / `NEXUS_AI_API_KEY`) when configured.
- Falls back to a local provider key (`MISTRAL_API_KEY`, `OPENAI_API_KEY`,
  `DEEPSEEK_API_KEY`, `ANTHROPIC_API_KEY`) when Nexus is down or billing fails.
- Apps can keep using `MISTRAL_API_KEY` / `OPENAI_API_KEY`; this module wraps them.
- **Preference lists** pick the first available model per model type.
- **Local sidecar models** are tried before Nexus.
- **Fluent builder** for `billTo`, `compliance`, timeouts and events.

```ts
import { createInference } from '@nexus/inference-core';

const ai = createInference(); // reads the env
const chat = await ai.chat({ messages: [{ role: 'user', content: 'Hi' }] });
const emb = await ai.embeddings({ input: ['hello'], dimensions: 1024 });
```

## Zero-change migration

Point the existing env at a Nexus proxy key; no code change:

```bash
MISTRAL_API_URL=https://<region>/api/v1
MISTRAL_API_KEY=anx-pk_...
```

Keep the old key under a different name to retain a fallback:

```bash
NEXUS_AI_API_URL=https://<region>/api/v1
NEXUS_AI_API_KEY=anx-pk_...
MISTRAL_API_KEY=sk-...        # used only when Nexus is down
```

## Preference lists (profiles)

Keyed by model type, then by name. Each profile is an ordered model list.

```ts
const ai = createInference({
  profiles: {
    completion: {
      'chat-normal': { models: ['gpt-5', 'sonnet', 'deepseek-4.1-flash'] },
      'chat-heavy':  { models: ['fable', 'opus', 'gpt-6-astra'] },
    },
    embeddings: {
      'knowledge-indexing': { models: ['local-qwen3-embedding', 'mistral-embed'] },
    },
  },
  aliases: [{ id: 'fast', target: 'deepseek-4.1-flash' }],
});

await ai.chat({ profile: 'chat-normal', messages: [...] });
await ai.embeddings({ profile: 'knowledge-indexing', input: [...] });
```

A profile or candidate can carry `parameters`, `compliance` and `enforcement`:

```ts
profiles: {
  completion: {
    'chat-heavy': {
      models: [
        { model: 'fable', parameters: { reasoning: 'high' } },
        { model: 'opus', compliance: { regionPacks: ['EU'], enforcement: 'preferred' } },
      ],
    },
  },
}
```

Each candidate is resolved local → Nexus → env; a 404 (model not served) moves to
the next candidate. An inline `models: [...]` wins over `profile`.

## Fluent builder

```ts
await ai
  .chat()
  .profile('chat-normal')
  .user('Summarise this')
  .parameters({ temperature: 0.2 })
  .billTo({ subscriptionId: 'sub_123' })
  .compliance({ regionPacks: ['EU'], enforcement: 'preferred' })
  .timeout(15_000)
  .onTimeout((err) => log.warn(err))
  .onUsage((u) => meter.record(u))
  .run();
```

## Local sidecar models

```ts
ai.config.registerModel({
  id: 'local-qwen3-embedding',
  capability: 'embeddings',
  baseUrl: 'http://localhost:8080/v1',
  apiKey: process.env.LOCAL_EMBED_KEY,
  models: ['qwen3-embedding-8b'],
  dimensions: 4096,
});
```

## Compliance filters

```ts
await ai.chat({
  messages: [...],
  compliance: { countries: ['DE'], regionPacks: ['EU'], compliances: ['bsi_c5'], enforcement: 'preferred' },
});
```

`enforced` fails when no route satisfies the filter; `preferred` falls back to the
normal full route set (the key's own fence and org settings still apply). An empty
`hostedCountries` on a provider means **Global/any**.

## Billing per call (`billTo`)

```ts
await ai.chat({ messages: [...], billTo: { subscriptionId: 'sub_123' } });
```

| `billTo` | Nexus error | Behaviour |
|---|---|---|
| absent | network / 5xx | fall back to env keys |
| absent | billing (401/402/403) | fall back to env keys |
| present | network / 5xx | fall back by default (`network-only`) |
| present | billing | **terminal** — the app must not silently pay for the user |

Set `billToBillingFailure: 'platform-fallback'` to opt into the app paying for a
user whose subscription failed. A `billing-fallback` event (and an
`onBillingFallback` handler, config-level or per call) reports the billTo, the
error and the platform provider that paid, so the platform can track the cost:

```ts
const ai = createInference({ billToBillingFailure: 'platform-fallback' });
ai.on('billing-fallback', (e) => ledger.recordPlatformPaid(e.billTo, e.platformProvider));

await ai.chat().billTo({ subscriptionId: 'sub_123' }).user('Hi')
  .onBillingFallback((e) => ledger.record(e))
  .run();
```

## Events

```ts
ai.on('usage', (e) => meter.record(e));
ai.onEvent((e) => { /* request | response | error | fallback | usage */ });
```

## Manual calls (`resolveEndpoint`)

```ts
const ep = await ai.resolveEndpoint({
  capability: 'embeddings',
  model: 'mistral-embed',
  billTo: { subscriptionId: 'sub_123' }, // optional
});
// { provider, baseUrl, apiKey, headers, model }
```

## Web search, fetch, research

Web search is an ANX command, so it needs a command client (a `NexusClient`):

```ts
const ai = createInference({ client: nexusClient });
const search = await ai.webSearch({ query: 'nexus', billTo: { subscriptionId: 'sub_123' } });
const page = await ai.webFetch({ url: search.results[0].link });
const research = await ai.research({ query: 'What is Nexus?', profile: 'chat-normal' });
```

`billTo` bills the search on the same rail as model calls. Without a command
client, `webSearch`/`webFetch` throw.

## Config (all optional)

```ts
createInference({
  nexus: { baseUrl, apiKey, filters, enabled },
  fallback: { mistralApiKey, openaiApiKey, openaiBaseUrl, deepseekApiKey, anthropicApiKey },
  prefer: 'nexus' | 'local' | 'auto',
  fallbackOn: 'network' | 'billing' | 'all' | (err) => boolean,
  fallbackWithBillTo: 'network-only' | 'never' | 'all',
  noFallbackCodes: ['SUBSCRIPTION_REQUIRED'],
  circuitBreaker: { failureThreshold: 3, cooldownMs: 30_000 },
  models: { nexus: 'mistral-small-latest', mistral: 'mistral-small-latest' },
  embeddingModels: { nexus: 'mistral-embed', mistral: 'mistral-embed' },
  localModels: [...],
  profiles: { completion: {...}, embeddings: {...} },
  aliases: [...],
  onEvent: (e) => {},
  fetchImpl, env,
});
```

`NEXUS_AI_API_ENABLED=false` (or `NEXUS_AI_FORCE_DOWN=true`) disables Nexus
(simulates down). After `failureThreshold` consecutive Nexus failures the circuit
opens for `cooldownMs`, so a down Nexus does not cost a timeout on every request.
