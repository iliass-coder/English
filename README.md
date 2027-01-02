# Word Randomizer + offline speaking practice

## Current practice interface

The speaking and Québec listening screens now offer simplified, unsaved exercises. Québec French includes listening comprehension, dictation, spoken retelling, and links to learner-oriented videos. Recordings are local, authentic Québec voices and are mainly advanced; videos require internet access. The previous progress data is not deleted, but the new interface does not use it. The sections below describe the earlier implementation and its underlying content and infrastructure; references to history, progress, recording, filters, and backup controls no longer describe the current interface.

Run `npm ci`, then `npm start`. Open `http://localhost:8080/` for the existing word application or `http://localhost:8080/speaking/` for speaking practice. `PORT` is optional and defaults to 8080.

Advanced Quebec French Listening Comprehension is available at `http://localhost:8080/listening/`. It reuses the interface and vocabulary collection, adds authentic local MP3 listening, and keeps its own progress. See [the listening implementation and licensing report](listening/README.md) for the actual collection, access blockers, offline use and reusable Python/FFmpeg import pipeline.

## Existing application and integration

The existing application is a single HTML document with inline CSS and JavaScript, a green/gray visual identity, and direct DOM event handlers. Its random word selection mixes My Words and Oxford 3000 equally, independently of bank size. It provides definition reveal, browser pronunciation, images, search, and add/edit/delete forms. It fetches word banks from the existing GitHub repository; the Express server retains its GitHub-backed mutation routes and image uploads. There was no exercise engine, statistics service, local vocabulary collection, or test suite.

The original screen, word lists, pronunciation, randomisation and mutation routes are preserved. Changes to that screen are limited to two navigation links. The server additionally accepts the hosting provider's `PORT`. The new speaking feature adds no runtime dependencies, AI integration, API keys, or external requests. Existing word-management network requirements remain as before.

## Speaking architecture

- `speaking/core.js`: shared content validation, independent language/type pools, shuffle without replacement, persistence helpers, statistics, and an elapsed-time countdown. Usable in both browser and Node tests.
- `speaking/app.js`: shared English interface for both languages, explicit reading/preparation/speaking/review phases, localized instructional text, review gates, history, manual ratings, expression collection, dashboard, and backup tools.
- `speaking/recordings.js`: optional `getUserMedia`/`MediaRecorder` audio, saved as Blobs in IndexedDB. Streams are stopped after attempts; pause/resume follows the timer. Playback URLs are revoked when leaving review.
- `content/*.json`: ready-to-use, self-contained content. English reformulation: **52**; French reformulation: **50**; English impromptu: **50**; French impromptu: **50**. Total: **202**. Each includes five expressions with definitions and examples; phrase reuse across related topics is intentional. French texts were authored independently.
- `content/source/`: editable editorial text and two curated expression glossaries. Headers supply title, category, difficulty and an explicit stable ID. Each four-line reformulation record supplies a passage, separated key ideas, and an independently worded model. Each five-line impromptu record supplies a question, three angles, a model and a follow-up. Blank lines separate exercises. Preserve existing IDs when editing or reordering records, and assign new IDs to additions; the compiler never derives IDs from position.
- `scripts/build-content.js`: deterministic compilation of authored sources, never runtime prose generation. Validation rejects duplicate IDs/prompts, missing fields, invalid levels, incorrect lengths and incomplete expressions. Impromptu models must contain 100–150 whitespace-delimited words; passages must contain 80–150.
- `speaking/sw.js`: caches only the speaking workspace and all four banks. The build fingerprints its cache version from assets so new deployments invalidate old bundles. It does not intercept the original word screen or change its server routes.

Progress uses the isolated `wordrandom.speaking.v1` localStorage key. Each pool persists its randomized order, seen cycle, current exercise, filters, statuses and attempts. Switching filters preserves records. A filtered cycle reshuffles only after every eligible item has been seen, retaining noneligible history; immediate boundary repeats are avoided unless there is only one eligible item. Intentional retries do not consume selection entries. Completion is manual, and no automatic speaking scores are produced.

The original vocabulary data is a server-managed English word bank, not a local learner collection. Speaking expressions therefore use one shared local collection linked from the original screen. Each entry contains the expression, language, definition, example, source, date, and level. Saving a phrase twice in the same language is idempotent.

The dashboard reports completion, remaining items, speaking time today/over the last seven days/in total, local-calendar-day streaks, repeat attempts, saved expressions, difficulty breakdowns and self-rating history. Paused time and preparation/reading are excluded. Timer restarts preserve time already actually spent speaking. Interrupted attempts resume paused with review hidden.

## Validation and build

```
npm test
npm run validate:content
npm run build
```

The build checks JavaScript syntax and creates a static `dist/` from an explicit allowlist. It includes the original word screen and data, images, speaking assets and exercise JSON. It excludes environment files, server credentials, dependencies, tests and editorial sources. Deploy the repository through the existing Express hosting setup, or host `dist/` as static files. Both subdirectory and origin-root URLs work through relative paths.

Node tests cover all banks, editorial uniqueness, validation failures, multiple shuffle cycles, restart persistence, four-pool isolation, retries, category/level filtering and exhaustion, resets, timers, streaks, manual scores, corrupt storage and quota failures. Browser scenarios additionally exercise review gating, original removal, countdown transitions, follow-ups, vocabulary, ratings, histories, offline reload, narrow layouts, microphone-denial fallback and actual MediaRecorder/IndexedDB operations with synthetic local audio.

## Offline use and limits

Open the speaking workspace once over HTTPS or localhost and wait for **Ready offline**. All four banks then remain available offline. An initial installation requires connectivity to retrieve the application files. There is no speech recognition, automated fluency assessment, or upload of recordings.

Progress and audio belong to this browser and origin. Clearing browser data can erase them; private browsing and full storage can prevent saving. JSON backups include progress, ratings and expressions; download recordings separately using each attempt's link. Restore does not import audio. Audio recording requires a supported browser, a secure context and microphone permission. Unsupported or denied recording leaves timer practice usable. Keep the page open until an attempt finishes to ensure its audio is stored; interrupted timing is checkpointed locally. System sleep and suspended tabs may delay the notification until the page runs again.

Additional languages require a language entry, translated instructions, and two new content banks; the timer, selection and recording engines remain shared. Adding a new category also requires its five authored glossary entries.
