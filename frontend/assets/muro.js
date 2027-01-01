// Muro: publicaciones, reacciones y comentarios. Demostración: todo lo tuyo vive en localStorage.
(() => {
  const $ = (id) => document.getElementById(id);
  const feed = $('feed');
  if (!feed) return;

  const PAGE = 8;
  const EMOJIS = { '🐄': 'Vaquita', '👍': 'Me gusta', '❤️': 'Me encanta', '😂': 'Me da risa', '😮': 'Me sorprende' };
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
      return true;
    } catch {
      return false;
    }
  }

  let sample = [];
  let mine = load('at_muro_posts', []);
  const reactions = load('at_muro_reactions', {});
  const comments = load('at_muro_comments', {});
  const opened = new Set();
  let shown = PAGE;

  const all = () => [...mine, ...sample];
  const find = (id) => all().find((p) => p.id === id);

  function when(entry) {
    const hours = entry.createdAt ? (Date.now() - entry.createdAt) / 36e5 : entry.hours;
    if (hours < 1) return 'hace un momento';
    if (hours < 24) return `hace ${Math.round(hours)} h`;
    const days = Math.round(hours / 24);
    return days === 1 ? 'ayer' : `hace ${days} días`;
  }

  const avatar = (src) => `<img class="feed-avatar line-art" src="${esc(src)}" alt="" width="48" height="48" loading="lazy">`;
  const commentsOf = (post) => [...(post.comments || []), ...(comments[post.id] || [])];

  function reactionButtons(post) {
    return Object.entries(EMOJIS).map(([emoji, name]) => {
      const active = reactions[post.id] === emoji;
      const count = (post.reactions?.[emoji] || 0) + (active ? 1 : 0);
      return `<button type="button" class="action-chip" data-react="${emoji}" aria-pressed="${active}" aria-label="${name}: ${count}"><span aria-hidden="true">${emoji}</span><span class="tabular">${count}</span></button>`;
    }).join('');
  }

  function commentBlock(post) {
    const list = commentsOf(post).map((c) => `<li class="comment">${avatar(c.avatar)}<div class="comment-body"><strong>${esc(c.author)}</strong><span class="comment-time">${esc(when(c))}</span><p>${esc(c.text)}</p></div></li>`).join('');
    return `<div class="panel-muted feed-comments-slot">
      <ul class="comment-list">${list || '<li class="comment-empty">Sé la primera persona en comentar.</li>'}</ul>
      <form class="comment-form" novalidate>
        <label class="sr-only" for="c-${esc(post.id)}">Escribe un comentario</label>
        <input type="text" class="filter-control" id="c-${esc(post.id)}" maxlength="500" placeholder="Escribe un comentario…" autocomplete="off">
        <button type="submit" class="btn btn-solid">Comentar</button>
      </form>
    </div>`;
  }

  function postHtml(post, index) {
    const count = commentsOf(post).length;
    const image = post.image
      ? `<span class="art-well"><img class="feed-image${post.image.startsWith('data:') ? ' is-photo' : ' line-art'}" src="${esc(post.image)}" alt="${esc(post.alt || 'Foto de la publicación')}" width="400" height="300" ${index < 2 ? '' : 'loading="lazy"'} decoding="async"></span>`
      : '';
    const open = opened.has(post.id);
    return `<article class="panel feed-card" id="post-${esc(post.id)}" data-id="${esc(post.id)}">
      <div class="feed-card-head">
        <div class="author-row">${avatar(post.avatar)}<div class="author-text"><strong>${esc(post.author)}</strong><span>${esc(post.municipio)} · ${esc(when(post))}</span></div></div>
        ${post.species ? `<span class="mono-badge">${esc(post.species.toUpperCase())}</span>` : ''}
      </div>
      ${post.text ? `<p class="feed-text">${esc(post.text)}</p>` : ''}
      ${image}
      <div class="reaction-bar" role="group" aria-label="Reacciones">${reactionButtons(post)}</div>
      <div class="feed-actions">
        <button type="button" class="action-chip" data-comments aria-expanded="${open}">Comentarios <span class="tabular">${count}</span></button>
        <button type="button" class="action-chip" data-share>Compartir</button>
        ${post.own ? '<button type="button" class="action-chip" data-delete>Borrar</button>' : ''}
        <span class="radius-status" data-note aria-live="polite"></span>
      </div>
      ${open ? commentBlock(post) : ''}
    </article>`;
  }

  function render() {
    const posts = all();
    feed.innerHTML = posts.slice(0, shown).map(postHtml).join('');
    $('feedMore').hidden = shown >= posts.length;
  }

  // Solo se repinta la publicación que cambió, para no mover la pantalla.
  function repaint(id) {
    const el = $(`post-${id}`);
    const posts = all();
    const index = posts.findIndex((p) => p.id === id);
    if (el && index >= 0) el.outerHTML = postHtml(posts[index], index);
  }

  feed.addEventListener('click', async (e) => {
    const card = e.target.closest('[data-id]');
    if (!card) return;
    const { id } = card.dataset;
    const react = e.target.closest('[data-react]');
    if (react) {
      const emoji = react.dataset.react;
      if (reactions[id] === emoji) delete reactions[id];
      else reactions[id] = emoji;
      save('at_muro_reactions', reactions);
      repaint(id);
      $(`post-${id}`).querySelector(`[data-react="${emoji}"]`).focus();
    } else if (e.target.closest('[data-comments]')) {
      if (opened.has(id)) opened.delete(id);
      else opened.add(id);
      repaint(id);
      $(`post-${id}`).querySelector('[data-comments]').focus();
    } else if (e.target.closest('[data-share]')) {
      const url = `${location.origin}/desliza.html#post-${id}`;
      const note = card.querySelector('[data-note]');
      try {
        await navigator.clipboard.writeText(url);
        note.textContent = 'Enlace copiado.';
        note.className = 'radius-status is-ok';
      } catch {
        note.textContent = url;
      }
    } else if (e.target.closest('[data-delete]') && window.confirm('¿Borrar tu publicación?')) {
      mine = mine.filter((p) => p.id !== id);
      save('at_muro_posts', mine);
      render();
    }
  });

  feed.addEventListener('submit', (e) => {
    e.preventDefault();
    const { id } = e.target.closest('[data-id]').dataset;
    const input = e.target.querySelector('input');
    const text = input.value.trim();
    if (!text) {
      input.focus();
      return;
    }
    (comments[id] ||= []).push({ author: 'Tú', avatar: '/assets/img/avatars/tu.svg', createdAt: Date.now(), text });
    save('at_muro_comments', comments);
    repaint(id);
    $(`c-${id}`).focus();
  });

  $('feedMore').addEventListener('click', () => {
    shown += PAGE;
    render();
  });

  /* ---------- Compositor ---------- */
  const file = $('composerFile');
  let previewUrl = '';

  function status(text, cls = '') {
    $('composerStatus').textContent = text;
    $('composerStatus').className = `radius-status ${cls}`;
  }
  function clearPhoto() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = '';
    file.value = '';
    $('composerImage').removeAttribute('src');
    $('composerPreview').hidden = true;
  }
  // Versión ligera para guardar; de paso se quitan metadatos como el GPS.
  function shrink(img) {
    const scale = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  }

  $('composerPhoto').addEventListener('click', () => file.click());
  $('composerRemove').addEventListener('click', clearPhoto);
  file.addEventListener('change', () => {
    const chosen = file.files?.[0];
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = '';
    if (!chosen) return clearPhoto();
    previewUrl = URL.createObjectURL(chosen);
    const img = $('composerImage');
    img.onerror = () => {
      clearPhoto();
      status('No pudimos abrir esa foto. Prueba con otra, por favor.', 'is-alert');
    };
    img.onload = () => status('Foto lista.', 'is-ok');
    img.src = previewUrl;
    $('composerPreview').hidden = false;
  });

  $('composer').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('composerText').value.trim();
    const img = $('composerImage');
    const hasPhoto = Boolean(previewUrl && img.complete && img.naturalWidth);
    if (!text && !hasPhoto) {
      status('Escribe algo o agrega una foto.', 'is-alert');
      $('composerText').focus();
      return;
    }
    mine.unshift({
      id: `u${Date.now()}`,
      own: true,
      author: 'Tú',
      avatar: '/assets/img/avatars/tu.svg',
      municipio: (localStorage.getItem('at_profile_global_zone') || 'Puebla'),
      createdAt: Date.now(),
      species: $('composerSpecies').value,
      image: hasPhoto ? shrink(img) : '',
      alt: 'Tu foto',
      text,
      reactions: {},
      comments: []
    });
    const stored = save('at_muro_posts', mine);
    $('composer').reset();
    clearPhoto();
    shown += 1;
    render();
    status(stored ? '¡Publicado! (Demostración: solo tú lo ves.)' : 'Publicado, pero no cupo en la memoria: se borrará al salir.', stored ? 'is-ok' : 'is-alert');
  });

  fetch('/assets/data/muro.json')
    .then((res) => {
      if (!res.ok) throw new Error('muro');
      return res.json();
    })
    .then((data) => {
      sample = data;
      const target = location.hash.startsWith('#post-') ? location.hash.slice(6) : '';
      const index = all().findIndex((p) => p.id === target);
      if (index >= 0) {
        shown = Math.max(PAGE, index + 1);
        opened.add(target);
      }
      render();
      if (index >= 0) $(`post-${target}`).scrollIntoView({ block: 'start' });
    })
    .catch(() => {
      feed.innerHTML = '<div class="panel empty-state"><strong>No pudimos cargar el muro</strong><p>Revisa tu conexión y vuelve a cargar la página.</p></div>';
    });
})();
