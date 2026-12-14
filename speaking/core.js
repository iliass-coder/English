(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.SpeakingCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const TYPES = ['reformulation', 'impromptu'];
    const LANGUAGES = ['en', 'fr'];
    const DIFFICULTIES = ['B2', 'C1', 'C2'];
    const STORAGE_KEY = 'wordrandom.speaking.v1';
    const words = text => (text.match(/\S+/gu) || []).length;
    function validateContent(banks, minimum = 50) {
        const errors = [], ids = new Set(), texts = new Set();
        for (const language of LANGUAGES) for (const type of TYPES) {
            const bank = banks[`${language}-${type}`];
            if (!Array.isArray(bank) || bank.length < minimum) { errors.push(`${language}-${type}: requires ${minimum} exercises`); continue; }
            for (const e of bank) {
                const fail = message => errors.push(`${e.id || 'missing ID'}: ${message}`);
                if (!e.id || ids.has(e.id)) fail('missing or duplicate ID');
                ids.add(e.id);
                if (e.language !== language || e.type !== type) fail('incorrect language or type');
                if (!DIFFICULTIES.includes(e.difficulty)) fail('invalid difficulty');
                for (const key of ['title', 'category', 'model']) if (typeof e[key] !== 'string' || !e[key].trim()) fail(`missing ${key}`);
                const text = e[type === 'reformulation' ? 'passage' : 'question'];
                if (typeof text !== 'string' || !text.trim() || texts.has(text)) fail('missing or duplicate prompt');
                texts.add(text);
                const ideas = e[type === 'reformulation' ? 'keyIdeas' : 'angles'];
                if (!Array.isArray(ideas) || ideas.length < 3 || ideas.length > (type === 'reformulation' ? 5 : 3) || ideas.some(x => typeof x !== 'string' || !x.trim())) fail('invalid key ideas or angles');
                if (type === 'reformulation' && (words(text || '') < 80 || words(text || '') > 150)) fail(`passage has ${words(text || '')} words (80–150 required)`);
                if (type === 'impromptu') {
                    if (words(e.model || '') < 100 || words(e.model || '') > 150) fail(`model has ${words(e.model || '')} words (100–150 required)`);
                    if (!e.followUp || e.followUp === e.question) fail('missing or duplicate follow-up');
                }
                if (!Array.isArray(e.expressions) || e.expressions.length !== 5 || new Set((e.expressions || []).map(x => x.expression)).size !== 5) fail('requires five distinct expressions');
                else for (const expression of e.expressions) for (const field of ['expression', 'definition', 'example']) {
                    if (typeof expression[field] !== 'string' || !expression[field].trim()) fail(`expression missing ${field}`);
                }
            }
        }
        return errors;
    }
    const freshState = () => ({ version: 1, language: 'en', type: 'reformulation', pools: {}, expressions: [], settings: { preparation: 5, speaking: 90, reading: 0, sound: false, recording: false } });
    function validState(state) {
        if (!state || state.version !== 1 || !LANGUAGES.includes(state.language) || !TYPES.includes(state.type) || !state.pools || typeof state.pools !== 'object' || !Array.isArray(state.expressions) || !state.settings) return false;
        for (const [key, values] of Object.entries({ preparation: [0, 5, 10, 15], speaking: [60, 90, 120, 180], reading: [0, 45, 60, 90, 120] })) if (state.settings[key] !== undefined && !values.includes(state.settings[key])) return false;
        for (const key of ['sound', 'recording']) if (state.settings[key] !== undefined && typeof state.settings[key] !== 'boolean') return false;
        if (!state.expressions.every(e => e && LANGUAGES.includes(e.language) && [...TYPES, 'quebec-listening'].includes(e.type) && ['expression', 'definition', 'example', 'source', 'addedAt'].every(key => typeof e[key] === 'string' && e[key].trim()))) return false;
        return Object.entries(state.pools).every(([key, p]) => LANGUAGES.some(l => TYPES.some(t => key === `${l}-${t}`)) && p && Array.isArray(p.order) && p.order.every(id => typeof id === 'string') && Array.isArray(p.seen) && p.seen.every(id => typeof id === 'string') && p.records && typeof p.records === 'object' && Object.values(p.records).every(r => r && Array.isArray(r.attempts) && ['seen', 'skipped', 'attempted', 'completed'].includes(r.status) && r.attempts.every(a => a && typeof a.id === 'string' && Number.isFinite(Date.parse(a.at)) && Number.isFinite(a.seconds) && a.seconds >= 0 && ['first', 'retry', 'follow-up'].includes(a.kind) && a.scores && typeof a.scores === 'object' && Object.values(a.scores).every(n => Number.isInteger(n) && n >= 1 && n <= 5))));
    }
    function loadState(storage) {
        const raw = storage.getItem(STORAGE_KEY);
        if (!raw) return freshState();
        const state = JSON.parse(raw);
        if (!validState(state)) throw new Error('Saved speaking data is invalid. Export or restore a backup before resetting it.');
        state.settings = { ...freshState().settings, ...state.settings };
        return state;
    }
    function persist(storage, state) { storage.setItem(STORAGE_KEY, JSON.stringify(state)); }
    function shuffle(items, random = Math.random) {
        const copy = [...items];
        for (let i = copy.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [copy[i], copy[j]] = [copy[j], copy[i]]; }
        return copy;
    }
    function pool(state, language, type, bank, random = Math.random) {
        const key = `${language}-${type}`;
        if (!state.pools[key]) state.pools[key] = { order: shuffle(bank.map(e => e.id), random), seen: [], records: {}, last: null, current: null, filters: { category: '', difficulty: '' } };
        const p = state.pools[key];
        for (const e of bank) if (!p.order.includes(e.id)) p.order.push(e.id);
        return p;
    }
    function eligible(bank, filters = {}) { return bank.filter(e => (!filters.category || e.category === filters.category) && (!filters.difficulty || e.difficulty === filters.difficulty)); }
    function selectNext(p, bank, filters = {}, random = Math.random, now = new Date().toISOString()) {
        const candidates = eligible(bank, filters), ids = new Set(candidates.map(e => e.id));
        if (!ids.size) return null;
        let unseen = p.order.filter(id => ids.has(id) && !p.seen.includes(id));
        if (!unseen.length) {
            p.seen = p.seen.filter(id => !ids.has(id));
            unseen = shuffle([...ids], random);
            p.order = [...p.order.filter(id => !ids.has(id)), ...unseen];
        }
        if (unseen[0] === p.last && unseen.length > 1) [unseen[0], unseen[1]] = [unseen[1], unseen[0]];
        const id = unseen[0];
        p.seen.push(id); p.last = id; p.current = id;
        if (!p.records[id]) p.records[id] = { status: 'seen', firstSeen: now, attempts: [] };
        p.records[id].lastSeen = now;
        return bank.find(e => e.id === id);
    }
    function addAttempt(p, id, seconds, kind = 'first', now = new Date().toISOString()) {
        const r = p.records[id];
        if (!r) throw new Error('Exercise must be seen before attempting');
        const actualKind = kind === 'first' && r.attempts.some(a => a.kind !== 'follow-up') ? 'retry' : kind;
        const attempt = { id: `${id}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`, at: now, seconds: Math.max(0, Math.round(seconds * 10) / 10), kind: actualKind, scores: {} };
        r.attempts.push(attempt);
        if (r.status !== 'completed') r.status = 'attempted';
        return attempt;
    }
    const localDay = date => { const d = new Date(date); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    function stats(state, banks, language = '', type = '', difficulty = '', now = new Date()) {
        let total = 0, completed = 0, seen = 0, attempts = [];
        for (const [key, bank] of Object.entries(banks)) {
            const items = bank.filter(e => (!language || e.language === language) && (!type || e.type === type) && (!difficulty || e.difficulty === difficulty));
            total += items.length;
            for (const e of items) {
                const r = state.pools[key]?.records[e.id];
                if (!r) continue;
                seen++; if (r.status === 'completed') completed++;
                attempts.push(...r.attempts.map(a => ({ ...a, exercise: e.id })));
            }
        }
        const today = localDay(now), week = new Date(now); week.setDate(week.getDate() - 6);
        const startWeek = localDay(week), days = new Set(attempts.filter(a => a.seconds > 0).map(a => localDay(a.at)));
        let cursor = new Date(now), streak = 0;
        if (!days.has(today)) cursor.setDate(cursor.getDate() - 1);
        while (days.has(localDay(cursor))) { streak++; cursor.setDate(cursor.getDate() - 1); }
        attempts.sort((a, b) => a.at.localeCompare(b.at));
        return { total, completed, remaining: total - completed, unseen: total - seen, attempts, seconds: attempts.reduce((n, a) => n + a.seconds, 0), daily: attempts.filter(a => localDay(a.at) === today).reduce((n, a) => n + a.seconds, 0), weekly: attempts.filter(a => localDay(a.at) >= startWeek && localDay(a.at) <= today).reduce((n, a) => n + a.seconds, 0), streak, repeats: attempts.filter(a => a.kind === 'retry').length, saved: state.expressions.filter(e => (!language || e.language === language) && (!type || e.type === type) && (!difficulty || e.difficulty === difficulty)).length };
    }
    class Countdown {
        constructor(now = () => performance.now()) { this.now = now; this.reset(0); }
        reset(seconds) { this.duration = Math.max(0, seconds); this.elapsed = 0; this.running = false; this.started = 0; }
        start() { if (!this.running && this.remaining() > 0) { this.started = this.now(); this.running = true; } }
        pause() { if (this.running) { this.elapsed = this.spent(); this.running = false; } }
        spent() { return Math.min(this.duration, this.elapsed + (this.running ? Math.max(0, this.now() - this.started) / 1000 : 0)); }
        remaining() { return Math.max(0, this.duration - this.spent()); }
        restart() { this.reset(this.duration); this.start(); }
    }
    return { TYPES, LANGUAGES, DIFFICULTIES, STORAGE_KEY, freshState, validState, loadState, persist, validateContent, shuffle, pool, eligible, selectNext, addAttempt, stats, localDay, Countdown, words };
});
