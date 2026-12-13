const { test } = require('node:test');
const assert = require('node:assert/strict');
const C = require('../speaking/core');
const banks = Object.fromEntries(C.LANGUAGES.flatMap(l => C.TYPES.map(t => [`${l}-${t}`, require(`../content/${l}-${t}.json`)])));
const bank = banks['en-reformulation'];
const storage = () => { const data = new Map(); return { getItem: k => data.get(k) || null, setItem: (k, v) => data.set(k, v) }; };
test('all four complete banks validate with at least fifty exercises', () => { assert.deepEqual(C.validateContent(banks), []); assert.equal(Object.values(banks).flat().length, 202); });
test('editorial prompts, model answers and titles are unique within every bank', () => {
    for (const b of Object.values(banks)) for (const field of ['title', 'model']) assert.equal(new Set(b.map(e => e[field])).size, b.length);
});
test('validation catches duplicate IDs, missing content and invalid levels', () => {
    const bad = structuredClone(banks); bad['en-reformulation'][1].id = bad['en-reformulation'][0].id; bad['fr-impromptu'][0].difficulty = 'A1'; delete bad['en-impromptu'][0].followUp; bad['fr-reformulation'][0].expressions.pop(); bad['en-reformulation'][2].keyIdeas = ['one'];
    const errors = C.validateContent(bad).join(' '); for (const match of ['duplicate ID', 'difficulty', 'follow-up', 'five distinct', 'key ideas']) assert.ok(errors.includes(match));
});
test('selection consumes an entire bank without replacement and avoids a cycle boundary repeat', () => {
    const s = C.freshState(), p = C.pool(s, 'en', 'reformulation', bank);
    for (let round = 0; round < 5; round++) {
        const last = p.last, ids = Array.from({ length: bank.length }, () => C.selectNext(p, bank).id);
        assert.equal(new Set(ids).size, bank.length); assert.notEqual(ids[0], last);
    }
});
test('history and selection survive a browser restart', () => {
    const memory = storage(), s = C.freshState(), p = C.pool(s, 'en', 'reformulation', bank);
    const seen = Array.from({ length: 17 }, () => C.selectNext(p, bank).id); C.addAttempt(p, seen[0], 42); p.records[seen[0]].status = 'completed'; C.persist(memory, s);
    const restored = C.loadState(memory), q = C.pool(restored, 'en', 'reformulation', bank);
    assert.equal(q.current, seen.at(-1)); assert.equal(q.records[seen[0]].attempts[0].seconds, 42); assert.equal(q.records[seen[0]].status, 'completed');
    for (let i = 0; i < bank.length - 17; i++) assert.ok(!seen.includes(C.selectNext(q, bank).id));
});
test('four pools isolate completion, current selections, filters and attempts', () => {
    const s = C.freshState();
    for (const [key, b] of Object.entries(banks)) {
        const p = C.pool(s, b[0].language, b[0].type, b), e = C.selectNext(p, b); p.filters.category = e.category;
        assert.ok(e.id.startsWith(key)); C.addAttempt(p, e.id, key === 'en-reformulation' ? 90 : 1);
        if (key === 'en-reformulation') p.records[e.id].status = 'completed';
    }
    assert.equal(C.stats(s, banks, 'en', 'reformulation').completed, 1); assert.equal(C.stats(s, banks, 'fr', 'reformulation').completed, 0);
    assert.equal(C.stats(s, banks, 'fr', 'impromptu').seconds, 1); assert.equal(C.stats(s, banks, 'en', 'reformulation').seconds, 90);
});
test('intentional retries leave queue and seen cycle unchanged', () => {
    const s = C.freshState(), p = C.pool(s, 'en', 'reformulation', bank), e = C.selectNext(p, bank), before = JSON.stringify({ order: p.order, seen: p.seen, last: p.last });
    C.addAttempt(p, e.id, 60); C.addAttempt(p, e.id, 80, 'retry'); assert.equal(JSON.stringify({ order: p.order, seen: p.seen, last: p.last }), before); assert.equal(C.stats(s, banks, 'en', 'reformulation').repeats, 1);
});
test('category and level filters preserve history and consume every eligible item', () => {
    const s = C.freshState(), p = C.pool(s, 'en', 'reformulation', bank), initial = C.selectNext(p, bank);
    p.records[initial.id].status = 'skipped';
    const filters = { category: 'Psychology', difficulty: 'C1' }, candidates = C.eligible(bank, filters), previous = p.seen.filter(id => candidates.some(e => e.id === id));
    const selected = Array.from({ length: candidates.length - previous.length }, () => C.selectNext(p, bank, filters));
    assert.ok(selected.every(e => e.category === 'Psychology' && e.difficulty === 'C1')); assert.equal(new Set(selected.map(e => e.id)).size, selected.length); assert.equal(p.records[initial.id].status, 'skipped');
    const allRemaining = bank.filter(e => !p.seen.includes(e.id));
    for (let i = 0; i < allRemaining.length; i++) { const next = C.selectNext(p, bank); assert.ok(allRemaining.some(e => e.id === next.id)); }
    assert.equal(C.selectNext(p, bank, { category: 'Not a category' }), null);
});
test('filter exhaustion reshuffles eligible items without dropping noneligible history', () => {
    const s = C.freshState(), p = C.pool(s, 'en', 'reformulation', bank), filters = { category: 'Psychology' }, eligible = C.eligible(bank, filters);
    C.selectNext(p, bank, { category: 'History' }); const history = p.last;
    for (let i = 0; i < eligible.length; i++) C.selectNext(p, bank, filters); const last = p.last;
    assert.notEqual(C.selectNext(p, bank, filters).id, last); assert.ok(p.seen.includes(history)); assert.ok(p.records[history]);
});
test('one eligible exercise can repeat after exhaustion; empty banks return no selection', () => {
    const s = C.freshState(), p = C.pool(s, 'en', 'reformulation', bank.slice(0, 1)); assert.equal(C.selectNext(p, bank.slice(0, 1)).id, bank[0].id); assert.equal(C.selectNext(p, bank.slice(0, 1)).id, bank[0].id); assert.equal(C.selectNext(p, []), null);
});
test('resetting a single pool preserves all other progress', () => {
    const s = C.freshState(); for (const b of Object.values(banks)) C.selectNext(C.pool(s, b[0].language, b[0].type, b), b);
    const other = JSON.stringify(s.pools['fr-impromptu']); delete s.pools['en-reformulation']; C.pool(s, 'en', 'reformulation', bank); assert.equal(JSON.stringify(s.pools['fr-impromptu']), other); assert.equal(Object.keys(s.pools['en-reformulation'].records).length, 0);
});
test('timer supports start pause resume restart and bounds elapsed time', () => {
    let now = 0; const timer = new C.Countdown(() => now); timer.reset(90); assert.equal(timer.remaining(), 90); timer.start(); now = 12000; assert.equal(timer.remaining(), 78); timer.pause(); now = 30000; assert.equal(timer.remaining(), 78); timer.start(); now = 35000; assert.equal(timer.remaining(), 73); timer.restart(); assert.equal(timer.remaining(), 90); now = 200000; assert.equal(timer.remaining(), 0); assert.equal(timer.spent(), 90); timer.pause(); timer.reset(0); timer.start(); assert.equal(timer.running, false);
});
test('timer tolerates a clock moving backwards without increasing time', () => { let now = 1000; const timer = new C.Countdown(() => now); timer.reset(5); timer.start(); now = 500; assert.equal(timer.remaining(), 5); });
test('daily weekly streak and scores reflect only real manual attempts', () => {
    const s = C.freshState(), p = C.pool(s, 'en', 'reformulation', bank), e = C.selectNext(p, bank);
    const now = new Date(2026, 11, 13, 12), day = offset => new Date(2026, 11, 13 + offset, 12).toISOString();
    C.addAttempt(p, e.id, 60, 'first', day(-2)); C.addAttempt(p, e.id, 90, 'retry', day(-1)); const a = C.addAttempt(p, e.id, 120, 'retry', day(0)); a.scores.clarity = 4;
    C.addAttempt(p, e.id, 30, 'first', day(-8));
    const result = C.stats(s, banks, 'en', 'reformulation', '', now); assert.equal(result.daily, 120); assert.equal(result.weekly, 270); assert.equal(result.seconds, 300); assert.equal(result.streak, 3); assert.equal(result.completed, 0); assert.deepEqual(result.attempts.find(x => x.id === a.id).scores, { clarity: 4 });
});
test('corrupt storage reports an error instead of silently deleting progress', () => { const memory = storage(); memory.setItem(C.STORAGE_KEY, '{broken'); assert.throws(() => C.loadState(memory)); memory.setItem(C.STORAGE_KEY, '{"version":2}'); assert.throws(() => C.loadState(memory)); });
test('storage failures propagate so the UI can display an actionable state', () => { assert.throws(() => C.persist({ setItem() { throw new Error('quota'); } }, C.freshState()), /quota/); });
test('malformed imported ratings and timer values are rejected', () => {
    const s = C.freshState(), p = C.pool(s, 'en', 'reformulation', bank), e = C.selectNext(p, bank), a = C.addAttempt(p, e.id, 60);
    assert.ok(C.validState(s)); a.scores.clarity = 9; assert.equal(C.validState(s), false); a.scores.clarity = 5; s.settings.speaking = -1; assert.equal(C.validState(s), false);
});
test('repeat visits after a new selection cycle count as repeat attempts', () => { const s = C.freshState(), p = C.pool(s, 'en', 'reformulation', bank), e = C.selectNext(p, bank); C.addAttempt(p, e.id, 10); assert.equal(C.addAttempt(p, e.id, 20).kind, 'retry'); });
test('editorial sources carry their own stable exercise IDs', () => {
    const fs = require('node:fs'), path = require('node:path');
    for (const [key, b] of Object.entries(banks)) {
        const ids = fs.readFileSync(path.join(__dirname, `../content/source/${key}.txt`), 'utf8').trim().split(/\r?\n\s*\r?\n/).map(chunk => chunk.split(/\r?\n/)[0].split('|')[3]);
        assert.deepEqual(ids, b.map(e => e.id));
    }
});
