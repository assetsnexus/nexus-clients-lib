# @nexus/inference-core

A thin, provider-generic AI client. One call site for chat + embeddings.

- Uses **Nexus AI** (`NEXUS_AI_API_URL` / `NEXUS_AI_API_KEY`) when configured.
- Falls back to a local provider key (`MISTRAL_API_KEY`, `OPENAI_API_KEY`,
  `DEEPSEEK_API_KEY`, `ANTHROPIC_API_KEY`) when Nexus is down or billing fails.
- Apps can keep using `MISTRAL_API_KEY` / `OPENAI_API_KEY`; this module wraps them.

```ts
import { createInferenceClient } from '@nexus/inference-core';

const ai = createInferenceClient(); // reads the env
const chat = await ai.chat({ messages: [{ role: 'user', content: 'Hi' }] });
const emb = await ai.embeddings({ input: ['hello'], dimensions: 1024 });
```

Config (all optional):

```ts
createInferenceClient({
  nexus: { baseUrl, apiKey, filters },
  fallback: { mistralApiKey, openaiApiKey, deepseekApiKey, anthropicApiKey },
  prefer: 'nexus' | 'local',
  fallbackOn: 'network' | 'billing' | 'all' | (err) => boolean,
  noFallbackCodes: ['SUBSCRIPTION_REQUIRED'],
  models: { nexus: 'mistral-small-latest', mistral: 'mistral-small-latest' },
  embeddingModels: { nexus: 'mistral-embed', mistral: 'mistral-embed' },
});
```

`fallbackOn` defaults to `all` (network, 5xx, 401/402/403). A tenant
subscription error (the user did not pay) is **not** the app's own usage; put its
code in `noFallbackCodes` so the app does not silently cover it.
