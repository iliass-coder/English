# Verification performed

- `npm test`: 19 tests passed, zero failures.
- `npm run build`: passed; all 202 exercises validated and JavaScript syntax checked; static files emitted to `dist/`.
- Content counts: 52 English reformulation, 50 French reformulation, 50 English impromptu, 50 French impromptu. All passage and impromptu model length bounds passed. All four banks have unique prompts, IDs, titles and model answers.
- Chromium browser checks: first-attempt hints hidden; original removed from the speaking DOM; pause/resume; automatic preparation and speaking transitions; timer expiry; optional timed reading; interrupted-attempt recovery; first/retry/follow-up review; expression saving; manual score comparison; completion; independent language state and reset confirmation; dashboard; history review.
- Offline: installed service worker in a clean context, disabled network, reloaded and switched through all four banks. Passed. Fingerprinted cache contained the workspace and all content.
- Layout: checked the speaking workspace at 390px and desktop widths. No horizontal page overflow; narrow layout visually inspected.
- Audio: used an actual browser MediaRecorder with synthetic local audio streams, stored multiple Blobs in IndexedDB, reloaded, checked playback elements, and deleted an individual recording. Injected microphone denial and verified timer-only continuation. Physical microphones and every browser/codec combination were not tested.
- Legacy regression: loaded both original banks through intercepted local responses; checked definition reveal, source randomisation, add form, search, edit prefill, navigation and mocked deletion. No live vocabulary mutations were made. The two source word JSON files were not edited.

There was no pre-existing executable test suite: the original `npm test` command was the default failing placeholder. Browser checks used the installed Playwright environment and controlled clocks; the Node tests are dependency-free and reproducible with `npm test`.
