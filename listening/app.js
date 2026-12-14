(() => {
    'use strict';
    const Q = ListeningCore, C = SpeakingCore, $ = id => document.getElementById(id);
    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const player = $('player');
    let manifest, registry, clips, state, current, phase = 'listen', view = 'practice', clock = 0, lastSave = 0, draft, attempt, isPlaying = false;
    const blankDraft = () => ({ seconds: 0, listened: false, summary: '', summaryAloud: false, answers: ['', '', ''], unsure: [false, false, false], dictation: '' });
    const notify = text => { $('notice').textContent = text; $('notice').hidden = !text; };
    const minutes = seconds => `${(seconds / 60).toFixed(1)} min`;
    const stamp = seconds => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
    function save() {
        if (!state) return;
        if (current && draft) state.pool.draft = { id: current.id, phase, value: draft };
        try { Q.persist(localStorage, state); } catch { notify('Listening progress could not be saved. Storage may be full or disabled. Export your progress before leaving.'); }
    }
    function record() { return current ? state.pool.records[current.id] : null; }
    function updateProgress() {
        const stats = Q.stats(state, clips);
        $('progress-label').textContent = `${stats.completed}/${stats.total} clips completed · ${stats.unseen} unseen · ${stats.bookmarked} bookmarked`;
        $('bookmark').textContent = state.bookmarks.includes(current?.id) ? 'Bookmarked ✓' : 'Bookmark clip';
        $('bookmark').setAttribute('aria-pressed', String(state.bookmarks.includes(current?.id)));
    }
    function accountTime() {
        const now = performance.now();
        if (clock && draft && isPlaying && !player.seeking && !player.paused && !player.ended) draft.seconds += Math.max(0, now - clock) / 1000;
        clock = isPlaying && !player.paused && !player.ended ? now : 0;
        if (Date.now() - lastSave > 2000) { save(); lastSave = Date.now(); }
    }
    async function playFromBeginning() {
        accountTime();
        player.currentTime = 0;
        try { await player.play(); } catch { $('audio-message').textContent = 'Playback could not start. Use the audio play button or reload the local recording.'; }
    }
    function hideReview() { $('review').hidden = true; $('review').replaceChildren(); }
    function setClip(clip, resume = false, review = false) {
        accountTime(); player.pause(); flushReviewTime();
        if (current && draft && draft.seconds > 0 && !resume && record()) { record().unsubmittedSeconds = (record().unsubmittedSeconds || 0) + draft.seconds; draft.seconds = 0; }
        clock = 0; isPlaying = false; hideReview(); notify('');
        current = clip;
        if (!current) {
            $('exercise').hidden = true;
            notify('No clips match these filters. Choose another difficulty/accent, or turn off “Bookmarked only”.'); updateProgress(); return;
        }
        $('exercise').hidden = false;
        state.pool.current = current.id;
        const saved = state.pool.draft;
        draft = resume && saved?.id === current.id ? { ...blankDraft(), ...saved.value } : blankDraft();
        phase = resume && saved?.id === current.id ? saved.phase : 'listen';
        attempt = record()?.attempts.at(-1) || null;
        if (review && attempt) phase = 'review';
        if (phase === 'review' && !attempt) phase = 'listen';
        player.src = current.audio; player.playbackRate = state.settings.speed;
        $('speed').value = state.settings.speed;
        $('audio-message').textContent = 'Original recording · no voice synthesis or speed changes in the stored file.';
        $('clip-meta').innerHTML = `<span class="badge">${esc(current.difficulty)}</span><span class="badge">${Math.round(current.duration)} seconds</span><span class="badge">${esc(current.regionalAccent.replace('Canada (Québec) - ', ''))}</span>`;
        renderPhase(); updateProgress(); save();
    }
    function next() {
        accountTime(); player.pause();
        flushReviewTime();
        if (current && draft && draft.seconds > 0) { record().unsubmittedSeconds = (record().unsubmittedSeconds || 0) + draft.seconds; draft.seconds = 0; }
        if (current && record()?.status === 'seen') record().status = 'skipped';
        setClip(Q.next(C, state, clips));
    }
    function rememberDraft() {
        if ($('summary')) draft.summary = $('summary').value;
        if ($('summary-aloud')) draft.summaryAloud = $('summary-aloud').checked;
        if ($('dictation')) draft.dictation = $('dictation').value;
        document.querySelectorAll('[data-answer]').forEach(input => draft.answers[Number(input.dataset.answer)] = input.value);
        document.querySelectorAll('[data-unsure]').forEach(input => draft.unsure[Number(input.dataset.unsure)] = input.checked);
        save();
        if ($('questions-button')) $('questions-button').disabled = !Q.canShowQuestions(draft);
        if ($('reveal')) $('reveal').disabled = !Q.canReveal(draft);
    }
    function bindNotes() { $('phase-content').querySelectorAll('textarea,input').forEach(input => input.addEventListener('input', rememberDraft)); }
    function renderPhase() {
        hideReview();
        $('clip-heading').textContent = phase === 'review' ? current.title : 'Listening challenge';
        if (phase === 'listen' || phase === 'listen-again') {
            const again = phase === 'listen-again';
            $('phase-content').innerHTML = `<div class="steps">${again ? 'Listen again without the transcript' : '1 / 3 · First listening'}</div><div class="instructions">${again ? 'Réécoutez sans lire. Essayez de retrouver les détails et les expressions que vous venez d’étudier.' : 'Écoutez une première fois sans transcription. Cherchez le sens général, la situation et les détails importants. Les questions et les explications resteront cachées.'}</div><label class="check"><input id="dictation-mode" type="checkbox" ${state.settings.dictation ? 'checked' : ''}>Optional dictation mode</label><div id="dictation-container" ${state.settings.dictation ? '' : 'hidden'}><label for="dictation">Notez exactement ce que vous entendez, y compris les formes familières.</label><textarea id="dictation" class="notes" placeholder="Votre dictée reste sur cet appareil…">${esc(draft.dictation)}</textarea><p class="privacy-note">La dictée n’est pas corrigée automatiquement. Vous pourrez la comparer à la transcription après vos réponses.</p></div><div class="actions">${again ? '<button id="back-review" class="primary">Back to review</button>' : `<button id="summary-button" class="primary" ${draft.listened ? '' : 'disabled'}>I’m ready to summarise</button><button id="ack-listening">Finish first listening</button>`}</div>`;
            $('dictation-mode').onchange = () => { state.settings.dictation = $('dictation-mode').checked; $('dictation-container').hidden = !state.settings.dictation; save(); };
            if (again) $('back-review').onclick = () => { accountTime(); player.pause(); phase = 'review'; renderPhase(); save(); };
            else {
                $('summary-button').onclick = () => { accountTime(); player.pause(); phase = 'summary'; renderPhase(); save(); };
                $('ack-listening').onclick = () => { accountTime(); if (draft.seconds < 1) { notify('Play the recording before continuing.'); return; } draft.listened = true; $('summary-button').disabled = false; $('ack-listening').disabled = true; save(); };
            }
        } else if (phase === 'summary') {
            $('phase-content').innerHTML = `<div class="steps">2 / 3 · Your understanding</div><div class="instructions">Résumez ce que vous avez compris avant de découvrir les questions. Vous pouvez écrire ou résumer à voix haute.</div><label for="summary">Votre résumé, sans consulter de transcription</label><textarea id="summary" class="notes" placeholder="De quoi parle-t-on ? Qu’avez-vous retenu ?">${esc(draft.summary)}</textarea><label class="check"><input id="summary-aloud" type="checkbox" ${draft.summaryAloud ? 'checked' : ''}>I summarised aloud.</label><div class="actions"><button id="questions-button" class="primary" ${Q.canShowQuestions(draft) ? '' : 'disabled'}>Continue to questions</button><button id="listen-more">Replay</button></div>`;
            $('questions-button').onclick = () => { rememberDraft(); if (!Q.canShowQuestions(draft)) return; phase = 'questions'; renderPhase(); save(); };
            $('listen-more').onclick = playFromBeginning;
        } else if (phase === 'questions') {
            $('phase-content').innerHTML = `<div class="steps">3 / 3 · Comprehension questions</div><div class="instructions">Répondez avec vos propres mots. Vous pouvez réécouter. Si un détail vous échappe, indiquez-le plutôt que de deviner.</div>${current.questions.map((q, i) => `<div class="question-row"><label for="answer-${i}">${i + 1}. ${esc(q.question)}</label><textarea id="answer-${i}" data-answer="${i}" class="notes">${esc(draft.answers[i])}</textarea><label class="check"><input data-unsure="${i}" type="checkbox" ${draft.unsure[i] ? 'checked' : ''}>Je ne sais pas encore.</label></div>`).join('')}<div class="actions"><button id="reveal" class="primary" ${Q.canReveal(draft) ? '' : 'disabled'}>Finish attempt &amp; reveal review</button><button id="listen-more">Replay before answering</button></div>`;
            $('listen-more').onclick = playFromBeginning;
            $('reveal').onclick = () => {
                rememberDraft(); if (!Q.canReveal(draft)) return;
                accountTime(); player.pause(); attempt = Q.attempt(C, state, current, draft); draft.seconds = 0; phase = 'review'; save(); renderPhase(); updateProgress();
            };
        } else if (phase === 'review') {
            $('phase-content').innerHTML = '<div class="steps">Review · compare and listen deliberately</div><p>Comparez vos réponses aux éléments de réponse. D’autres formulations peuvent être tout aussi justes. Évaluez vous-même les détails compris.</p><div class="actions"><button id="listen-hidden">Listen without transcript</button><button id="retry">Retry without hints</button><button id="complete">Mark completed</button><button id="complete-next" class="primary">Complete &amp; next unseen</button></div>';
            $('listen-hidden').onclick = () => { phase = 'listen-again'; renderPhase(); save(); playFromBeginning(); };
            $('retry').onclick = () => {
                accountTime(); player.pause(); flushReviewTime(); draft = blankDraft(); phase = 'listen'; player.currentTime = 0; renderPhase(); save();
            };
            $('complete').disabled = record().status === 'completed';
            $('complete').textContent = record().status === 'completed' ? 'Completed ✓' : 'Mark completed';
            const complete = () => { accountTime(); player.pause(); flushReviewTime(); record().status = 'completed'; record().completedAt ||= new Date().toISOString(); save(); updateProgress(); };
            $('complete').onclick = () => { complete(); renderPhase(); };
            $('complete-next').onclick = () => { complete(); next(); };
            renderReview();
        }
        bindNotes();
    }
    function flushReviewTime() {
        if (attempt && draft && ['review', 'listen-again'].includes(phase)) { attempt.seconds += draft.seconds; draft.seconds = 0; }
    }
    function highlightedTranscript(clip) {
        const tokens = [];
        for (const e of clip.expressions) tokens.push({ text: e.surface, kind: 'expression', definition: e.definition });
        for (const u of clip.uncertainties) tokens.push({ text: u.text, kind: 'uncertain', definition: u.reason });
        tokens.sort((a, b) => b.text.length - a.text.length);
        if (!tokens.length) return esc(clip.transcript);
        const pattern = new RegExp(tokens.map(t => t.text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'giu');
        let output = '', position = 0;
        for (const match of clip.transcript.matchAll(pattern)) {
            const token = tokens.find(t => t.text.toLocaleLowerCase('fr') === match[0].toLocaleLowerCase('fr'));
            output += esc(clip.transcript.slice(position, match.index)) + `<mark class="${token.kind === 'uncertain' ? 'uncertain' : ''}" title="${esc(token.definition)}">${esc(match[0])}</mark>`;
            position = match.index + match[0].length;
        }
        return output + esc(clip.transcript.slice(position));
    }
    function renderReview() {
        if (!attempt) return;
        const s = current.source;
        const transcriptNotice = current.transcriptStatus === 'human-reviewed'
            ? 'Transcription vérifiée humainement.'
            : current.transcriptStatus === 'source-and-local-asr-compared'
                ? 'Transcription comparée au texte de la source et à deux modèles de reconnaissance locale. Elle n’a pas été certifiée par une personne locutrice native. Les incertitudes identifiées sont marquées en jaune.'
                : 'Transcription établie et comparée avec deux modèles de reconnaissance locale, sans transcription certifiée fournie par la source. Elle n’a pas été certifiée par une personne locutrice native. Les incertitudes identifiées sont marquées en jaune.';
        $('review').hidden = false;
        $('review').innerHTML = `<div lang="fr"><h2>${esc(current.title)}</h2><p class="muted">${esc(current.recordingKind)} · ${esc(current.topic)}</p><h3>Transcription du français oral</h3><p class="privacy-note">${transcriptNotice} Les tournures familières sont conservées ; la version standard est séparée ci-dessous.</p><p class="transcript">${highlightedTranscript(current)}</p>${current.uncertainties.length ? `<details open><summary>Passages incertains à vérifier</summary><ul>${current.uncertainties.map(u => `<li><strong>${esc(u.text)}</strong> — ${esc(u.reason)}</li>`).join('')}</ul><p class="privacy-note">Ces passages ne servent pas de base aux réponses de compréhension ni à une correction automatique de dictée.</p></details>` : ''}<h3>Reformulation en français standard</h3><p class="model">${esc(current.reformulation)}</p><h3>Résumé</h3><p>${esc(current.summary)}</p><h3>Expressions et formes orales</h3>${current.expressions.map((e, i) => `<div class="expression"><strong>${esc(e.expression)}</strong><p>${esc(e.definition)}</p><p><em>${esc(e.example)}</em></p><button data-save-expression="${i}">Save to French vocabulary</button></div>`).join('')}<h3>Questions et éléments de réponse</h3>${current.questions.map((q, i) => `<div class="question-row"><strong>${i + 1}. ${esc(q.question)}</strong><p>${esc(q.answer)}</p><p class="muted">Votre réponse : ${esc(attempt.answers[i] || 'Je ne savais pas encore.')}</p><div class="self-check" role="group" aria-label="Self-check question ${i + 1}"><span>Did I understand?</span><button data-check="${i}" data-value="yes" aria-pressed="${attempt.comprehension[i] === true}">Yes</button><button data-check="${i}" data-value="no" aria-pressed="${attempt.comprehension[i] === false}">Not yet</button><button data-check="${i}" data-value="unrated" aria-pressed="${attempt.comprehension[i] === null}">Unrated</button></div></div>`).join('')}<details><summary>Mon résumé et ma dictée</summary><p class="attempt-notes">${esc(attempt.summary || (attempt.summaryAloud ? 'Résumé effectué à voix haute.' : 'Aucun résumé écrit.'))}</p><h3>Dictée personnelle</h3><p class="attempt-notes">${esc(attempt.dictation || 'Aucune dictée pour cette tentative.')}</p></details><h3>Tentatives précédentes</h3><div class="table-scroll"><table><thead><tr><th>Tentative</th><th>Date</th><th>Écoute</th><th>Autoévaluation</th></tr></thead><tbody>${record().attempts.map((a, i) => `<tr><td>${i + 1}</td><td>${esc(new Date(a.at).toLocaleString())}</td><td>${minutes(a.seconds)}</td><td>${a.comprehension.filter(x => x === true).length}/${a.comprehension.filter(x => x !== null).length} questions notées</td></tr>`).join('')}</tbody></table></div></div><div class="attribution"><strong>Source & permitted usage</strong><p>${esc(s.attribution)} <a href="${esc(s.licenseUrl)}" target="_blank" rel="noopener">${esc(s.license)}</a></p><p>${esc(s.permittedUsage)}</p><p>Original: ${esc(s.recording)} · ${stamp(s.start)}–${stamp(s.end)} · <a href="${esc(s.url)}" target="_blank" rel="noopener">Source recording</a></p><p>${esc(s.changes)}</p><p>${esc(current.accentEvidence)} · Age band: ${esc(current.ageBand || 'Not documented')}.</p></div>`;
        $('review').querySelectorAll('[data-check]').forEach(button => button.onclick = () => { attempt.comprehension[Number(button.dataset.check)] = button.dataset.value === 'yes' ? true : button.dataset.value === 'no' ? false : null; save(); renderReview(); });
        $('review').querySelectorAll('[data-save-expression]').forEach(button => button.onclick = () => {
            try {
                const speaking = C.loadState(localStorage), e = current.expressions[Number(button.dataset.saveExpression)];
                if (!speaking.expressions.some(x => x.language === 'fr' && x.expression === e.expression)) speaking.expressions.push({ expression: e.expression, word: e.expression, definition: e.definition, example: e.example, language: 'fr', type: 'quebec-listening', difficulty: current.difficulty, source: current.id, sourceTitle: current.title, addedAt: new Date().toISOString() });
                C.persist(localStorage, speaking); button.textContent = 'Saved ✓';
            } catch (error) { notify(`Expression not saved: ${error.message}`); }
        });
    }
    function showView(nextView) {
        accountTime(); player.pause(); flushReviewTime(); save(); view = nextView;
        for (const name of ['practice', 'history', 'progress', 'sources']) $(name + '-view').hidden = name !== view;
        document.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
        if (view === 'history') renderHistory();
        if (view === 'progress') renderProgress();
        if (view === 'sources') renderSources();
    }
    function renderHistory() {
        const items = clips.filter(c => state.pool.records[c.id] || state.bookmarks.includes(c.id));
        $('history-view').innerHTML = `<h2>Listening history & bookmarks</h2><p class="muted">Review a previous attempt or intentionally retry it without consuming the selection queue.</p>${items.length ? items.map(c => { const r = state.pool.records[c.id]; return `<div class="history-item"><div><strong>${state.bookmarks.includes(c.id) ? '★ ' : ''}${esc(c.title)}</strong><small>${esc(r?.status || 'bookmarked')} · ${r?.attempts.length || 0} attempts · ${esc(c.difficulty)} · ${esc(c.regionalAccent)}</small></div><div class="actions"><button data-open="${c.id}">${r?.attempts.length ? 'Review' : 'Listen'}</button><button data-history-bookmark="${c.id}">${state.bookmarks.includes(c.id) ? 'Remove bookmark' : 'Bookmark'}</button></div></div>`; }).join('') : '<p class="empty">No listening history yet.</p>'}`;
        $('history-view').querySelectorAll('[data-open]').forEach(button => button.onclick = () => { const clip = clips.find(c => c.id === button.dataset.open); setClip(clip, false, Boolean(state.pool.records[clip.id]?.attempts.length)); showView('practice'); });
        $('history-view').querySelectorAll('[data-history-bookmark]').forEach(button => button.onclick = () => { toggleBookmark(button.dataset.historyBookmark); renderHistory(); });
    }
    function renderProgress() {
        const s = Q.stats(state, clips, C.localDay);
        $('progress-view').innerHTML = `<h2>Listening progress</h2><div class="stats-grid">${[[`${s.completed}/${s.total}`, 'Completed'], [s.remaining, 'Remaining'], [minutes(s.seconds), 'Listening time'], [s.bookmarked, 'Bookmarked clips'], [s.attempts, 'Attempts'], [s.repeats, 'Repeated attempts'], [s.practiceDays, 'Practice days'], [s.comprehension === null ? 'Unrated' : s.comprehension + '%', 'Self-checked comprehension']].map(([value, label]) => `<div class="stat"><strong>${value}</strong><span>${label}</span></div>`).join('')}</div><div class="card" style="margin-top:24px"><p class="muted">Comprehension percentages include only questions you marked yourself. They are not an automatic evaluation. Unrated questions are excluded.</p><h3>By difficulty</h3>${['B2', 'C1', 'C2'].map(level => { const x = Q.stats(state, clips.filter(c => c.difficulty === level)); return `<p>${level}: ${x.completed}/${x.total} completed · ${minutes(x.seconds)}</p>`; }).join('')}<h3>Self-check history</h3>${s.evolution.length ? `<div class="table-scroll"><table><thead><tr><th>Date</th><th>Clip</th><th>Understood / rated</th></tr></thead><tbody>${s.evolution.map(a => `<tr><td>${esc(new Date(a.at).toLocaleDateString())}</td><td>${esc(a.title)}</td><td>${a.correct}/${a.rated}</td></tr>`).join('')}</tbody></table></div>` : '<p>No questions rated yet. Compare your answers during a review and choose “Oui” or “Pas encore”.</p>'}</div>`;
    }
    function renderSources() {
        $('sources-view').innerHTML = `<h2>Sources, permissions & collection limits</h2><p>${clips.length} clips are bundled locally against a target of ${manifest.target}. Original voices and speaking speed are preserved. The collection contains ${clips.filter(c => c.source.id === 'silencio-global-french').length} prompted spontaneous monologues and ${clips.filter(c => c.source.id === 'podga-02').length} professional interview/conversation excerpts. These are explicitly labelled; they do not represent 200 casual conversations.</p><p>Short recordings are not extended, repeated or joined. Regional labels come from source metadata; they are not inferred from a voice. Transcription uncertainty is disclosed on every review. Addresses, contact information and unnecessary identifying details are excluded from selected excerpts; public attribution and cited authors remain visible.</p>${registry.sources.map(s => `<div class="source-card"><h3><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)}</a></h3><span class="badge">${esc(s.redistribution)}</span><p>${esc(s.blocker || s.limitations || '')}</p>${s.license ? `<p>${esc(s.attribution)} <a href="${esc(s.licenseUrl)}" target="_blank" rel="noopener">${esc(s.license)}</a></p><p>${esc(s.permittedUsage)}</p>` : ''}<a href="${esc(s.licenseEvidence)}" target="_blank" rel="noopener">License / access evidence</a></div>`).join('')}`;
    }
    function toggleBookmark(id) {
        if (state.bookmarks.includes(id)) state.bookmarks = state.bookmarks.filter(x => x !== id); else state.bookmarks.push(id);
        save(); updateProgress();
    }
    function download(filename, data) {
        const url = URL.createObjectURL(new Blob([data], { type: 'application/json' })), a = document.createElement('a'); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    async function init() {
        try {
            const load = async url => { const response = await fetch(url); if (!response.ok) throw new Error(`Could not load ${url}. Open online once, then reload for offline installation.`); return response.json(); };
            [manifest, registry] = await Promise.all([load('clips.json'), load('sources.json')]);
            const errors = Q.validateManifest(manifest, registry); if (errors.length) throw new Error(errors.slice(0, 3).join('; '));
            clips = manifest.clips; state = Q.load(localStorage, C, clips);
            $('library-count').textContent = `${clips.length} authentic clips · target: ${manifest.target}`;
            $('library-description').textContent = `${clips.filter(c => c.source.id === 'silencio-global-french').length} spontaneous responses by source-labelled native Quebec French speakers; ${clips.filter(c => c.source.id === 'podga-02').length} professional interview/conversation excerpts. Exact regions and individual demographics are shown only when documented. The target of 200 suitable clips has not been reached.`;
            $('accent').innerHTML = '<option value="">All documented accents</option>' + [...new Set(clips.map(c => c.regionalAccent))].sort().map(a => `<option value="${esc(a)}">${esc(a.replace('Canada (Québec) - ', ''))}</option>`).join('');
            state.pool.filters ||= { difficulty: '', accent: '', bookmarked: false };
            $('accent').value = state.pool.filters.accent; $('difficulty').value = state.pool.filters.difficulty; $('bookmarked-only').checked = state.pool.filters.bookmarked;
            $('workspace').hidden = false;
            $('next').onclick = next; $('replay').onclick = playFromBeginning; $('bookmark').onclick = () => toggleBookmark(current.id);
            $('speed').onchange = () => { accountTime(); state.settings.speed = Number($('speed').value); player.playbackRate = state.settings.speed; save(); };
            for (const field of ['difficulty', 'accent']) $(field).onchange = () => { state.pool.filters[field] = $(field).value; save(); };
            $('bookmarked-only').onchange = () => { state.pool.filters.bookmarked = $('bookmarked-only').checked; save(); };
            document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => showView(button.dataset.view));
            $('source-link').onclick = event => { event.preventDefault(); showView('sources'); };
            $('export').onclick = () => { accountTime(); flushReviewTime(); save(); download(`quebec-listening-${C.localDay(new Date())}.json`, JSON.stringify(state, null, 2)); };
            $('import').onchange = async event => {
                const file = event.target.files[0]; if (!file) return;
                try { const imported = JSON.parse(await file.text()); if (!Q.validState(imported)) throw new Error('Not a valid listening progress backup.'); if (!confirm('Replace listening progress and bookmarks? Word and speaking progress will remain unchanged.')) return; player.pause(); state = imported; current = null; draft = null; save(); location.reload(); } catch (error) { notify(`Backup not restored: ${error.message}`); } finally { event.target.value = ''; }
            };
            $('reset').onclick = () => { if (!confirm('Reset listening history, notes, self-checks and bookmarks? Saved expressions, word data and speaking progress will remain unchanged.')) return; player.pause(); current = null; draft = null; state = Q.freshState(C, clips); save(); $('difficulty').value = ''; $('accent').value = ''; $('bookmarked-only').checked = false; showView('practice'); next(); };
            player.addEventListener('play', () => { $('audio-message').textContent = 'Playing locally.'; });
            player.addEventListener('playing', () => { isPlaying = true; clock = performance.now(); });
            for (const name of ['waiting', 'stalled']) player.addEventListener(name, () => { accountTime(); isPlaying = false; clock = 0; });
            player.addEventListener('pause', () => { const now = performance.now(); if (clock && draft && isPlaying && !player.seeking) draft.seconds += Math.max(0, now - clock) / 1000; clock = 0; isPlaying = false; flushReviewTime(); save(); });
            player.addEventListener('seeking', () => { clock = 0; isPlaying = false; });
            player.addEventListener('seeked', () => { isPlaying = !player.paused && player.readyState >= 3; clock = isPlaying ? performance.now() : 0; });
            player.addEventListener('ended', () => { if (!draft) return; if (clock && isPlaying) draft.seconds += Math.max(0, performance.now() - clock) / 1000; clock = 0; isPlaying = false; draft.listened = true; flushReviewTime(); if ($('summary-button')) $('summary-button').disabled = false; save(); });
            player.addEventListener('error', () => { $('audio-message').textContent = 'This local audio file is unavailable or unsupported. Reconnect once to finish downloading clips, or try another recording.'; clock = 0; });
            setInterval(accountTime, 1000);
            window.addEventListener('pagehide', () => { accountTime(); flushReviewTime(); save(); });
            const initial = clips.find(c => c.id === state.pool.current);
            if (initial) setClip(initial, true); else next();
            if (location.hash === '#sources') showView('sources');
            if (!clips.length) { $('exercise').hidden = true; $('next').disabled = true; notify('No authorized clips are installed. See Sources & licenses for access blockers.'); }
        } catch (error) {
            $('fatal').hidden = false; $('fatal').textContent = error.message;
            const button = document.createElement('button'); button.textContent = 'Download saved listening data for recovery'; button.onclick = () => { try { download('listening-recovery.json', localStorage.getItem(Q.STORAGE_KEY) || '{}'); } catch { notify('Browser storage is unavailable.'); } }; $('fatal').append(document.createElement('br'), button);
            const reset = document.createElement('button'); reset.textContent = 'Reset invalid listening data'; reset.onclick = () => { if (!confirm('Remove listening progress only? Download it first if you want to recover it. Speaking and vocabulary data will remain unchanged.')) return; try { localStorage.removeItem(Q.STORAGE_KEY); location.reload(); } catch { notify('Browser storage is unavailable.'); } }; $('fatal').append(reset);
        }
        installOffline();
    }
    async function installOffline() {
        if (!('serviceWorker' in navigator) || !window.isSecureContext) { $('offline-state').textContent = 'Offline access requires HTTPS or localhost'; return; }
        try {
            navigator.serviceWorker.addEventListener('message', event => { if (event.data?.type === 'listening-cache-progress') $('offline-state').textContent = `Storing audio offline · ${event.data.done}/${event.data.total}`; });
            await navigator.serviceWorker.register('sw.js');
            const registration = await navigator.serviceWorker.ready;
            const channel = new MessageChannel();
            channel.port1.onmessage = event => { $('offline-state').textContent = event.data.ready ? `Ready offline · ${event.data.total} audio clips` : 'Offline download incomplete · reload online'; };
            registration.active.postMessage({ type: 'listening-cache-status' }, [channel.port2]);
        } catch { $('offline-state').textContent = 'Offline download unavailable · reload online'; }
    }
    init();
})();
