# Codex Notes

## Project Overview

Loudness Queue is a local-first iPhone PWA for importing WAV files, storing originals in OPFS, measuring Integrated LUFS, attenuating only loud tracks, and building a temporary playback queue.

## Directory Responsibilities

- `src/app`: React app shell, providers, service construction, routes.
- `src/storage`: IndexedDB repositories, OPFS track store, storage cleanup and integrity checks.
- `src/import`: file import transactions and incremental SHA-256.
- `src/wav`: WAV parsing and chunked PCM decoding.
- `src/analysis`: analysis queue, Worker client, Worker implementation, libebur128 WASM facade.
- `src/audio`: HTMLAudioElement/Web Audio playback, gain, Media Session, recovery.
- `src/queue`: queue operations and persistence throttling.
- `src/features`: UI screens.
- `tests`: unit and e2e tests.
- `vendor/libebur128`: fixed upstream libebur128 source.

## Coding Rules

- Keep storage, analysis, playback, queue, and UI separated.
- Do not read an entire WAV into one ArrayBuffer for import, hashing, PCM conversion, or analysis.
- Never apply positive gain. Use `calculateGainDB()` and keep `linearGain <= 1`.
- Do not use compressors, limiters, re-encoding, or WAV mutation.
- Do not send audio, filenames, or telemetry to external services.
- Do not add runtime CDN code, external APIs, analytics, ads, accounts, or cloud sync.
- Service Worker cache cleanup must only touch app shell caches. Never delete OPFS or IndexedDB from SW code.
- Analysis cache deletion must delete only `AnalysisCacheRecord`. It must not delete Track, OPFS WAVs, registered LUFS values, queue, position, or settings.
- Track deletion must upsert the registered LUFS into AnalysisCache before deleting the Track.

## Commands

```bash
pnpm install
pnpm dev
pnpm build:wasm
bash scripts/verify-wasm.sh
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test
pnpm build
pnpm verify
pnpm test:e2e
```

## Test Policy

Add focused tests for:

- Gain calculation and finite input rejection
- SHA-256 identity and chunk boundary behavior
- WAV parser chunk handling and unsupported formats
- Analysis cache key reuse and LRU behavior
- Queue operations, duplicate tracks, repeat modes, and restoration
- Deletion boundaries between Track, OPFS files, AnalysisCache, QueueState, and Settings

Use generated WAV fixtures only. Do not commit copyrighted audio.

## Completion Checklist

- `pnpm install`, `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm test`, and `pnpm build` pass.
- `pnpm build:wasm` and `scripts/verify-wasm.sh` pass in an Emscripten-enabled environment.
- No positive gain path exists.
- Import and analysis stay chunked.
- OPFS and IndexedDB roles remain separate.
- Cache deletion preserves registered tracks and WAV files.
- README documents any real platform constraints.
- iPhone PWA behavior is manually checked before release.
