// Foros: directorio, página por especie e hilo. Demostración: lo tuyo vive en localStorage.
(() => {
  const view = document.body.dataset.forum;
  if (!view) return;

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function load(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key));
      return value && typeof value === 'object' ? value : fallback;
    } catch {
      return fallback;
    }
  }
  function save(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // Sin almacenamiento disponible
    }
  }

  const myThreads = load('at_forum_threads', []);
  const myReplies = load('at_forum_replies', {});
  const params = new URLSearchParams(location.search);
  const ME = { author: 'Tú', avatar: '/assets/img/avatars/tu.svg' };

  const hoursOf = (entry) => (entry.createdAt ? (Date.now() - entry.createdAt) / 36e5 : entry.hours);
  function when(hours) {
    if (hours < 1) return 'hace un momento';
    if (hours < 24) return `hace ${Math.round(hours)} h`;
    const days = Math.round(hours / 24);
    return days === 1 ? 'ayer' : `hace ${days} días`;
  }
  const repliesOf = (thread) => [...thread.replies, ...(myReplies[thread.id] || [])];
  const lastHours = (thread) => Math.min(hoursOf(thread), ...repliesOf(thread).map(hoursOf));
  const threadsOf = (species) => [...myThreads.filter((t) => t.species === species.slug).map((t) => ({ ...t, replies: [] })), ...species.threads]
    .sort((a, b) => lastHours(a) - lastHours(b));
  const countLabel = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const avatar = (src) => `<img class="feed-avatar line-art" src="${esc(src)}" alt="" width="48" height="48" loading="lazy">`;

  function threadRow(thread, species, showSpecies) {
    return `<a class="panel thread-row" href="/hilo.html?id=${encodeURIComponent(thread.id)}">
      ${avatar(thread.avatar)}
      <span class="thread-row-main">
        <strong class="thread-title">${esc(thread.title)}</strong>
        <span class="thread-meta">${showSpecies ? `${esc(species.name)} · ` : ''}${esc(thread.author)} · actividad ${esc(when(lastHours(thread)))}</span>
      </span>
      <span class="mono-badge tabular">${countLabel(repliesOf(thread).length, 'RESPUESTA', 'RESPUESTAS')}</span>
    </a>`;
  }

  function renderDirectory(data) {
    $('speciesGrid').innerHTML = data.map((species) => {
      const threads = threadsOf(species);
      return `<a class="panel species-dir-card" href="/foro.html?especie=${encodeURIComponent(species.name)}">
        <img class="species-symbol line-art" src="${esc(species.symbol)}" alt="" width="400" height="300">
        <span class="species-dir-top"><strong class="forum-species">${esc(species.name)}</strong><span class="mono-badge tabular">${countLabel(threads.length, 'TEMA', 'TEMAS')}</span></span>
        <span class="thread-meta">Última actividad ${esc(when(lastHours(threads[0])))}: ${esc(threads[0].title)}</span>
      </a>`;
    }).join('');
    $('latestThreads').innerHTML = data
      .flatMap((species) => threadsOf(species).map((thread) => ({ thread, species })))
      .sort((a, b) => lastHours(a.thread) - lastHours(b.thread))
      .slice(0, 6)
      .map(({ thread, species }) => threadRow(thread, species, true))
      .join('');
  }

  function notFound(box) {
    box.innerHTML = '<div class="panel empty-state"><strong>No encontramos esa página</strong><p>Puede que el tema solo exista en otro equipo.</p><a class="btn btn-solid" href="/foros.html">Ver todos los foros</a></div>';
  }

  function renderSpecies(data) {
    const wanted = (params.get('especie') || '').toLowerCase();
    const species = data.find((s) => s.name.toLowerCase() === wanted || s.slug === wanted);
    const box = $('speciesPage');
    if (!species) return notFound(box);
    document.title = `AnimalTrat+ — Foro de ${species.name}`;
    box.innerHTML = `
      <header class="species-hero">
        <img class="species-symbol line-art" src="${esc(species.symbol)}" alt="" width="400" height="300">
        <div class="page-intro"><h1>Foro de ${esc(species.name)}</h1><p>${esc(species.intro)}</p></div>
      </header>

      <details class="panel guide" open>
        <summary><span class="mono-badge">FIJADO</span> <strong>Guía básica de ${esc(species.name)}</strong></summary>
        <div class="guide-grid">
          ${species.guide.map((part) => `<section class="panel-muted"><h3>${esc(part.title)}</h3><ul>${part.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></section>`).join('')}
        </div>
        <p class="guide-note">Esta guía es orientación general y no sustituye a un médico veterinario. Ante animales enfermos, consulte a su veterinario.</p>
      </details>

      <div class="section-head">
        <h2 class="section-title">Temas</h2>
        <button type="button" class="btn btn-solid" id="newThreadBtn" aria-expanded="false" aria-controls="newThreadForm">Nuevo tema</button>
      </div>
      <form class="panel flow-form thread-form" id="newThreadForm" novalidate hidden>
        <label class="filter-label" for="threadTitle">Título</label>
        <input type="text" id="threadTitle" class="filter-control" maxlength="100" placeholder="Ej. ¿Qué forraje usan en seca?">
        <label class="filter-label" for="threadBody">Cuéntanos más</label>
        <textarea id="threadBody" class="filter-control" rows="4" maxlength="2000"></textarea>
        <div class="radius-status is-alert" id="threadError" aria-live="polite"></div>
        <button type="submit" class="btn btn-solid">Publicar tema</button>
      </form>
      <div class="thread-list" id="threadList">${threadsOf(species).map((t) => threadRow(t, species)).join('')}</div>

      <aside class="panel-muted supply-strip">
        <span>Insumos relacionados en Tienda</span>
        <a class="btn" href="/index.html?q=${encodeURIComponent(species.name)}">Ver insumos para ${esc(species.name)}</a>
      </aside>`;

    const form = $('newThreadForm');
    $('newThreadBtn').addEventListener('click', () => {
      form.hidden = !form.hidden;
      $('newThreadBtn').setAttribute('aria-expanded', String(!form.hidden));
      if (!form.hidden) $('threadTitle').focus();
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = $('threadTitle').value.trim();
      const body = $('threadBody').value.trim();
      if (!title || !body) {
        $('threadError').textContent = 'Escribe el título y tu mensaje, por favor.';
        return;
      }
      myThreads.unshift({ id: `u-${Date.now()}`, species: species.slug, title, body, createdAt: Date.now(), ...ME });
      save('at_forum_threads', myThreads);
      form.reset();
      form.hidden = true;
      $('newThreadBtn').setAttribute('aria-expanded', 'false');
      $('threadError').textContent = '';
      $('threadList').innerHTML = threadsOf(species).map((t) => threadRow(t, species)).join('');
      $('threadList').querySelector('a').focus();
    });
  }

  const message = (m, first) => `<article class="panel feed-card${first ? ' is-first' : ''}">
    <div class="author-row">${avatar(m.avatar)}<div class="author-text"><strong>${esc(m.author)}</strong><span>${esc(when(hoursOf(m)))}</span></div></div>
    <p class="feed-text">${esc(m.body ?? m.text)}</p>
  </article>`;

  function renderThread(data) {
    const id = params.get('id');
    const box = $('threadPage');
    let thread = null;
    const species = data.find((s) => (thread = threadsOf(s).find((t) => t.id === id)));
    if (!species) return notFound(box);
    document.title = `AnimalTrat+ — ${thread.title}`;
    const replies = () => repliesOf(thread);
    const list = () => replies().map((r) => message(r)).join('') || '<p class="thread-meta">Aún no hay respuestas. ¡Anímate!</p>';
    box.innerHTML = `
      <a class="pdp-back-link" href="/foro.html?especie=${encodeURIComponent(species.name)}">← Foro de ${esc(species.name)}</a>
      <h1 class="thread-heading">${esc(thread.title)}</h1>
      ${message(thread, true)}
      <h2 class="section-title tabular" id="replyCount">${countLabel(replies().length, 'respuesta', 'respuestas')}</h2>
      <div class="thread-list" id="replyList">${list()}</div>
      <form class="panel flow-form thread-form" id="replyForm" novalidate>
        <label class="filter-label" for="replyText">Tu respuesta</label>
        <textarea id="replyText" class="filter-control" rows="4" maxlength="2000"></textarea>
        <div class="radius-status" id="replyStatus" aria-live="polite"></div>
        <button type="submit" class="btn btn-solid">Responder</button>
      </form>
      <p class="guide-note">Los consejos son entre productores y no sustituyen a un médico veterinario.</p>`;

    $('replyForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = $('replyText').value.trim();
      const status = $('replyStatus');
      if (!text) {
        status.textContent = 'Escribe tu respuesta, por favor.';
        status.className = 'radius-status is-alert';
        return;
      }
      (myReplies[thread.id] ||= []).push({ ...ME, createdAt: Date.now(), text });
      save('at_forum_replies', myReplies);
      e.target.reset();
      $('replyList').innerHTML = list();
      $('replyCount').textContent = countLabel(replies().length, 'respuesta', 'respuestas');
      status.textContent = 'Respuesta publicada (demostración: solo tú la ves).';
      status.className = 'radius-status is-ok';
    });
  }

  fetch('/assets/data/foros.json')
    .then((res) => {
      if (!res.ok) throw new Error('foros');
      return res.json();
    })
    .then((data) => ({ directorio: renderDirectory, especie: renderSpecies, hilo: renderThread })[view](data))
    .catch(() => {
      const box = $('speciesGrid') || $('speciesPage') || $('threadPage');
      box.innerHTML = '<div class="panel empty-state"><strong>No pudimos cargar los foros</strong><p>Revisa tu conexión y vuelve a cargar la página.</p></div>';
    });
})();
