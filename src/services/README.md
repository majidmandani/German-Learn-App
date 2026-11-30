# `src/services/` — cross-module capabilities

Shared machinery, each behind a plain TypeScript interface defined next to its implementation.
Modules depend on the *interface*, never on a concrete SDK — that is what makes the AI provider,
the speech vendor, and the desktop shell replaceable without touching module code.

| Directory | Responsibility |
| --- | --- |
| [`ai/`](./ai/) | LLM chat/embeddings + speech assessment adapters, prompts, response caching |
| [`audio/`](./audio/) | playback, microphone recording, device enumeration, WAV encoding, TTS |
| [`documents/`](./documents/) | PDF/EPUB parsing, text extraction, OCR |
| [`tasks/`](./tasks/) | resumable background jobs (imports, batch scoring) |

**Allowed imports:** `@/core`, `@/data`, `@/db`, `node:*`, `electron`, vendor SDKs.
**Forbidden:** React, `@/ui`, other `modules/*` folders.
