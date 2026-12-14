const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const vm = require('node:vm');
const C = require('../speaking/core');
const Q = require('../listening/core');
const manifest = require('../listening/clips.json');
const registry = require('../listening/sources.json');
const clips = manifest.clips;
const memory = () => { const values = new Map(); return { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) }; };
const draft = () => ({ seconds: 45, listened: true, summary: 'Le thème principal et les détails entendus.', summaryAloud: false, dictation: '', answers: ['Réponse 1', 'Réponse 2', 'Réponse 3'], unsure: [false, false, false] });

test('listening content has complete attribution, accurate local hashes, and no overlapping excerpts', () => {
    assert.ok(clips.length > 0); assert.deepEqual(Q.validateManifest(manifest, registry), []);
    for (const clip of clips) {
        const file = path.join(__dirname, '../listening', clip.audio);
        assert.ok(fs.statSync(file).size > 10000);
        assert.equal(createHash('sha256').update(fs.readFileSync(file)).digest('hex'), clip.sha256);
        assert.equal(clip.questions.length, 3);
    }
});
test('listening validation refuses remote audio, unauthorized sources, missing answers and invalid durations', () => {
    const invalid = structuredClone(manifest);
    Object.assign(invalid.clips[0], { audio: 'https://external.example/audio.mp3', duration: 12 });
    invalid.clips[0].source.id = 'talkbank-callfriend'; invalid.clips[0].questions[0].answer = '';
    const errors = Q.validateManifest(invalid, registry).join(' ');
    for (const part of ['local', 'duration', 'authorized', 'questions']) assert.ok(errors.includes(part));
});
test('duplicate IDs, audio bytes and overlapping source segments are rejected', () => {
    const invalid = structuredClone(manifest); invalid.clips.push(structuredClone(invalid.clips[0]));
    const errors = Q.validateManifest(invalid, registry).join(' ');
    for (const part of ['duplicate ID', 'duplicate audio', 'overlapping']) assert.ok(errors.includes(part));
});
test('uncertainties and regional expressions must be attested in the transcript', () => {
    const invalid = structuredClone(manifest); invalid.clips[0].expressions[0].surface = 'Not present in the audio transcript';
    invalid.clips[0].uncertainties = [{ text: 'not present', reason: 'test' }];
    const errors = Q.validateManifest(invalid, registry).join(' '); assert.ok(errors.includes('attestations')); assert.ok(errors.includes('uncertain'));
});
test('first listening and summary are required before questions; each answer or uncertainty is required before reveal', () => {
    const d = draft(); d.listened = false; assert.equal(Q.canShowQuestions(d), false); assert.equal(Q.canReveal(d), false);
    d.listened = true; d.summary = ''; assert.equal(Q.canShowQuestions(d), false);
    d.summaryAloud = true; assert.equal(Q.canShowQuestions(d), true);
    d.answers[2] = ''; assert.equal(Q.canReveal(d), false); d.unsure[2] = true; assert.equal(Q.canReveal(d), true);
});
test('listening selection persists and exhausts a randomized pool before repeating', () => {
    const storage = memory(), state = Q.freshState(C, clips), selected = [];
    for (let i = 0; i < clips.length; i++) {
        selected.push(Q.next(C, state, clips).id); Q.persist(storage, state);
        assert.ok(Q.validState(state));
    }
    assert.equal(new Set(selected).size, clips.length);
    const restored = Q.load(storage, C, clips); assert.equal(restored.pool.current, selected.at(-1));
    if (clips.length > 1) assert.notEqual(Q.next(C, restored, clips).id, selected.at(-1));
});
test('difficulty, accent and bookmark filters preserve the wider listening history', () => {
    const state = Q.freshState(C, clips), first = Q.next(C, state, clips);
    state.bookmarks = [first.id]; state.pool.filters = { difficulty: first.difficulty, accent: first.regionalAccent, bookmarked: true };
    assert.equal(Q.next(C, state, clips).id, first.id);
    assert.equal(Object.keys(state.pool.records).length, 1);
    state.pool.filters.accent = 'not a documented accent'; assert.equal(Q.next(C, state, clips), null);
    assert.ok(state.pool.records[first.id]);
});
test('intentional listening retries do not move the shuffle queue', () => {
    const state = Q.freshState(C, clips), clip = Q.next(C, state, clips), before = JSON.stringify([state.pool.order, state.pool.seen, state.pool.current]);
    Q.attempt(C, state, clip, draft()); const retry = Q.attempt(C, state, clip, draft());
    assert.equal(retry.kind, 'retry'); assert.equal(JSON.stringify([state.pool.order, state.pool.seen, state.pool.current]), before);
});
test('comprehension statistics use only manual checks and exclude unrated answers', () => {
    const state = Q.freshState(C, clips), clip = Q.next(C, state, clips), attempt = Q.attempt(C, state, clip, draft());
    let stats = Q.stats(state, clips); assert.equal(stats.comprehension, null); assert.equal(stats.answered, 0);
    attempt.comprehension = [true, false, null]; state.pool.records[clip.id].status = 'completed';
    stats = Q.stats(state, clips); assert.equal(stats.comprehension, 50); assert.equal(stats.correct, 1); assert.equal(stats.answered, 2); assert.equal(stats.seconds, 45); assert.equal(stats.completed, 1);
});
test('listening storage and saved Quebec vocabulary preserve existing speaking state', () => {
    const storage = memory(), speaking = C.freshState(); speaking.language = 'en'; speaking.settings.speaking = 120;
    const listening = Q.freshState(C, clips); Q.next(C, listening, clips); Q.persist(storage, listening); C.persist(storage, speaking);
    const restored = C.loadState(storage), expression = clips[0].expressions[0];
    restored.expressions.push({ ...expression, language: 'fr', type: 'quebec-listening', source: clips[0].id, sourceTitle: clips[0].title, addedAt: new Date().toISOString() });
    assert.ok(C.validState(restored)); C.persist(storage, restored);
    assert.equal(C.loadState(storage).language, 'en'); assert.equal(C.loadState(storage).settings.speaking, 120); assert.equal(Q.load(storage, C, clips).pool.current, listening.pool.current);
});
test('bad backups fail without replacing either exercise history', () => {
    const storage = memory(), state = Q.freshState(C, clips); Q.persist(storage, state);
    const bad = structuredClone(state); bad.settings.speed = 2; assert.equal(Q.validState(bad), false);
    bad.settings.speed = 1; bad.pool.draft = { id: 'x', phase: 'questions', value: { answers: 'broken' } }; assert.equal(Q.validState(bad), false);
    assert.ok(Q.validState(Q.load(storage, C, clips)));
});
test('the offline audio worker supports full, open, bounded and suffix byte ranges for playback and seeking', async () => {
    const listeners = {}, audioPath = '/listening/audio/qc-test.mp3', bytes = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const worker = fs.readFileSync(path.join(__dirname, '../listening/sw.js'), 'utf8').replace(/const AUDIO = \[[^;]*\];/, "const AUDIO = ['./audio/qc-test.mp3'];");
    const context = { URL, Response, caches: { open: async () => ({ match: async () => new Response(bytes, { headers: { 'Content-Type': 'audio/mpeg' } }) }) }, self: { location: { href: 'https://example.test/listening/sw.js', origin: 'https://example.test' }, addEventListener: (name, listener) => listeners[name] = listener }, fetch: () => { throw new Error('Offline network must not be called'); } };
    vm.runInNewContext(worker, context);
    async function get(range) {
        let response; listeners.fetch({ request: { url: 'https://example.test' + audioPath, method: 'GET', headers: new Headers(range ? { Range: range } : {}) }, respondWith: promise => response = promise }); return response;
    }
    let response = await get(); assert.equal(response.status, 200); assert.equal((await response.arrayBuffer()).byteLength, 10);
    response = await get('bytes=2-5'); assert.equal(response.status, 206); assert.equal(response.headers.get('Content-Range'), 'bytes 2-5/10'); assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [2, 3, 4, 5]);
    response = await get('bytes=7-'); assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [7, 8, 9]);
    response = await get('bytes=-3'); assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], [7, 8, 9]);
    response = await get('bytes=100-'); assert.equal(response.status, 416);
    response = await get('bytes=8-2'); assert.equal(response.status, 416);
});
