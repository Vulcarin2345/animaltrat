/* Tienda (index.html) y ficha de producto (producto.html) */
(() => {
  const { esc, money, norm, leadText, img, productUrl, loadCatalog, cart, toast } = window.AT;
  const mode = document.body.dataset.pageMode;

  const art = (path, alt, cls = '', eager = false) =>
    `<img class="line-art ${cls}" src="${esc(img(path))}" alt="${esc(alt)}" width="400" height="300"${eager ? '' : ' loading="lazy"'} decoding="async">`;

  const badge = (p) => (p.badge ? `<span class="mono-badge mono-badge--oak">${esc(p.badge)}</span>` : '');

  function card(p) {
    return `
      <article class="product-card" data-code="${esc(p.code)}">
        <div class="product-card-top">
          <span class="mono-badge">${esc(p.category)}</span>${badge(p)}
        </div>
        <a class="product-frame" href="${esc(productUrl(p))}" tabindex="-1" aria-hidden="true">${art(p.images[0], '', 'product-frame-object')}</a>
        <div class="product-body">
          <div class="product-info">
            <h3><a class="card-title" href="${esc(productUrl(p))}">${esc(p.name)}</a></h3>
            <p class="card-short">${esc(p.short)}</p>
            <span class="product-code">Cód. ${esc(p.code)}</span>
            <span class="lead-time">${esc(leadText(p.lead_days))}</span>
          </div>
          <div class="product-price-row">
            <span class="product-price">${money(p.price_mxn)}</span>
            <span class="product-tax">IVA incl.</span>
          </div>
        </div>
        <div class="product-actions">
          <button type="button" class="btn btn-solid" data-add="${esc(p.code)}" aria-label="Agregar ${esc(p.name)} al carrito">Agregar al 🛒</button>
          <a class="btn" href="${esc(productUrl(p))}" aria-label="Ver ${esc(p.name)}">Ver</a>
        </div>
      </article>`;
  }

  function wireAdd(byCode) {
    document.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-add]');
      if (!btn) return;
      const p = byCode.get(btn.dataset.add);
      if (!p) return;
      cart.add(p.code, 1);
      toast(`Agregado: ${p.name}`);
    });
  }

  function loadError(box, retry) {
    box.innerHTML = '<div class="empty-state"><h2>No pudimos cargar el catálogo</h2><p>Revisa tu conexión e inténtalo otra vez.</p><button type="button" class="btn btn-solid">Reintentar</button></div>';
    box.querySelector('button').addEventListener('click', retry);
  }

  /* ---------- Tienda ---------- */
  function initStore(products) {
    const PAGE = 12;
    const byCode = new Map(products.map((p) => [p.code, p]));
    const bySlug = new Map(products.map((p) => [p.slug, p]));
    const grid = document.getElementById('productGrid');
    const input = document.getElementById('storeSearchInput');
    const searchBox = document.getElementById('headerSearch');
    const sortSelect = document.getElementById('sortSelect');
    const countEl = document.getElementById('resultCount');
    const moreBtn = document.getElementById('moreBtn');
    const clearBtn = document.getElementById('clearFilters');
    const featured = document.getElementById('destacados');
    const title = document.getElementById('catalogTitle');
    const catalog = document.getElementById('catalogo');
    const catChips = [...document.querySelectorAll('.category-chip')];
    const speciesPills = [...document.querySelectorAll('.species-pill')];

    const params = new URLSearchParams(window.location.search);
    const findName = (items, value) => items.find((n) => norm(n) === norm(value)) || '';
    const state = {
      q: (params.get('q') || '').slice(0, 80),
      cat: findName(products.map((p) => p.category), params.get('cat')),
      species: findName(speciesPills.map((b) => b.dataset.species), params.get('especie')),
      sort: 'rel',
      limit: PAGE
    };
    input.value = state.q;

    const index = new Map(products.map((p) => [p.code, {
      name: norm(p.name),
      /* espacio inicial: cada palabra buscada debe empezar una palabra ("nido" no trae "sonido") */
      all: ` ${norm(`${p.name} ${p.category} ${p.code} ${p.code.slice(3)} ${p.short} ${p.species.join(' ')}`)}`
    }]));
    const rank = { 'Más pedido': 2, Nuevo: 1 };

    catChips.forEach((chip) => {
      const n = products.filter((p) => !chip.dataset.category || p.category === chip.dataset.category).length;
      chip.querySelector('.chip-count').textContent = `${n} productos`;
    });
    speciesPills.forEach((pill) => {
      const n = products.filter((p) => p.species.includes(pill.dataset.species)).length;
      pill.querySelector('.chip-count').textContent = `${n} productos`;
    });

    function matches() {
      const words = norm(state.q).split(/\s+/).filter(Boolean);
      const score = (p) => words.filter((w) => index.get(p.code).name.includes(w)).length;
      const list = products.filter((p) =>
        (!state.cat || p.category === state.cat) &&
        (!state.species || p.species.includes(state.species)) &&
        words.every((w) => index.get(p.code).all.includes(` ${w}`)));
      if (state.sort === 'asc') list.sort((a, b) => a.price_mxn - b.price_mxn);
      else if (state.sort === 'desc') list.sort((a, b) => b.price_mxn - a.price_mxn);
      else list.sort((a, b) => score(b) - score(a) || (rank[b.badge] || 0) - (rank[a.badge] || 0));
      return list;
    }

    function render() {
      const list = matches();
      const filtering = Boolean(state.q.trim() || state.cat || state.species);
      grid.removeAttribute('aria-busy');
      featured.hidden = filtering;
      clearBtn.hidden = !filtering;
      searchBox.classList.toggle('has-value', Boolean(input.value));
      title.textContent = filtering
        ? [state.cat || 'Productos', state.species ? `para ${state.species}` : ''].filter(Boolean).join(' ')
        : 'Todos los productos';
      countEl.textContent = `${list.length} ${list.length === 1 ? 'producto' : 'productos'}${state.q.trim() ? ` para “${state.q.trim()}”` : ''}`;
      grid.innerHTML = list.length
        ? list.slice(0, state.limit).map(card).join('')
        : '<div class="empty-state"><h3>No encontramos productos</h3><p>Prueba con otra palabra (por ejemplo “bebedero”) o quita los filtros.</p><button type="button" class="btn btn-solid" data-clear>Ver todo el catálogo</button></div>';
      moreBtn.hidden = list.length <= state.limit;
      moreBtn.textContent = `Ver más productos (${list.length - state.limit} más)`;

      catChips.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.category === state.cat)));
      speciesPills.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.species === state.species)));

      const url = new URL(window.location.href);
      [['q', state.q.trim()], ['cat', state.cat], ['especie', state.species]].forEach(([k, v]) => {
        if (v) url.searchParams.set(k, v);
        else url.searchParams.delete(k);
      });
      history.replaceState(null, '', url);
    }

    const update = (changes) => {
      Object.assign(state, changes, { limit: PAGE });
      render();
    };
    const showResults = () => {
      const top = catalog.getBoundingClientRect().top;
      if (top > window.innerHeight * 0.6 || top < 0) {
        const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        catalog.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
      }
    };
    const reset = () => {
      input.value = '';
      update({ q: '', cat: '', species: '' });
    };

    input.addEventListener('input', () => update({ q: input.value.slice(0, 80) }));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        input.blur();
        showResults();
      } else if (e.key === 'Escape') {
        input.blur();
      }
    });
    document.querySelectorAll('.suggest-chip').forEach((chip) => {
      chip.addEventListener('mousedown', (e) => e.preventDefault());
      chip.addEventListener('click', () => {
        input.value = chip.dataset.query;
        update({ q: input.value, cat: '', species: '' });
        chip.blur();
        input.blur();
        showResults();
      });
    });
    catChips.forEach((chip) => chip.addEventListener('click', () => {
      const value = chip.dataset.category === state.cat ? '' : chip.dataset.category;
      update({ cat: value });
      showResults();
    }));
    speciesPills.forEach((pill) => pill.addEventListener('click', () => {
      const value = pill.dataset.species === state.species ? '' : pill.dataset.species;
      update({ species: value });
      showResults();
    }));
    sortSelect.addEventListener('change', () => update({ sort: sortSelect.value }));
    clearBtn.addEventListener('click', reset);
    grid.addEventListener('click', (e) => {
      if (e.target.closest('[data-clear]')) reset();
    });
    moreBtn.addEventListener('click', () => {
      const shown = state.limit;
      state.limit += PAGE;
      render();
      grid.children[shown]?.querySelector('.card-title')?.focus();
    });

    /* Destacados */
    const picks = ['energizador-solar-cerco-10km', 'nido-ponedor-3-huecos', 'cubeta-ordena-inox-12l'].map((s) => bySlug.get(s)).filter(Boolean);
    document.getElementById('featuredStrip').innerHTML = picks.map((p) => `
      <article class="feature-card">
        <a class="feature-art" href="${esc(productUrl(p))}" tabindex="-1" aria-hidden="true">${art(p.images[0], '', '', true)}</a>
        <div class="feature-body">
          <span class="mono-badge mono-badge--oak">${esc(p.badge || 'Destacado')}</span>
          <h3><a class="card-title" href="${esc(productUrl(p))}">${esc(p.name)}</a></h3>
          <p class="card-short">${esc(p.short)}</p>
          <p class="feature-price"><span class="product-price">${money(p.price_mxn)}</span> <span class="product-tax">IVA incl.</span></p>
          <span class="lead-time">${esc(leadText(p.lead_days))}</span>
          <a class="btn btn-solid" href="${esc(productUrl(p))}">Ver producto</a>
        </div>
      </article>`).join('');

    /* Lotes por corral */
    const LOTS = [
      { name: 'Arranque de gallinero', species: 'Gallinas', text: 'Comida, agua, nido y cerca para empezar con tus gallinas.', slugs: ['comedero-tolva-10kg', 'bebedero-campana-automatico', 'nido-ponedor-3-huecos', 'malla-gallinera-1-5x30'] },
      { name: 'Corral de borregos', species: 'Borregos', text: 'Pesebre, agua constante, cerca y cuidado de pezuñas.', slugs: ['comedero-canaleta-borregos-150', 'bebedero-borregos-40l', 'malla-borreguera-1x100', 'tijera-pezunas'] },
      { name: 'Crianza de becerros', species: 'Becerros', text: 'Lo básico para alimentar, revisar y guiar a tus becerros.', slugs: ['comedero-colgante-becerros-8l', 'mamila-becerro-3l', 'termometro-digital-veterinario', 'cabezal-bovino-ajustable'] },
      { name: 'Ordeña en casa', species: 'Vacas Lecheras', text: 'Ordeña limpia: cubeta, colado y cuidado de pezones.', slugs: ['cubeta-ordena-inox-12l', 'colador-leche-inox', 'aplicador-sellador-pezones'] }
    ].map((l) => ({ ...l, items: l.slugs.map((s) => bySlug.get(s)).filter(Boolean) }));
    const lotsGrid = document.getElementById('lotsGrid');
    lotsGrid.innerHTML = LOTS.map((l, i) => `
      <article class="lot-card">
        <div class="lot-media">${art(l.items[0].images[0], `Lote para ${l.species}`)}</div>
        <div class="lot-content">
          <span class="mono-badge">${esc(l.species)}</span>
          <h3 class="card-title">${esc(l.name)}</h3>
          <p class="card-short">${esc(l.text)}</p>
          <ul class="lot-list">${l.items.map((p) => `<li><a href="${esc(productUrl(p))}">${esc(p.name)}</a><span class="tabular">${money(p.price_mxn)}</span></li>`).join('')}</ul>
          <div class="lot-footer">
            <span class="product-price">${money(l.items.reduce((s, p) => s + p.price_mxn, 0))} <span class="product-tax">IVA incl.</span></span>
            <button type="button" class="btn btn-solid" data-lot="${i}">Agregar lote al 🛒</button>
          </div>
        </div>
      </article>`).join('');
    lotsGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lot]');
      if (!btn) return;
      const lot = LOTS[Number(btn.dataset.lot)];
      lot.items.forEach((p) => cart.add(p.code, 1));
      toast(`Lote agregado: ${lot.name}`);
    });

    /* Temas de los foros */
    document.querySelectorAll('[data-supply]').forEach((slot) => {
      const p = bySlug.get(slot.dataset.supply);
      if (!p) return;
      slot.innerHTML = `<a class="supply-link" href="${esc(productUrl(p))}"><span><span class="suggestions-label">Producto relacionado</span><strong>${esc(p.name)}</strong></span><span class="tabular">${money(p.price_mxn)}</span></a>`;
    });

    wireAdd(byCode);
    render();
    if (state.q || state.cat || state.species) showResults();
  }

  /* ---------- Ficha de producto ---------- */
  function initProduct(products) {
    const root = document.getElementById('pdpRoot');
    const code = String(new URLSearchParams(window.location.search).get('code') || '').trim().toUpperCase();
    const byCode = new Map(products.map((p) => [p.code, p]));
    const p = byCode.get(code);
    root.removeAttribute('aria-busy');

    if (!p) {
      document.title = 'AnimalTrat+ — Producto no encontrado';
      root.innerHTML = `
        <div class="empty-state">
          <h1>No encontramos ese producto</h1>
          <p>Puede que el código esté mal escrito o que ya no esté en el catálogo.</p>
          <a class="btn btn-solid" href="/index.html">Ir a la Tienda</a>
        </div>`;
      return;
    }

    document.title = `${p.name} — AnimalTrat+`;
    const viewNames = ['Vista general', 'Detalle', 'Escala de referencia'];
    const related = products
      .filter((o) => o.code !== p.code)
      .map((o) => ({ o, s: (o.category === p.category ? 10 : 0) + o.species.filter((s) => p.species.includes(s)).length }))
      .filter((r) => r.s > 0)
      .sort((a, b) => b.s - a.s)
      .slice(0, 4)
      .map((r) => r.o);
    const section = (heading, body) => `<section class="pdp-section"><h2 class="pdp-section-title">${heading}</h2>${body}</section>`;

    root.innerHTML = `
      <section class="pdp-hero" aria-label="Ficha principal del producto">
        <div class="pdp-gallery" role="group" aria-label="Imágenes del producto. Usa las flechas del teclado para cambiar.">
          <div class="pdp-main-frame" tabindex="0" id="pdpFrame">${art(p.images[0], `${p.name}: ${viewNames[0]}`, 'pdp-main-img', true)}</div>
          <p class="pdp-caption" id="pdpCaption" aria-live="polite">${viewNames[0]} (1 de ${p.images.length})</p>
          <div class="pdp-thumbs">
            ${p.images.map((src, i) => `<button type="button" class="pdp-thumb${i ? '' : ' is-active'}" data-i="${i}" aria-label="${viewNames[i] || `Vista ${i + 1}`}" aria-pressed="${!i}">${art(src, '', '', true)}</button>`).join('')}
          </div>
        </div>
        <div class="pdp-summary">
          <div class="pdp-meta-row">
            <span class="mono-badge">Cód. ${esc(p.code)}</span><span class="mono-badge">${esc(p.category)}</span>${badge(p)}
          </div>
          <h1 class="pdp-title">${esc(p.name)}</h1>
          <p class="pdp-short">${esc(p.short)}</p>
          <p class="pdp-for">Para: ${esc(p.species.join(', '))}</p>
          <div class="pdp-price-block">
            <span class="pdp-price">${money(p.price_mxn)}</span>
            <span class="pdp-tax">IVA incl. · por ${esc(p.unit)}</span>
          </div>
          <div class="pdp-buy-row">
            <div class="pdp-qty" role="group" aria-label="Cantidad">
              <button type="button" class="pdp-qty-btn" id="qtyMinus" aria-label="Disminuir cantidad">−</button>
              <span class="pdp-qty-val" id="qtyValue" aria-live="polite">1</span>
              <button type="button" class="pdp-qty-btn" id="qtyPlus" aria-label="Aumentar cantidad">+</button>
            </div>
            <button type="button" class="pdp-add-btn" id="pdpAddBtn">Agregar al 🛒</button>
          </div>
          <div class="pdp-feedback" id="pdpFeedback" role="status"></div>
          <p class="lead-time lead-time--big">${esc(leadText(p.lead_days))} · sobre pedido</p>
          <p class="sample-note">Catálogo de ejemplo: precios y existencias se confirman al hacer el pedido.</p>
        </div>
      </section>
      ${section('Descripción', p.description.split(/\n\n+/).map((t) => `<p class="pdp-text">${esc(t)}</p>`).join(''))}
      ${section('Características', `<ul class="feature-list">${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>`)}
      ${section('Especificaciones', `<table class="spec-table"><tbody>
        <tr><th scope="row">Código</th><td>${esc(p.code)}</td></tr>
        ${Object.entries(p.specs).map(([k, v]) => `<tr><th scope="row">${esc(k)}</th><td>${esc(v)}</td></tr>`).join('')}
        <tr><th scope="row">Se vende por</th><td>${esc(p.unit)}</td></tr>
        <tr><th scope="row">Entrega</th><td>${esc(leadText(p.lead_days))}, sobre pedido</td></tr>
      </tbody></table>`)}
      ${section('Uso y experiencia reportada', `<p class="pdp-text">${esc(p.usage)}</p>
        <p class="pdp-text">Todavía no hay experiencias de compradores de este producto. <a class="text-link" href="/foro.html?especie=${encodeURIComponent(p.species[0])}">Pregunta en el foro de ${esc(p.species[0])}</a>.</p>
        <p class="pdp-vet-alert">Esta información es orientativa y no sustituye el criterio de un médico veterinario.</p>`)}
      ${section('Consejos finales', `<ol class="tip-list">${p.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ol>`)}
      <section class="section-block" aria-label="Productos relacionados">
        <h2 class="pdp-section-title related-title">Productos relacionados</h2>
        <div class="product-grid">${related.map(card).join('')}</div>
      </section>`;

    let current = 0;
    const frameImg = root.querySelector('.pdp-main-img');
    const caption = document.getElementById('pdpCaption');
    const thumbs = [...root.querySelectorAll('.pdp-thumb')];
    const show = (i) => {
      current = (i + p.images.length) % p.images.length;
      frameImg.src = img(p.images[current]);
      frameImg.alt = `${p.name}: ${viewNames[current]}`;
      caption.textContent = `${viewNames[current]} (${current + 1} de ${p.images.length})`;
      thumbs.forEach((t, n) => {
        t.classList.toggle('is-active', n === current);
        t.setAttribute('aria-pressed', String(n === current));
      });
    };
    thumbs.forEach((t) => t.addEventListener('click', () => show(Number(t.dataset.i))));
    document.addEventListener('keydown', (e) => {
      if (e.target.closest('input, textarea, select') || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'ArrowRight') show(current + 1);
      else if (e.key === 'ArrowLeft') show(current - 1);
    });

    let qty = 1;
    const qtyEl = document.getElementById('qtyValue');
    const setQty = (n) => {
      qty = Math.min(99, Math.max(1, n));
      qtyEl.textContent = String(qty);
    };
    document.getElementById('qtyMinus').addEventListener('click', () => setQty(qty - 1));
    document.getElementById('qtyPlus').addEventListener('click', () => setQty(qty + 1));
    document.getElementById('pdpAddBtn').addEventListener('click', () => {
      cart.add(p.code, qty);
      document.getElementById('pdpFeedback').innerHTML = `✓ Agregaste ${qty} al carrito. <a class="text-link" href="/carrito.html">Ver carrito</a>`;
    });

    wireAdd(byCode);
  }

  /* Vista cuadrícula / lista y zona (no dependen del catálogo) */
  if (mode === 'tienda') {
    const grid = document.getElementById('productGrid');
    const viewButtons = [...document.querySelectorAll('.view-btn')];
    const setView = (view) => {
      grid.classList.toggle('is-list', view === 'list');
      viewButtons.forEach((b) => {
        b.classList.toggle('is-active', b.dataset.view === view);
        b.setAttribute('aria-pressed', String(b.dataset.view === view));
      });
    };
    let saved = 'grid';
    try {
      saved = localStorage.getItem('at_view') === 'list' ? 'list' : 'grid';
      const zone = document.getElementById('coverageZone');
      const muni = localStorage.getItem('at_zone_muni');
      if (muni) zone.value = muni;
      zone.addEventListener('change', () => localStorage.setItem('at_zone_muni', zone.value));
    } catch {
      // Sin almacenamiento local
    }
    setView(saved);
    viewButtons.forEach((b) => b.addEventListener('click', () => {
      setView(b.dataset.view);
      try {
        localStorage.setItem('at_view', b.dataset.view);
      } catch {
        // Preferencia opcional
      }
    }));
  }

  function start() {
    loadCatalog()
      .then(mode === 'producto' ? initProduct : initStore)
      .catch((err) => {
        console.warn('Catálogo no disponible:', err);
        loadError(document.getElementById(mode === 'producto' ? 'pdpRoot' : 'productGrid'), () => window.location.reload());
      });
  }
  start();
})();
