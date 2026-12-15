# @nexus/inference-core

A thin, provider-generic AI client. One call site for chat + embeddings.

- Uses **Nexus AI** (`NEXUS_AI_API_URL` / `NEXUS_AI_API_KEY`) when configured.
- Falls back to a local provider key (`MISTRAL_API_KEY`, `OPENAI_API_KEY`,
  `DEEPSEEK_API_KEY`, `ANTHROPIC_API_KEY`) when Nexus is down or billing fails.
- Apps can keep using `MISTRAL_API_KEY` / `OPENAI_API_KEY`; this module wraps them.
- **Preference lists** pick the first available model per use case.
- **Local sidecar models** are tried before Nexus.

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

```ts
const ai = createInference({
  profiles: [
    { id: 'chat-normal', capability: 'chat', models: ['gpt-5', 'sonnet', 'deepseek-4.1-flash'] },
    { id: 'chat-heavy', capability: 'chat', models: ['fable', 'opus', 'gpt-6-astra'] },
    { id: 'knowledge-indexing', capability: 'embeddings', models: ['local-qwen3-embedding', 'mistral-embed'] },
  ],
  aliases: [{ id: 'fast', target: 'deepseek-4.1-flash' }],
});

await ai.chat({ profile: 'chat-normal', messages: [...] });
await ai.embeddings({ profile: 'knowledge-indexing', input: [...] });
```

Each candidate is resolved local → Nexus → env; a 404 (model not served) moves to
the next candidate. An inline `models: [...]` wins over `profile`.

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

`fallbackWithBillTo: 'never'` disables the degraded-mode fallback;
`noFallbackCodes` forces a code terminal.

## Manual calls (`resolveEndpoint`)

```ts
const ep = await ai.resolveEndpoint({
  capability: 'embeddings',
  model: 'mistral-embed',
  billTo: { subscriptionId: 'sub_123' }, // optional
});
// { provider, baseUrl, apiKey, headers, model }
```

With `billTo` it resolves to the Nexus proxy key; without it, to the env provider.

## Config (all optional)

```ts
createInference({
  nexus: { baseUrl, apiKey, filters, enabled },
  fallback: { mistralApiKey, openaiApiKey, openaiBaseUrl, deepseekApiKey, anthropicApiKey },
  prefer: 'nexus' | 'local' | 'auto',
  fallbackOn: 'network' | 'billing' | 'all' | (err) => boolean,
  fallbackWithBillTo: 'network-only' | 'never' | 'all',
  noFallbackCodes: ['SUBSCRIPTION_REQUIRED'],
  models: { nexus: 'mistral-small-latest', mistral: 'mistral-small-latest' },
  embeddingModels: { nexus: 'mistral-embed', mistral: 'mistral-embed' },
  localModels: [...],
  profiles: [...],
  aliases: [...],
  fetchImpl, env,
});
```

`NEXUS_AI_API_ENABLED=false` (or `NEXUS_AI_FORCE_DOWN=true`) disables Nexus
(simulates down). `fallbackOn` defaults to `all` (network, 5xx, 401/402/403,
404). A tenant subscription error (the user did not pay) is **not** the app's own
usage; put its code in `noFallbackCodes` so the app does not silently cover it.
