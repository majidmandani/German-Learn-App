# `services/audio` — recording, playback, TTS

Built once in Phase E and reused by pronunciation, listening exercises and textbook audio.

Responsibilities:
- **Playback:** single shared player (Web Audio / `<audio>`), so two modules never fight over output.
- **Recording:** `AudioWorklet` capture at fixed 16 kHz mono → `MediaRecorder` or manual PCM → WAV
  `Blob`, stored via `assets`.
- **Devices:** enumerate inputs, react to `devicechange`, persist the preferred device in `settings`.
- **TTS:** `speechSynthesis` with offline Windows voices first; a provider swap later must not
  change call sites.

**Desktop note:** microphone permission is requested in the Electron main process
(`session.setPermissionRequestHandler`); this folder only *uses* the stream.
See risks R4.
