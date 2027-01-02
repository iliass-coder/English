(() => {
  'use strict';
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
  const language = document.getElementById('language'), type = document.getElementById('type');
  const exercise = document.getElementById('exercise'), notice = document.getElementById('notice');
  let bank = [], current, previous, request = 0;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function next() {
    const options = bank.filter(item => item.id !== previous);
    current = (options.length ? options : bank)[Math.floor(Math.random() * (options.length || bank.length))];
    previous = current.id;
    const prompt = type.value === 'impromptu' ? `<p>Answer aloud in French or English, then try again with a clearer explanation.</p><p class="question">${esc(current.question)}</p><details><summary>Need ideas?</summary><ul>${current.angles.map(x => `<li>${esc(x)}</li>`).join('')}</ul></details>` : `<p>Read the passage, then look away and explain its ideas aloud in your own words.</p><p class="passage">${esc(current.passage)}</p>`;
    exercise.innerHTML = `<span class="badge">${esc(current.difficulty)}</span><h2>${esc(current.title)}</h2>${prompt}<details><summary>Show a possible response</summary><p class="model">${esc(current.model)}</p></details><div class="actions"><button class="primary" id="next">Next exercise</button></div>`;
    document.getElementById('next').addEventListener('click', next);
  }
  async function load() {
    const token = ++request;
    notice.hidden = true; exercise.textContent = 'Loading exercises…';
    try {
      const response = await fetch(`../content/${language.value}-${type.value}.json`);
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (token !== request) return;
      if (!Array.isArray(data) || !data.length) throw new Error();
      bank = data; previous = null; next();
    } catch {
      if (token !== request) return;
      exercise.textContent = ''; notice.hidden = false; notice.textContent = 'Could not load exercises. Start the app through its local server and reload.';
    }
  }
  language.addEventListener('change', load); type.addEventListener('change', load); load();
})();
