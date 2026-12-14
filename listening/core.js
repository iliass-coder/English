(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.ListeningCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const STORAGE_KEY = 'wordrandom.quebec-listening.v1';
    const validText = text => typeof text === 'string' && text.trim().length > 0;
    function validateManifest(manifest, registry) {
        const errors = [], ids = new Set(), hashes = new Set(), intervals = new Map();
        if (manifest?.version !== 1 || !Array.isArray(manifest.clips) || !Array.isArray(registry?.sources)) return ['Invalid listening manifest or source registry'];
        for (const clip of manifest.clips) {
            const fail = message => errors.push(`${clip?.id || 'missing ID'}: ${message}`);
            if (!clip || typeof clip !== 'object') { fail('invalid clip'); continue; }
            if (!/^qc-[a-z0-9-]+$/.test(clip.id || '') || ids.has(clip.id)) fail('invalid or duplicate ID');
            ids.add(clip.id);
            for (const field of ['title', 'topic', 'transcript', 'reformulation', 'summary', 'regionalAccent', 'accentEvidence', 'recordingKind', 'transcriptStatus']) if (!validText(clip[field])) fail(`missing ${field}`);
            if (clip.language !== 'fr' || clip.type !== 'quebec-listening' || !['B2', 'C1', 'C2'].includes(clip.difficulty)) fail('invalid language/type/difficulty');
            if (!/^audio\/qc-[a-z0-9-]+\.(mp3|opus)$/.test(clip.audio || '')) fail('audio must be a safe local file');
            if (!Number.isFinite(clip.duration) || clip.duration < 30 || clip.duration > 60.15) fail('duration outside 30–60 seconds');
            if (!/^[a-f0-9]{64}$/.test(clip.sha256 || '') || hashes.has(clip.sha256)) fail('invalid or duplicate audio hash');
            hashes.add(clip.sha256);
            const source = clip.source;
            if (!source || !['id', 'title', 'url', 'recording', 'attribution', 'license', 'licenseUrl', 'permittedUsage', 'changes', 'originalSha256'].every(field => validText(source[field]))) fail('incomplete provenance');
            else {
                const approved = registry.sources.find(s => s.id === source.id);
                if (!approved || approved.redistribution !== 'permitted' || approved.license !== source.license || !approved.licenseEvidence) fail('source is not authorized for redistribution');
                if (!source.url.startsWith('https://') || !source.licenseUrl.startsWith('https://')) fail('invalid attribution URL');
                if (!Number.isFinite(source.start) || !Number.isFinite(source.end) || source.start < 0 || source.end - source.start < 30 || source.end - source.start > 60) fail('invalid original timestamps');
                const key = source.originalSha256;
                const previous = intervals.get(key) || [];
                if (previous.some(([a, b]) => Math.max(a, source.start) < Math.min(b, source.end) - .01)) fail('overlapping source intervals');
                previous.push([source.start, source.end]); intervals.set(key, previous);
            }
            if (!Array.isArray(clip.questions) || clip.questions.length !== 3 || clip.questions.some(q => !validText(q.question) || !validText(q.answer))) fail('requires three complete comprehension questions');
            if (!Array.isArray(clip.expressions) || !clip.expressions.length || clip.expressions.some(e => !['expression', 'definition', 'example', 'surface'].every(key => validText(e[key])) || !clip.transcript?.toLocaleLowerCase('fr').includes(e.surface.toLocaleLowerCase('fr')))) fail('expressions must have definitions, examples and exact transcript attestations');
            if (!Array.isArray(clip.uncertainties) || clip.uncertainties.some(u => !validText(u.text) || !validText(u.reason) || !clip.transcript?.includes(u.text))) fail('uncertain transcriptions must be explicitly marked and explained');
        }
        return errors;
    }
    function freshState(queueCore, clips) {
        const pool = queueCore.pool({ pools: {} }, 'fr', 'quebec-listening', clips);
        pool.filters = { difficulty: '', accent: '', bookmarked: false };
        return { version: 1, pool, bookmarks: [], settings: { speed: 1, dictation: false } };
    }
    function validState(state) {
        const p = state?.pool;
        if (state?.version !== 1 || !p || !Array.isArray(p.order) || !Array.isArray(p.seen) || !p.records || !Array.isArray(state.bookmarks) || !state.bookmarks.every(id => typeof id === 'string') || ![.75, 1, 1.25].includes(state.settings?.speed) || typeof state.settings?.dictation !== 'boolean') return false;
        if (![...p.order, ...p.seen].every(id => typeof id === 'string') || typeof p.records !== 'object') return false;
        if (!p.filters || typeof p.filters !== 'object' || !['difficulty', 'accent'].every(k => typeof p.filters[k] === 'string') || typeof p.filters.bookmarked !== 'boolean') return false;
        if (p.draft) {
            const d = p.draft.value;
            if (!['listen', 'summary', 'questions', 'review', 'listen-again'].includes(p.draft.phase) || !d || !Number.isFinite(d.seconds) || d.seconds < 0 || !['summary', 'dictation'].every(k => typeof d[k] === 'string') || !Array.isArray(d.answers) || d.answers.length !== 3 || !d.answers.every(a => typeof a === 'string') || !Array.isArray(d.unsure) || d.unsure.length !== 3 || !d.unsure.every(a => typeof a === 'boolean')) return false;
        }
        return Object.values(p.records).every(r => r && ['seen', 'skipped', 'attempted', 'completed'].includes(r.status) && (r.unsubmittedSeconds === undefined || Number.isFinite(r.unsubmittedSeconds) && r.unsubmittedSeconds >= 0) && Array.isArray(r.attempts) && r.attempts.every(a => a && Number.isFinite(a.seconds) && a.seconds >= 0 && Number.isFinite(Date.parse(a.at)) && typeof a.summary === 'string' && typeof a.dictation === 'string' && Array.isArray(a.answers) && a.answers.length === 3 && a.answers.every(x => typeof x === 'string') && Array.isArray(a.comprehension) && a.comprehension.length === 3 && a.comprehension.every(value => value === null || value === true || value === false)));
    }
    function load(storage, queueCore, clips) {
        const raw = storage.getItem(STORAGE_KEY);
        if (!raw) return freshState(queueCore, clips);
        const state = JSON.parse(raw);
        if (!validState(state)) throw new Error('Saved listening progress is invalid. Download it for recovery before resetting.');
        for (const clip of clips) if (!state.pool.order.includes(clip.id)) state.pool.order.push(clip.id);
        return state;
    }
    const persist = (storage, state) => storage.setItem(STORAGE_KEY, JSON.stringify(state));
    function eligible(clips, filters, bookmarks) {
        return clips.filter(c => (!filters.difficulty || c.difficulty === filters.difficulty) && (!filters.accent || c.regionalAccent === filters.accent) && (!filters.bookmarked || bookmarks.includes(c.id)));
    }
    function next(queueCore, state, clips, random = Math.random) {
        return queueCore.selectNext(state.pool, eligible(clips, state.pool.filters, state.bookmarks), {}, random);
    }
    function attempt(queueCore, state, clip, draft) {
        const row = queueCore.addAttempt(state.pool, clip.id, draft.seconds, 'first');
        Object.assign(row, { summary: draft.summary || '', summaryAloud: Boolean(draft.summaryAloud), dictation: draft.dictation || '', answers: [...draft.answers], comprehension: [null, null, null], speed: state.settings.speed, firstPassWithoutTranscript: true });
        return row;
    }
    function canShowQuestions(draft) { return Boolean(draft?.listened && (draft.summaryAloud || draft.summary?.trim())); }
    function canReveal(draft) { return canShowQuestions(draft) && draft.answers?.length === 3 && draft.answers.every((a, i) => a.trim() || draft.unsure?.[i]); }
    function stats(state, clips, day = date => new Date(date).toLocaleDateString()) {
        let completed = 0, seen = 0, seconds = 0, answered = 0, correct = 0, attempts = 0, repeats = 0;
        const evolution = [], days = new Set();
        for (const clip of clips) {
            const row = state.pool.records[clip.id]; if (!row) continue;
            seen++; if (row.status === 'completed') completed++;
            seconds += row.unsubmittedSeconds || 0;
            row.attempts.forEach(a => {
                seconds += a.seconds; attempts++; if (a.kind === 'retry') repeats++;
                if (a.seconds > 0) days.add(day(a.at));
                const rated = a.comprehension.filter(x => x !== null), count = rated.filter(x => x === true).length;
                answered += rated.length; correct += count;
                if (rated.length) evolution.push({ id: clip.id, title: clip.title, at: a.at, correct: count, rated: rated.length });
            });
        }
        if (state.pool.draft && clips.some(c => c.id === state.pool.draft.id)) seconds += state.pool.draft.value.seconds;
        return { total: clips.length, completed, remaining: clips.length - completed, unseen: clips.length - seen, seconds, attempts, repeats, bookmarked: state.bookmarks.filter(id => clips.some(c => c.id === id)).length, answered, correct, comprehension: answered ? Math.round(correct / answered * 100) : null, practiceDays: days.size, evolution: evolution.sort((a, b) => a.at.localeCompare(b.at)) };
    }
    return { STORAGE_KEY, validateManifest, freshState, validState, load, persist, eligible, next, attempt, canShowQuestions, canReveal, stats };
});
