(() => {
  'use strict';
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  const activity = document.getElementById('activity');
  const error = document.getElementById('error');
  let clips = [], clip, tab = 'listen', lastId;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const videos = [
    ['Je m’appelle / je suis', 'Beginner', 'q6RIVdlcRmw'],
    ['J’aime / j’aime pas', 'Beginner', 'rxPO-RpwhNM'],
    ['Un café ensemble', 'Intermediate', 'IrGsxJyB4eU'],
    ['Un marché de Noël', 'Intermediate', '413hB6vb7LQ'],
    ['Une promenade à Québec', 'Intermediate', 'tHlg9HxLVbc'],
    ['Une promenade à Bruxelles', 'Intermediate', 'UOskkVh-JKY'],
    ['Une promenade à Kyiv', 'Intermediate', 'nQkzBu38jU4']
  ];
  function next() {
    const options = clips.filter(item => item.id !== lastId);
    clip = (options.length ? options : clips)[Math.floor(Math.random() * (options.length || clips.length))];
    lastId = clip.id;
    render();
  }
  function audio() {
    return `<audio controls preload="metadata" src="${esc(clip.audio)}">Your browser does not support audio.</audio><p class="muted">${esc(clip.difficulty)} · ${Math.round(clip.duration)} seconds · Québec French</p>`;
  }
  function attribution() {
    return `<details><summary>Recording credit and license</summary><p>${esc(clip.source.attribution)} ${esc(clip.source.changes)}</p><a href="${esc(clip.source.licenseUrl)}" target="_blank" rel="noopener noreferrer">License</a> · <a href="${esc(clip.source.url)}" target="_blank" rel="noopener noreferrer">Original recording</a></details>`;
  }
  function render() {
    if (tab === 'videos') {
      activity.innerHTML = `<div class="card"><h2>Watch and understand</h2><p>Pick something you can mostly follow. Watch for the meaning; use captions or replay when helpful.</p><p>Wandering French · Québec French · opens on YouTube</p><ul>${videos.map(([title, level, id]) => `<li><a href="https://www.youtube.com/watch?v=${id}" target="_blank" rel="noopener noreferrer">${esc(title)}</a> <span class="muted">· ${esc(level)}</span></li>`).join('')}</ul><p>More comprehensible-input videos in the creator’s <a href="https://www.youtube.com/@wanderingfrench" target="_blank" rel="noopener noreferrer">channel and playlists</a>, including Québec Comprehensible Input, Hélène se promène, Frenchpresso and Québec French for Beginners. Some playlist videos cover language explicitly; choose a story or everyday topic for input practice.</p></div>`;
      return;
    }
    if (!clip) return;
    let body;
    if (tab === 'listen') {
      body = `<h2>Listen & understand</h2><p>Listen for the main idea, then answer aloud or in your head. Replay as often as you like.</p>${audio()}<ol lang="fr">${clip.questions.map(q => `<li>${esc(q.question)}</li>`).join('')}</ol><details><summary>Show answers and transcript</summary><ol lang="fr">${clip.questions.map(q => `<li>${esc(q.answer)}</li>`).join('')}</ol><h3>Transcript</h3><p lang="fr">${esc(clip.transcript)}</p></details>`;
    } else if (tab === 'dictation') {
      body = `<h2>Dictation</h2><p>Listen to a short part, pause, and write what you hear. Replay, then compare with the transcript. You don’t need to transcribe the entire clip.</p>${audio()}<label for="dictation">What did you hear?</label><textarea id="dictation" rows="6" style="width:100%;font:inherit" lang="fr"></textarea><details><summary>Show transcript</summary><p lang="fr">${esc(clip.transcript)}</p><p class="muted">Transcripts can contain explicitly marked uncertain words.</p></details>`;
    } else {
      body = `<h2>Listen & retell</h2><p>Listen for the meaning, then retell it aloud in your own words. Listen again and try a second time.</p>${audio()}<details><summary>Show a model and transcript</summary><h3>One possible retelling</h3><p lang="fr">${esc(clip.reformulation)}</p><h3>Transcript</h3><p lang="fr">${esc(clip.transcript)}</p></details>`;
    }
    activity.innerHTML = `<article class="card">${body}<div class="actions"><button class="primary" id="next">Next recording</button></div>${attribution()}</article>`;
    document.getElementById('next').addEventListener('click', next);
  }
  const tabs = [...document.querySelectorAll('[data-tab]')];
  function selectFromHash() {
    const requested = location.hash.slice(1);
    tab = tabs.some(button => button.dataset.tab === requested) ? requested : 'listen';
    tabs.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.tab === tab)));
    render();
  }
  tabs.forEach(button => button.addEventListener('click', () => {
    if (location.hash.slice(1) === button.dataset.tab) selectFromHash();
    else location.hash = button.dataset.tab;
  }));
  window.addEventListener('hashchange', selectFromHash);
  selectFromHash();
  fetch('clips.json').then(response => { if (!response.ok) throw new Error(); return response.json(); }).then(data => {
    clips = data.clips;
    if (!clips.length) throw new Error();
    next();
  }).catch(() => { error.hidden = false; error.textContent = 'Could not load the recordings. Start the app through its local server and reload.'; });
})();
