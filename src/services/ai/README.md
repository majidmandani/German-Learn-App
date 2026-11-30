# `services/ai` — AI provider integration

One abstraction, many providers. **No module ever imports an SDK from here directly.**

```
AiProvider            interface: chat(messages, opts), embed(texts), assessSpeech?(...)
├── openAiProvider    (Phase F — writing evaluation, hints, explanations)
├── offlineProvider   (stub that fails explicitly — never returns fake content)
└── speechProvider    (Phase E — Azure Speech / offline whisper; decided by R3)
```

Rules:
- API keys are read **only** server-side (route handler or Electron main), never `NEXT_PUBLIC_*`.
- Prompt templates live here, not inside modules — prompts are product logic, version them.
- Responses that cost money are cached by content hash and written back once
  (`exercise_attempts.feedback_json`), never re-derived while rendering.
- Every provider failure surfaces as a typed error; UI shows "AI unavailable", never a blank screen.
