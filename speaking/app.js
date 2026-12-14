(() => {
    'use strict';
    const C = SpeakingCore, $ = id => document.getElementById(id);
    const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const names = { reformulation: 'Spontaneous Reformulation', impromptu: 'Impromptu Speaking' };
    const categoryNames = { Psychology: 'Psychologie', Philosophy: 'Philosophie', Economics: 'Économie', Science: 'Sciences', Technology: 'Technologie', History: 'Histoire', 'Human behavior': 'Comportement humain', Relationships: 'Relations', Business: 'Entreprise', Society: 'Société', Productivity: 'Productivité', 'Personal development': 'Développement personnel', Ethics: 'Éthique', 'Everyday life': 'Vie quotidienne' };
    const instructions = {
        en: { read: 'Read this passage once. Focus on its meaning and structure, rather than memorising sentences. When ready, the text will disappear.', speak: 'Explain the passage aloud in your own words. Preserve the main ideas and use your own sentence structures. Do not consult the original.', impromptu: 'Answer aloud without notes. Take a position, develop your reasons, and consider another perspective. There is no single correct opinion.', prep: 'Gather your thoughts. Begin speaking when the preparation countdown ends.', retry: 'Try again deliberately using at least three expressions you have just studied. Keep the explanation natural.', compare: 'Compare your response with the model. What ideas were missing? Which vocabulary and sentence structures would improve your next attempt?', follow: 'Explore the follow-up aloud. Consider an opposing perspective and explain how it affects your position.', ready: 'Ready to reformulate', ideas: 'Key ideas', angles: 'Discussion angles', expressions: 'Useful expressions', original: 'Original passage', model: 'One possible reformulation', answer: 'One possible answer', followUp: 'Follow-up question', rubric: 'Self-assessment is optional. Rate only what you can judge from your own attempt. Leave a criterion unrated if you are unsure.' },
        fr: { read: 'Lisez ce passage une seule fois. Retenez le sens et la structure plutôt que les phrases exactes. Le texte disparaîtra lorsque vous serez prêt.', speak: 'Expliquez le passage à voix haute avec vos propres mots. Préservez les idées principales en variant les formulations. Ne consultez pas le texte original.', impromptu: 'Répondez à voix haute, sans notes. Prenez position, développez vos raisons et envisagez un autre point de vue. Il n’existe pas une seule opinion correcte.', prep: 'Rassemblez vos idées. Commencez à parler à la fin du compte à rebours de préparation.', retry: 'Recommencez en intégrant au moins trois expressions que vous venez d’étudier. Gardez une formulation naturelle.', compare: 'Comparez votre réponse au modèle. Quelles idées manquaient ? Quels mots et quelles structures pourraient améliorer votre prochaine tentative ?', follow: 'Répondez à la question complémentaire à voix haute. Envisagez un point de vue opposé et expliquez son effet sur votre position.', ready: 'Prêt à reformuler', ideas: 'Idées principales', angles: 'Pistes de réflexion', expressions: 'Expressions utiles', original: 'Passage original', model: 'Une reformulation possible', answer: 'Une réponse possible', followUp: 'Question complémentaire', rubric: 'L’autoévaluation est facultative. Évaluez uniquement ce que vous pouvez apprécier dans votre tentative. Laissez un critère vide en cas de doute.' }
    };
    const criteria = [['clarity', 'Clarity of expression'], ['fluency', 'Verbal fluency'], ['richness', 'Vocabulary richness'], ['precision', 'Vocabulary precision'], ['grammar', 'Grammatical accuracy'], ['structure', 'Sentence structure'], ['coherence', 'Logical coherence'], ['confidence', 'Confidence']];
    const extraCriteria = { reformulation: [['accuracy', 'Accuracy of reformulation'], ['recall', 'Recall of key ideas'], ['wording', 'Use of different wording']], impromptu: [['argumentation', 'Quality of argumentation'], ['spontaneity', 'Spontaneous idea development'], ['perspectives', 'Considering different perspectives']] };
    let state, banks = {}, current = null, phase = 'idle', view = 'practice', timer = new C.Countdown(), tick, runToken = 0, attemptKind = 'first', baseSeconds = 0, audio = new LocalRecordings(), audioUrls = [], audioContext, working = false, lastSnapshot = 0;
    const bank = () => banks[`${state.language}-${state.type}`];
    const p = () => C.pool(state, state.language, state.type, bank());
    const t = () => instructions[state.language];
    const languageName = () => state.language === 'en' ? 'English' : 'French';
    const notify = message => { $('notice').textContent = message; $('notice').hidden = !message; };
    function save() { try { C.persist(localStorage, state); return true; } catch { notify('Progress could not be saved. Browser storage may be full or disabled. Export a backup before leaving.'); return false; } }
    const formatTime = seconds => `${Math.floor(Math.ceil(seconds) / 60).toString().padStart(2, '0')}:${(Math.ceil(seconds) % 60).toString().padStart(2, '0')}`;
    const duration = seconds => `${Math.round(seconds / 6) / 10} min`;
    function updateProgress() {
        const s = C.stats(state, banks, state.language, state.type);
        $('progress').textContent = `${s.completed}/${s.total} exercises completed`;
        $('seen-progress').textContent = `${s.unseen} unseen · ${s.remaining} remaining to complete`;
    }
    function sound() {
        if (!state.settings.sound) return;
        try { const ctx = audioContext || new (window.AudioContext || window.webkitAudioContext)(); audioContext = ctx; const oscillator = ctx.createOscillator(), gain = ctx.createGain(); gain.gain.value = .12; oscillator.frequency.value = 660; oscillator.connect(gain); gain.connect(ctx.destination); oscillator.start(); oscillator.stop(ctx.currentTime + .2); } catch { /* Sound is optional. */ }
    }
    function snapshot() {
        if (!current || !['reading', 'preparation', 'speaking'].includes(phase)) return;
        p().active = { id: current.id, phase, kind: attemptKind, seconds: phase === 'speaking' ? baseSeconds + timer.spent() : baseSeconds };
        save();
    }
    function clearClock() { clearInterval(tick); timer.pause(); }
    function clockMarkup() { return `<div class="timer-row"><div><div id="timer-caption" class="timer-caption"></div><div id="clock" class="clock" role="timer" aria-label="Time remaining"></div></div><span id="record-status" class="record-status" role="status"></span></div><div class="actions"><button id="start-timer">Start</button><button id="pause-timer">Pause</button><button id="restart-timer">Restart timer</button><button id="finish" class="primary">Finish early</button></div>`; }
    function renderTimer() {
        $('clock').textContent = formatTime(timer.remaining());
        $('timer-caption').textContent = phase === 'reading' ? 'Reading' : phase === 'preparation' ? 'Preparation' : (timer.running ? 'Speaking' : 'Speaking · paused');
        $('start-timer').textContent = timer.spent() > 0 ? 'Resume' : 'Start';
        $('start-timer').disabled = timer.running || working;
        $('pause-timer').disabled = !timer.running || working;
        $('restart-timer').disabled = working;
        $('finish').disabled = working || (phase === 'speaking' && baseSeconds + timer.spent() < 1);
        if ($('record-status')) $('record-status').textContent = audio.recorder ? (audio.recorder.state === 'paused' ? 'Recording paused' : '● Recording locally') : '';
    }
    function bindTimer() {
        $('start-timer').onclick = async () => {
            if (working) return;
            if (phase === 'speaking' && !audio.recorder && state.settings.recording) { await startSpeaking(false); return; }
            timer.start(); audio.resume(); renderTimer();
        };
        $('pause-timer').onclick = () => { timer.pause(); audio.pause(); snapshot(); renderTimer(); };
        $('restart-timer').onclick = async () => {
            const spent = phase === 'speaking' ? timer.spent() : 0;
            baseSeconds += spent;
            timer.reset(Number(state.settings[phase === 'preparation' ? 'preparation' : phase === 'reading' ? 'reading' : 'speaking']));
            timer.start(); audio.resume(); snapshot(); renderTimer();
        };
        $('finish').onclick = () => phase === 'reading' ? prepare('first') : phase === 'preparation' ? startSpeaking() : finishAttempt();
        renderTimer();
        tick = setInterval(async () => {
            if (!['reading', 'preparation', 'speaking'].includes(phase) || working) return;
            renderTimer();
            if (Date.now() - lastSnapshot > 3000) { snapshot(); lastSnapshot = Date.now(); }
            if (timer.running && timer.remaining() <= 0) {
                timer.pause(); sound();
                if (phase === 'reading') await prepare('first');
                else if (phase === 'preparation') await startSpeaking();
                else await finishAttempt();
            }
        }, 100);
    }
    function meta() { return `<div class="exercise-meta"><span class="badge">${escape(state.language === 'fr' ? categoryNames[current.category] : current.category)}</span><span class="badge">${escape(current.difficulty)}</span><span class="badge">${languageName()}</span></div>`; }
    function stopUrls() { audioUrls.forEach(url => URL.revokeObjectURL(url)); audioUrls = []; }
    function hideReview() { runToken++; $('review').hidden = true; $('review').replaceChildren(); stopUrls(); }
    function renderReading() {
        clearClock(); hideReview(); notify(''); phase = 'reading'; baseSeconds = 0; attemptKind = 'first';
        $('exercise').innerHTML = `${meta()}<div lang="${state.language}"><h2>${escape(current.title)}</h2><div class="instructions">${escape(t().read)}</div><p class="passage">${escape(current.passage)}</p><button id="ready" class="primary">${escape(t().ready)}</button></div>${state.settings.reading ? clockMarkup() : ''}`;
        $('ready').onclick = () => prepare('first');
        if (state.settings.reading) { timer.reset(Number(state.settings.reading)); timer.start(); bindTimer(); }
        snapshot();
    }
    function speakingSurface(message) {
        $('exercise').innerHTML = `${meta()}<div lang="${state.language}"><h2>${escape(names[state.type])}</h2>${(state.type === 'impromptu' || attemptKind === 'follow-up') ? `<p class="question">${escape(attemptKind === 'follow-up' ? current.followUp : current.question)}</p>` : ''}<div class="instructions">${escape(message)}</div></div>${clockMarkup()}`;
    }
    async function prepare(kind = 'first') {
        clearClock(); hideReview(); notify(''); attemptKind = kind; baseSeconds = 0;
        phase = 'preparation'; speakingSurface(kind === 'retry' ? t().retry : kind === 'follow-up' ? t().follow : state.type === 'reformulation' ? t().speak : t().impromptu);
        timer.reset(Number(state.settings.preparation)); snapshot();
        if (timer.duration === 0) { await startSpeaking(); return; }
        const line = document.createElement('p'); line.lang = state.language; line.textContent = t().prep; line.className = 'muted'; $('exercise').insertBefore(line, $('exercise').lastElementChild);
        timer.start(); bindTimer();
    }
    async function startSpeaking(reset = true) {
        if (working) return;
        const token = ++runToken;
        clearClock(); phase = 'speaking'; working = true;
        speakingSurface(attemptKind === 'retry' ? t().retry : attemptKind === 'follow-up' ? t().follow : state.type === 'reformulation' ? t().speak : t().impromptu);
        if (reset) timer.reset(Number(state.settings.speaking));
        renderTimer();
        if (state.settings.recording) {
            $('record-status').textContent = 'Waiting for microphone permission…';
            try { await audio.start(); }
            catch (error) { notify(error.name === 'NotAllowedError' ? 'Microphone permission was denied. Allow it in browser settings to record a future attempt. Timer practice is available.' : `Recording unavailable: ${error.message}. Timer practice is available.`); }
        }
        if (token !== runToken) { await audio.stop(); working = false; return; }
        working = false; timer.start(); snapshot(); bindTimer();
    }
    async function finishAttempt() {
        if (working || phase !== 'speaking') return;
        clearClock(); working = true; renderTimer();
        const seconds = baseSeconds + timer.spent(), recordPool = p(), exerciseId = current.id;
        const attempt = C.addAttempt(recordPool, exerciseId, seconds, attemptKind);
        recordPool.active = null; save();
        const wasRecording = Boolean(audio.recorder);
        const blob = await audio.stop();
        if (blob?.size) {
            try { await audio.put(attempt.id, blob); attempt.audio = true; save(); }
            catch { notify('The recording could not be stored. Download it now; progress and self-assessment are still available.'); const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = `${attempt.id}.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`; link.textContent = 'Download unsaved recording'; $('notice').append(document.createElement('br'), link); }
        }
        else if (wasRecording) notify('No audio was captured. Check your microphone and try a longer recording. Your speaking time and review are saved.');
        working = false; phase = 'review'; updateProgress(); renderReview();
    }
    async function leaveAttempt() {
        runToken++; clearClock();
        if (phase === 'speaking' && current && baseSeconds + timer.spent() > 0 && !working) await finishAttempt();
        else { await audio.stop(); if (current) p().active = null; }
        working = false; phase = 'idle'; hideReview();
    }
    async function nextExercise() {
        if (working) return;
        await leaveAttempt();
        if (current && p().records[current.id]?.status === 'seen') p().records[current.id].status = 'skipped';
        current = C.selectNext(p(), bank(), p().filters);
        save(); updateProgress();
        if (!current) { $('exercise').innerHTML = '<div class="empty">No exercises match these filters. Choose another category or difficulty.</div>'; return; }
        if (state.type === 'reformulation') renderReading(); else await prepare('first');
    }
    function options(value) { return `<option value="">Unrated</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${Number(value) === n ? 'selected' : ''}>${n}/5</option>`).join('')}`; }
    async function renderReview() {
        clearClock(); hideReview(); phase = 'review';
        const record = p().records[current.id];
        if (!record?.attempts.length) { state.type === 'reformulation' ? renderReading() : prepare('first'); return; }
        $('exercise').innerHTML = `${meta()}<div lang="${state.language}"><h2>${escape(current.title)}</h2>${current.question ? `<p class="question">${escape(current.question)}</p>` : ''}<p class="review-reminder">${escape(t().compare)}</p></div><div class="actions"><button id="retry" class="primary">Retry with 3 expressions</button>${current.followUp ? '<button id="follow">Answer follow-up</button>' : ''}<button id="complete">${record.status === 'completed' ? 'Completed ✓' : 'Mark completed'}</button><button id="complete-next">Complete & next unseen</button></div>`;
        $('retry').onclick = () => prepare('retry');
        if ($('follow')) $('follow').onclick = () => prepare('follow-up');
        $('complete').disabled = record.status === 'completed';
        $('complete').onclick = () => { record.status = 'completed'; record.completedAt = new Date().toISOString(); save(); updateProgress(); renderReview(); };
        $('complete-next').onclick = () => { record.status = 'completed'; record.completedAt ||= new Date().toISOString(); save(); nextExercise(); };
        $('review').hidden = false;
        const allCriteria = [...criteria, ...extraCriteria[state.type]];
        $('review').innerHTML = `<div lang="${state.language}">${current.passage ? `<h3>${t().original}</h3><p class="passage">${escape(current.passage)}</p>` : ''}<h3>${state.type === 'reformulation' ? t().ideas : t().angles}</h3><ul>${(current.keyIdeas || current.angles).map(x => `<li>${escape(x)}</li>`).join('')}</ul><h3>${t().expressions}</h3>${current.expressions.map((e, i) => `<div class="expression"><strong>${escape(e.expression)}</strong><p>${escape(e.definition)}</p><p><em>${escape(e.example)}</em></p><button data-save="${i}">${isSaved(e) ? 'Saved ✓' : 'Save expression'}</button></div>`).join('')}<h3>${state.type === 'reformulation' ? t().model : t().answer}</h3><p class="model">${escape(current.model)}</p>${current.followUp ? `<h3>${t().followUp}</h3><p>${escape(current.followUp)}</p>` : ''}<p class="instructions">${escape(t().retry)}</p></div><h3>Your attempts & optional self-assessment</h3><p lang="${state.language}" class="muted">${escape(t().rubric)}</p><div id="audio-attempts"></div><details open><summary>Compare ratings · 1 low — 5 high</summary><div class="table-scroll"><table class="ratings"><thead><tr><th>Criterion</th>${record.attempts.map((a, i) => `<th>Attempt ${i + 1}<br><small>${a.kind === 'follow-up' ? 'Follow-up' : a.kind === 'retry' ? 'Retry' : 'First response'}</small></th>`).join('')}</tr></thead><tbody>${allCriteria.map(([key, label]) => `<tr><th>${label}</th>${record.attempts.map(a => `<td><select aria-label="${label}, attempt ${record.attempts.indexOf(a) + 1}" data-attempt="${a.id}" data-criterion="${key}">${options(a.scores[key])}</select></td>`).join('')}</tr>`).join('')}</tbody></table></div></details>`;
        $('review').querySelectorAll('[data-save]').forEach(button => button.onclick = () => { saveExpression(current.expressions[Number(button.dataset.save)]); button.textContent = 'Saved ✓'; });
        $('review').querySelectorAll('[data-criterion]').forEach(select => select.onchange = () => { const a = record.attempts.find(a => a.id === select.dataset.attempt); if (select.value) a.scores[select.dataset.criterion] = Number(select.value); else delete a.scores[select.dataset.criterion]; save(); });
        const token = ++runToken;
        for (const [index, attempt] of record.attempts.entries()) {
            const container = document.createElement('div'); container.className = 'attempt';
            container.innerHTML = `<strong>Attempt ${index + 1}</strong> · ${escape(new Date(attempt.at).toLocaleString())} · ${duration(attempt.seconds)}${attempt.kind === 'follow-up' ? ' · follow-up' : ''}`;
            $('audio-attempts').append(container);
            if (attempt.audio) {
                try {
                    const blob = await audio.get(attempt.id);
                    if (token !== runToken) return;
                    if (!blob) { container.append(' · Recording unavailable on this device.'); continue; }
                    const url = URL.createObjectURL(blob); audioUrls.push(url);
                    const player = document.createElement('audio'); player.controls = true; player.src = url; player.setAttribute('aria-label', `Recording of attempt ${index + 1}`); container.append(player);
                    const link = document.createElement('a'); link.href = url; link.download = `${attempt.id}.${blob.type.includes('mp4') ? 'm4a' : 'webm'}`; link.textContent = 'Download recording'; container.append(link);
                    const remove = document.createElement('button'); remove.textContent = 'Delete recording'; remove.onclick = async () => { try { await audio.remove(attempt.id); delete attempt.audio; save(); renderReview(); } catch { notify('Could not delete this recording. Please try again.'); } }; container.append(' ', remove);
                } catch { container.append(' · Audio storage unavailable. Your exercise progress is preserved.'); }
            }
        }
    }
    const isSaved = e => state.expressions.some(x => x.language === state.language && x.expression === e.expression);
    function saveExpression(expression) {
        if (isSaved(expression)) return;
        state.expressions.push({ ...expression, word: expression.expression, language: state.language, type: state.type, difficulty: current.difficulty, source: current.id, sourceTitle: current.title, addedAt: new Date().toISOString() }); save();
    }
    async function setView(next) {
        if (working) return;
        if (next !== 'practice') await leaveAttempt();
        view = next;
        for (const name of ['practice', 'history', 'expressions', 'dashboard']) $(name + '-view').hidden = name !== view;
        document.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === view)));
        if (view === 'history') renderHistory();
        if (view === 'expressions') renderExpressions();
        if (view === 'dashboard') renderDashboard();
        if (view === 'practice' && current && phase === 'idle') restoreCurrent();
    }
    function renderHistory() {
        const items = bank().filter(e => p().records[e.id]).sort((a, b) => p().records[b.id].lastSeen.localeCompare(p().records[a.id].lastSeen));
        $('history-view').innerHTML = `<h2>${languageName()} · ${names[state.type]} history</h2><p class="muted">Seen exercises remain in history when filters change. Skipped exercises reveal no review material until you attempt them.</p>${items.length ? items.map(e => { const r = p().records[e.id]; return `<div class="history-item"><div><strong>${escape(e.title)}</strong><small>${escape(e.difficulty)} · ${escape(r.status)} · ${r.attempts.length} attempts · ${escape(new Date(r.lastSeen).toLocaleDateString())}</small></div><button data-open="${e.id}">${r.attempts.length ? 'Review / retry' : 'Attempt'}</button></div>`; }).join('') : '<p class="empty">No exercises seen yet. Start your first practice session.</p>'}`;
        $('history-view').querySelectorAll('[data-open]').forEach(button => button.onclick = async () => { current = bank().find(e => e.id === button.dataset.open); p().current = current.id; p().active = null; save(); phase = 'idle'; await setView('practice'); });
    }
    function renderExpressions() {
        const items = state.expressions.filter(e => e.language === state.language);
        $('expressions-view').innerHTML = `<h2>Saved expressions · ${languageName()}</h2><p class="muted">Reusable phrases from both speaking exercises. Use the language selector to switch collections.</p>${items.length ? items.map((e, index) => `<div class="expression" lang="${e.language}"><strong>${escape(e.expression)}</strong><p>${escape(e.definition)}</p><p><em>${escape(e.example)}</em></p><small>Source: ${escape(e.sourceTitle)} · ${escape(new Date(e.addedAt).toLocaleDateString())}</small><div><button data-remove="${index}">Remove expression</button></div></div>`).join('') : '<p class="empty">Save expressions during a review to build your local vocabulary collection.</p>'}`;
        $('expressions-view').querySelectorAll('[data-remove]').forEach(button => button.onclick = () => { const item = items[Number(button.dataset.remove)]; state.expressions.splice(state.expressions.indexOf(item), 1); save(); renderExpressions(); });
    }
    function renderDashboard() {
        const s = C.stats(state, banks, state.language, state.type);
        const scoreRows = s.attempts.filter(a => Object.keys(a.scores).length);
        const average = a => (Object.values(a.scores).reduce((sum, n) => sum + n, 0) / Object.keys(a.scores).length).toFixed(1);
        $('dashboard-view').innerHTML = `<h2>Progress · ${languageName()} · ${names[state.type]}</h2><div class="stats-grid">${[[`${s.completed}/${s.total}`, 'Completed'], [s.remaining, 'Remaining'], [duration(s.seconds), 'Total speaking'], [duration(s.daily), 'Today'], [duration(s.weekly), 'Last 7 days'], [s.streak, 'Current streak · days'], [s.repeats, 'Repeat attempts'], [s.saved, 'Saved expressions']].map(([value, label]) => `<div class="stat"><strong>${value}</strong><span>${label}</span></div>`).join('')}</div><div class="card" style="margin-top:24px"><h3>Across languages and exercises</h3><div class="table-scroll"><table><thead><tr><th>Language</th><th>Exercise</th><th>Completed</th><th>Speaking</th></tr></thead><tbody>${C.LANGUAGES.flatMap(l => C.TYPES.map(type => { const x = C.stats(state, banks, l, type); return `<tr><td>${l === 'en' ? 'English' : 'French'}</td><td>${names[type]}</td><td>${x.completed}/${x.total}</td><td>${duration(x.seconds)}</td></tr>`; })).join('')}</tbody></table></div><h3>By difficulty · current language and exercise</h3>${C.DIFFICULTIES.map(d => { const x = C.stats(state, banks, state.language, state.type, d); return `<p>${d}: ${x.completed}/${x.total} completed · ${duration(x.seconds)} speaking</p><progress value="${x.completed}" max="${x.total || 1}" aria-label="${d} completion"></progress>`; }).join('')}<h3>Your self-assessment over time</h3><p class="muted">These are your own ratings, not measured performance. Averages include only criteria you rated; different criteria may affect comparisons.</p>${scoreRows.length ? `<div class="table-scroll"><table><thead><tr><th>Date</th><th>Exercise</th><th>Attempt</th><th>Your average</th><th>Criteria rated</th></tr></thead><tbody>${scoreRows.slice(-30).map(a => `<tr><td>${escape(new Date(a.at).toLocaleDateString())}</td><td>${escape(bank().find(e => e.id === a.exercise)?.title)}</td><td>${escape(a.kind)}</td><td>${average(a)}/5</td><td>${Object.keys(a.scores).length}</td></tr>`).join('')}</tbody></table></div>` : '<p>No self-assessments yet. Add optional ratings after an attempt.</p>'}</div>`;
    }
    function configure() {
        $('language').value = state.language; $('exercise-type').value = state.type;
        for (const setting of ['preparation', 'speaking', 'reading', 'sound', 'recording']) { const element = $(setting); if (element.type === 'checkbox') element.checked = state.settings[setting]; else element.value = state.settings[setting]; }
        const filters = p().filters ||= { category: '', difficulty: '' };
        $('category').innerHTML = '<option value="">All categories</option>' + [...new Set(bank().map(e => e.category))].sort().map(c => `<option value="${escape(c)}">${escape(c)}</option>`).join('');
        $('category').value = filters.category; $('difficulty').value = filters.difficulty;
        current = bank().find(e => e.id === p().current) || null; updateProgress();
    }
    function restoreCurrent() {
        if (!current) { nextExercise(); return; }
        const active = p().active;
        if (active?.id === current.id && ['speaking', 'preparation'].includes(active.phase)) {
            phase = 'speaking'; attemptKind = active.kind; baseSeconds = active.seconds || 0; timer.reset(Math.max(1, Number(state.settings.speaking) - baseSeconds));
            speakingSurface(attemptKind === 'follow-up' ? t().follow : state.type === 'reformulation' ? t().speak : t().impromptu); notify('Your interrupted attempt is paused. Start when ready; the original and review remain hidden.'); bindTimer(); return;
        }
        if (p().records[current.id]?.attempts.length) renderReview();
        else if (state.type === 'reformulation') renderReading();
        else prepare('first');
    }
    async function switchPool() {
        if (working) { $('language').value = state.language; $('exercise-type').value = state.type; return; }
        const language = $('language').value, type = $('exercise-type').value;
        await leaveAttempt(); state.language = language; state.type = type; configure(); save();
        if (view === 'practice') restoreCurrent(); else setView(view);
    }
    function download(name, content) { const url = URL.createObjectURL(new Blob([content], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    async function init() {
        try {
            state = C.loadState(localStorage);
            const requestedLanguage = new URLSearchParams(location.search).get('language');
            if (C.LANGUAGES.includes(requestedLanguage)) { state.language = requestedLanguage; save(); }
            const results = await Promise.all(C.LANGUAGES.flatMap(language => C.TYPES.map(async type => {
                const key = `${language}-${type}`, response = await fetch(`../content/${key}.json`);
                if (!response.ok) throw new Error(`Unable to load ${key}. Reconnect once to install offline content, then reload.`);
                return [key, await response.json()];
            })));
            banks = Object.fromEntries(results);
            const errors = C.validateContent(banks); if (errors.length) throw new Error(`Exercise content failed validation: ${errors.slice(0, 3).join('; ')}`);
            configure(); $('workspace').hidden = false;
            $('next').onclick = nextExercise;
            $('language').onchange = switchPool; $('exercise-type').onchange = switchPool;
            for (const setting of ['preparation', 'speaking', 'reading', 'sound', 'recording']) $(setting).onchange = () => {
                state.settings[setting] = $(setting).type === 'checkbox' ? $(setting).checked : Number($(setting).value);
                if (setting === 'sound' && state.settings.sound) { try { audioContext ||= new (window.AudioContext || window.webkitAudioContext)(); audioContext.resume(); } catch {} }
                save();
            };
            for (const filter of ['category', 'difficulty']) $(filter).onchange = () => { p().filters[filter] = $(filter).value; save(); };
            document.querySelectorAll('[data-view]').forEach(button => button.onclick = () => setView(button.dataset.view));
            $('export').onclick = () => { snapshot(); download(`speaking-progress-${C.localDay(new Date())}.json`, JSON.stringify(state, null, 2)); };
            $('import').onchange = async event => {
                const file = event.target.files[0]; if (!file || working) return;
                try { const imported = JSON.parse(await file.text()); if (!C.validState(imported)) throw new Error('This is not a valid speaking progress backup.'); if (!confirm('Replace all speaking progress and saved expressions with this backup? Recordings are not imported.')) return; await leaveAttempt(); state = imported; save(); configure(); phase = 'idle'; view === 'practice' ? restoreCurrent() : setView(view); notify('Progress restored. Audio is available only if its recording is still stored in this browser.'); }
                catch (error) { notify(`Backup not restored: ${error.message}`); }
                finally { event.target.value = ''; }
            };
            $('reset').onclick = async () => {
                if (working || !confirm(`Reset ${languageName()} ${names[state.type]} progress, history, ratings, source expressions and recordings? Other languages and exercises will be preserved.`)) return;
                await leaveAttempt();
                const key = `${state.language}-${state.type}`, ids = Object.values(p().records).flatMap(r => r.attempts.filter(a => a.audio).map(a => a.id));
                try { for (const id of ids) await audio.remove(id); } catch { notify('Progress reset, but some audio could not be deleted. Browser storage settings can remove remaining recordings.'); }
                delete state.pools[key]; state.expressions = state.expressions.filter(e => !(e.language === state.language && e.type === state.type)); current = null; configure(); save(); view === 'practice' ? nextExercise() : setView(view);
            };
            if (location.hash === '#expressions') setView('expressions'); else restoreCurrent();
            window.addEventListener('pagehide', () => { snapshot(); audio.stream?.getTracks().forEach(track => track.stop()); });
            window.addEventListener('storage', event => {
                if (event.key !== C.STORAGE_KEY || !event.newValue) return;
                try { const incoming = JSON.parse(event.newValue); if (C.validState(incoming)) { state.expressions = incoming.expressions; if (view === 'expressions') renderExpressions(); } } catch { /* Preserve current state if another tab has invalid data. */ }
            });
        } catch (error) {
            $('fatal').hidden = false; $('fatal').textContent = `${error.message} Your original word practice is available using the link above. Reload after resolving the issue.`;
            const exportRaw = document.createElement('button'); exportRaw.textContent = 'Download saved data for recovery';
            exportRaw.onclick = () => { try { download('speaking-recovery.json', localStorage.getItem(C.STORAGE_KEY) || '{}'); } catch { notify('Browser storage cannot be accessed. Enable local storage, then reload.'); } };
            const resetCorrupt = document.createElement('button'); resetCorrupt.textContent = 'Reset speaking data';
            resetCorrupt.onclick = () => { if (confirm('Remove all saved speaking progress and expressions? Download your saved data first if you want to recover it.')) { try { localStorage.removeItem(C.STORAGE_KEY); location.reload(); } catch { notify('Browser storage is unavailable. Check your browser settings.'); } } };
            const actions = document.createElement('div'); actions.className = 'actions'; actions.append(exportRaw, resetCorrupt); $('fatal').append(actions);
        }
        if ('serviceWorker' in navigator && window.isSecureContext) {
            try {
                const registration = await navigator.serviceWorker.register('sw.js');
                const check = () => { if (registration.active) $('offline-state').textContent = 'Ready offline · content stored locally'; };
                navigator.serviceWorker.addEventListener('controllerchange', check);
                if (registration.active) check();
                registration.addEventListener('updatefound', () => registration.installing?.addEventListener('statechange', check));
                navigator.serviceWorker.ready.then(check);
            } catch { $('offline-state').textContent = 'Offline installation unavailable · reload online'; }
        } else $('offline-state').textContent = 'Serve over localhost or HTTPS for offline access';
    }
    init();
})();
