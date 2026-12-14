# Advanced Quebec French Listening Comprehension

Open `/listening/` from Word Randomizer or Speaking practice. The interface stays in
English; recordings, questions, transcript explanations and practice instructions
are French. Play the clip, summarise without a transcript, answer three questions,
then reveal the review. Replay, seeking, 0.75×/1×/1.25× speeds, optional dictation,
bookmarks and intentional retries work locally.

## Collection and limitations

The curated bank contains **26 distinct, non-overlapping, 30–60 second clips**:

| Source | Clips | What is documented |
| --- | ---: | --- |
| Silencio Network, Global French Speech | 12 | Nine originals; native French and Quebec variety are contributor self-reports. Montréal, Québec City and rural Quebec labels; adult age bands 18–24 through 45–59. Prompted spontaneous monologues. |
| PodGA episode 2 | 14 | Professional interview and round-table excerpts. Publisher documents Quebec professional context. Individual first languages, ages and exact regional accents are not documented and are not inferred. |

The requested target of 200 suitable clips **has not been reached**. This is a
starter collection, not a claim to 200 private, informal native-speaker conversations.
The professional excerpts broaden speaker interaction but are narrower in context
than everyday conversation. The source dataset supplies only a small Quebec sample;
short originals were not extended, concatenated or repeated to inflate the count.

Recordings are authentic source audio, encoded as mono MP3 at 80 kbit/s. Original
voices and speaking speed are preserved. ASR drafts were compared using local
Whisper small and large-v3-turbo and, where available, the supplier's transcript.
Transcripts preserve informal vocabulary, discourse markers and nonstandard
constructions. The standard French version is separate. Uncertain passages are
marked explicitly, excluded from required answers, and never filled with invented
words. **Transcripts have not been certified by a human native-speaker reviewer.**
They should receive that review before being treated as authoritative reference text.

## Investigated sources and specific blockers

All five requested sources were investigated first, on 2026-12-13:

| Source | Finding / why it was not bundled |
| --- | --- |
| [TalkBank CallFriend](https://talkbank.org/ca/access/CallFriend/fra-q.html) | Best match for unscripted conversations. Its [ground rules](https://talkbank.org/0share/rules.html) specifically require case-by-case contributor permission for web redistribution of media. That permission is not available; no restricted media was downloaded. |
| [LDC2019S18](https://catalog.ldc.upenn.edu/LDC2019S18) | Catalog returned a maintenance notice. Access to recordings and permission for app redistribution were not established; no purchase or login was bypassed. |
| [Sors ton vocal !](https://fdlq.recherche.usherbrooke.ca/corpus/corpus-sors-ton-vocal.html) | Description lists 912 messages with partially restricted access and no speaker demographics. It does not grant permission to download/excerpt/re-host the corpus. No restricted recordings were obtained. |
| [Silencio](https://huggingface.co/datasets/SilencioNetwork/global-french-speech) | Explicit CC BY-NC 4.0; sample of 50 recordings across all varieties, including 20 Quebec-labelled speakers. Only nine native Quebec originals satisfied the 30-second minimum. Two longer originals supplied additional disjoint excerpts, for 12 clips total. Source ASR is not human-reviewed. |
| [maprofdefrançais](https://maprofdefrancais.ca/dialogues-audios/) | Audio availability is not permission to re-host it. [Terms](https://maprofdefrancais.ca/conditions-dutilisation/) describe personal study and reserve copyright; no app-bundling grant was found. These are also scripted teaching dialogues. |

Additional alternatives were checked: Common Voice scripted speech does not match
the spontaneous-conversation requirement; its current spontaneous-speech listing
forbids re-hosting/re-sharing. CEREALES consists of commission hearings rather than
everyday informal exchanges. PodGA's explicit Creative Commons resource permission
made selected interview and round-table sections a usable supplement. Intros,
contact information, English sections and scripted teaching chronicles were excluded.
Other uncurated professional podcast material was not counted as suitable exercises.

## Storage and shared architecture

- `clips.json`: all ready-to-use lessons and provenance. Every clip includes local
  audio path, duration, stable ID, source URL, original timestamps/hashes, license,
  attribution, level, topic, documented accent evidence, transcript, standard
  reformulation, uncertainty flags, attested expressions, three questions/answers
  and summary.
- `editorial.json`: authored annotations and reviewed extraction boundaries. IDs
  are explicit and remain stable when the file is reordered.
- `sources.json` and `licenses/`: reviewed permissions, evidence URLs, source limits,
  noncommercial terms and attribution. The media licenses remain separate from
  the application's code license. PodGA adaptations retain CC BY-NC-SA 4.0.
- `core.js`: validation, persistence, filter handling, review gates and manual
  comprehension statistics. Shuffle selection reuses the existing speaking engine.
- `app.js`, `index.html`, `styles.css`: reuse the existing visual identity and shared
  stylesheet. The original word screen and speaking exercises remain available.
- `sw.js`: independently versioned cache for this workspace, every listed MP3 and
  required shared assets. Cached byte-range responses support offline seeking.

Listening progress uses `wordrandom.quebec-listening.v1`; it does not overwrite the
four speaking pools. Draft summaries/dictations, answers, completion, selection
cycles, bookmarks and manual question checks persist. Incorrect/unrated answers
are distinguished; no spoken response is automatically graded. Saved expressions
use the existing French collection and its speaking backup format.

Open the workspace once online over HTTPS or localhost and wait for **Ready offline**.
The initial installation downloads all listed audio. After that, playback and lesson
data require no external service. Clearing browser data may remove progress and
cached audio. Export listening progress before clearing it; audio remains part of the
local application bundle and can be installed again. Source/license links open only
when explicitly followed and are not runtime dependencies.

## Reusable import / processing pipeline

The application itself needs no Python, model, FFmpeg or additional runtime package.
For development-only imports:

```
python -m pip install --target .local-tools/media -r scripts/listening/requirements-dev.txt
python scripts/listening/import_audio.py fetch-silencio
python scripts/listening/import_audio.py register --manifest path/to/authorized-originals.json
python scripts/listening/import_audio.py transcribe --model path/to/local-whisper-model --source source-id
python scripts/listening/import_audio.py export --editorial listening/editorial.json
npm run validate:listening
npm run build
```

Before adding a source, verify and document permission in `sources.json`, including
the right to excerpt and redistribute, attribution, license evidence and approved
HTTPS download URL prefixes. Mere accessibility is not authorization. Restricted
sources are refused before download. The Silencio revision is pinned and its license
header is checked. Downloads use temporary files before committing completed files.

A custom originals manifest is a JSON array. Each entry supplies `sourceId`,
`sourceRecording` (safe basename), `sourceUrl`, a dated or immutable `revision`,
`speakerId`, `regionalAccent`, `accentEvidence`, and `recordingKind`. Use "Not
documented" with an explanation when metadata is unavailable; do not guess it.
`ageBand`, `sourceTranscript` and a `{start, end}` `transcriptionWindow` are optional.

Original files, models, source metadata and ASR drafts stay in ignored
`.local-media/`; development packages stay in ignored `.local-tools/`. Transcription
uses an existing local model directory with network model loading disabled. Optional
`--start` and `--end` restrict development transcription to selected source windows.
Incomplete transcription checkpoints are labelled as drafts, never auto-published.

Publication requires authored transcript/reformulation/summary/questions/expressions,
explicit boundary and privacy checks, and a truthful transcript status. The exporter
rejects invalid durations, unsafe IDs, unapproved sources, overlapping intervals and
duplicate bytes. It keeps provenance and encodes audio through FFmpeg without a
tempo filter. Node validation additionally verifies every local audio hash and rejects
unlisted audio assets before building the static allowlisted bundle.

## Checks

```
npm test
python -m unittest discover -s tests -p "test_*.py" -v
npm run validate:listening
npm run build
```

Browser scenarios are in `tests/listening-browser.cjs`. They use an installed
development Playwright via `PLAYWRIGHT_MODULE`, with optional
`PLAYWRIGHT_CHROMIUM` and `APP_BASE_URL`. They check real audio, review gates,
dictation/history persistence, shared vocabulary, bookmarks, manual percentages,
offline reload, range playback/seeking and the 390px layout. No synthetic recording
is used as a lesson or as a replacement for the actual MP3 playback tests.
