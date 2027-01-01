// Marketplace: listados, filtros, orden, detalle, guardados, ofertas y reportes.
// Es una demostración: no hay servidor; lo que hace la persona se guarda en localStorage.
(() => {
  const $ = (id) => document.getElementById(id);
  const grid = $('marketplaceGrid');
  if (!grid) return;

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const money = (n) => `$${Number(n).toLocaleString('es-MX', { maximumFractionDigits: 2 })}`;
  const MAX_RADIUS = 100;

  function load(key) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || '[]');
      return Array.isArray(value) ? value : [];
    } catch {
      return [];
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
  let mine = load('at_my_listings');
  const activity = load('at_market_activity');
  const detail = () => window.AnimalTratDetail;
  const all = () => [...mine, ...sample];
  const find = (code) => all().find((item) => item.code === code);

  const emptyFilters = () => ({ keyword: '', category: '', species: '', condition: '', delivery: false, min: '', max: '' });
  let filters = emptyFilters();
  let kind = '';

  function postedLabel(item) {
    const hours = item.createdAt ? (Date.now() - item.createdAt) / 36e5 : item.postedHours;
    if (hours < 1) return 'hace un momento';
    if (hours < 24) return `hace ${Math.round(hours)} h`;
    const days = Math.round(hours / 24);
    if (days < 7) return days === 1 ? 'ayer' : `hace ${days} días`;
    const weeks = Math.round(days / 7);
    return weeks === 1 ? 'hace 1 semana' : `hace ${weeks} semanas`;
  }
  const age = (item) => (item.createdAt ? (Date.now() - item.createdAt) / 36e5 : item.postedHours);
  const distance = (item) => (item.own ? item.municipio : `${item.municipio} · ~${item.approxKm} km`);

  /* ---------- Cuadrícula ---------- */
  function matches(item) {
    if (kind && item.kind !== kind) return false;
    if (filters.category && item.category !== filters.category) return false;
    if (filters.species && item.species !== filters.species) return false;
    if (filters.condition && item.condition !== filters.condition) return false;
    if (filters.delivery && !item.delivery) return false;
    if (filters.min !== '' && item.price_mxn < Number(filters.min)) return false;
    if (filters.max !== '' && item.price_mxn > Number(filters.max)) return false;
    const radius = detail().radius();
    if (radius < MAX_RADIUS && !item.own && item.approxKm > radius) return false;
    if (filters.keyword) {
      const text = norm([item.code, item.title, item.species, item.category, item.municipio, item.breed, ...item.description].join(' '));
      if (!norm(filters.keyword).split(/\s+/).every((word) => text.includes(word))) return false;
    }
    return true;
  }

  const SORTS = {
    recientes: (a, b) => age(a) - age(b),
    precio_asc: (a, b) => a.price_mxn - b.price_mxn,
    precio_desc: (a, b) => b.price_mxn - a.price_mxn,
    cercania: (a, b) => a.approxKm - b.approxKm
  };

  function badges(item) {
    const list = [];
    if (item.own) list.push('<span class="mono-badge">TU ANUNCIO</span>');
    list.push(`<span class="mono-badge">${item.kind === 'ganado' ? 'GANADO CON VIDEO' : 'EQUIPO'}</span>`);
    if (item.seller.verified) list.push('<span class="mono-badge mono-badge--oak">VERIFICADO</span>');
    return list.join('');
  }

  function card(item, index) {
    return `<a class="panel market-card" href="#${esc(item.code)}" data-code="${esc(item.code)}">
      <span class="art-well"><img class="mk-art ${item.images[0].startsWith('data:') ? '' : 'line-art'}" src="${esc(item.images[0])}" alt="${esc(item.title)}" width="400" height="300" ${index < 3 ? '' : 'loading="lazy"'} decoding="async"></span>
      <span class="mk-price tabular">${money(item.price_mxn)} <small>MXN${item.negotiable ? ' · negociable' : ''}</small></span>
      <span class="mk-title">${esc(item.title)}</span>
      <span class="mk-meta">${esc(distance(item))} · ${esc(postedLabel(item))}${item.delivery ? ' · con entrega' : ''}</span>
      <span class="mk-badges">${badges(item)}</span>
    </a>`;
  }

  function render() {
    if (!detail()) return;
    const sort = SORTS[$('marketSort').value] || SORTS.recientes;
    const items = all().filter(matches).sort(sort);
    const radius = detail().radius();
    grid.innerHTML = items.length
      ? items.map(card).join('')
      : `<div class="panel empty-state"><strong>No encontramos anuncios así</strong><p>Prueba con otra palabra, amplía el radio o quita los filtros.</p><button type="button" class="btn btn-solid" data-reset>Quitar filtros</button></div>`;
    const where = radius < MAX_RADIUS ? ` a ~${radius} km de la ciudad de Puebla` : ' en todo Puebla';
    $('marketCount').textContent = `${items.length} ${items.length === 1 ? 'anuncio' : 'anuncios'}${where}`;
    const drawerActive = ['category', 'species', 'condition', 'min', 'max'].filter((k) => filters[k] !== '').length + (filters.delivery ? 1 : 0);
    $('quickFiltersBtn').textContent = drawerActive ? `Filtros (${drawerActive})` : 'Filtros';
    $('quickClearBtn').hidden = !(drawerActive || filters.keyword || kind || radius < MAX_RADIUS);
  }

  const FIELDS = { keyword: 'filterKeyword', category: 'filterCategory', species: 'filterSpecies', condition: 'filterCondition', min: 'filterMinPrice', max: 'filterMaxPrice' };

  function readDrawer() {
    Object.entries(FIELDS).forEach(([key, id]) => { filters[key] = $(id).value.trim(); });
    filters.delivery = $('filterDeliveryOnly').checked;
    $('quickSearch').value = filters.keyword;
    render();
  }

  function resetFilters() {
    filters = emptyFilters();
    Object.values(FIELDS).forEach((id) => { $(id).value = ''; });
    $('filterDeliveryOnly').checked = false;
    $('quickSearch').value = '';
    setKind('');
    detail().setRadius(MAX_RADIUS);
  }

  function setKind(value) {
    kind = value;
    document.querySelectorAll('[data-kind]').forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.kind === value)));
    render();
  }

  /* ---------- Hoja emergente (contacto, oferta, reporte) ---------- */
  const sheet = document.createElement('div');
  sheet.className = 'modal-backdrop sheet-backdrop';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'sheetTitle');
  sheet.innerHTML = `<div class="panel modal-box"><div class="modal-header"><h2 class="section-title" id="sheetTitle"></h2><button type="button" class="btn" data-close>Cerrar</button></div><div class="sheet-body" id="sheetBody"></div></div>`;
  document.body.appendChild(sheet);
  let sheetReturn = null;

  function openSheet(title, html) {
    sheetReturn = document.activeElement;
    $('sheetTitle').textContent = title;
    $('sheetBody').innerHTML = html;
    sheet.classList.add('is-open');
    (sheet.querySelector('textarea, input') || sheet.querySelector('[data-close]')).focus();
  }
  function closeSheet() {
    sheet.classList.remove('is-open');
    sheetReturn?.focus?.();
  }
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet || e.target.closest('[data-close]')) closeSheet();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheet.classList.contains('is-open')) {
      e.stopImmediatePropagation();
      closeSheet();
    }
  }, true);

  function logActivity(type, item, extra = {}) {
    activity.unshift({ type, code: item.code, title: item.title, at: Date.now(), ...extra });
    save('at_market_activity', activity.slice(0, 30));
    renderActivity();
  }

  const done = (title, text) => {
    $('sheetBody').innerHTML = `<div class="sheet-done" role="status"><strong>${esc(title)}</strong><p>${esc(text)}</p></div><button type="button" class="btn btn-solid" data-close>Listo</button>`;
    $('sheetBody').querySelector('[data-close]').focus();
  };

  function contactSheet(item) {
    const first = item.seller.name.split(' ')[0] === 'Don' ? item.seller.name.split(' ').slice(0, 2).join(' ') : item.seller.name.split(' ')[0];
    const message = `Hola ${first}, vi tu anuncio «${item.title}» (${item.code}) en AnimalTrat+. ¿Sigue disponible? ¿Cuándo puedo pasar a verlo?`;
    openSheet('Contactar al vendedor', `
      <div class="chat-head"><img class="chat-avatar line-art" src="${esc(item.seller.avatar)}" alt="" width="48" height="48"><div><strong>${esc(item.seller.name)}</strong><span>${esc(item.seller.municipio)}</span></div></div>
      <p class="chat-note">El teléfono no es público: se comparte al aceptar el trato.</p>
      <label class="filter-label" for="contactMsg">Tu mensaje</label>
      <textarea id="contactMsg" class="filter-control chat-bubble" rows="4" maxlength="500">${esc(message)}</textarea>
      <p class="chat-note">Consejo: no des anticipos sin haber visto al animal o el equipo.</p>
      <button type="button" class="btn btn-solid" id="contactSend">Enviar mensaje</button>`);
    $('contactSend').addEventListener('click', () => {
      const text = $('contactMsg').value.trim();
      if (!text) { $('contactMsg').focus(); return; }
      logActivity('Mensaje', item);
      done('Mensaje listo', 'Es una demostración: todavía no se envía nada. Con el servicio activo, el vendedor te respondería aquí.');
    });
  }

  function offerSheet(item) {
    openSheet('Enviar oferta', `
      <p><strong>${esc(item.title)}</strong></p>
      <p class="chat-note">Precio publicado: <span class="tabular">${money(item.price_mxn)}</span> · ${item.negotiable ? 'acepta ofertas' : 'el vendedor marcó precio fijo'}</p>
      <form id="offerForm" class="flow-form" novalidate>
        <label class="filter-label" for="offerAmount">Tu oferta en pesos</label>
        <input type="number" id="offerAmount" class="filter-control tabular" min="1" step="1" inputmode="numeric" placeholder="$">
        <div class="radius-status is-alert" id="offerError" aria-live="polite"></div>
        <button type="submit" class="btn btn-solid">Enviar oferta</button>
      </form>`);
    $('offerForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const amount = Number($('offerAmount').value);
      if (!(amount > 0)) {
        $('offerError').textContent = 'Escribe una cantidad mayor a cero.';
        return;
      }
      logActivity('Oferta', item, { amount });
      done(`Oferta de ${money(amount)} registrada`, 'El vendedor puede aceptarla o proponerte otra cantidad. (Demostración: todavía no se envía nada.)');
    });
  }

  const REASONS = ['Datos o precio engañosos', 'Posible fraude o piden anticipo', 'Animal en mal estado o maltrato', 'Ya se vendió', 'No es entre particulares', 'Otro motivo'];
  function reportSheet(item) {
    openSheet('Reportar anuncio', `
      <form id="reportForm" class="flow-form" novalidate>
        <fieldset class="flow-fieldset"><legend class="filter-label">¿Qué pasa con ${esc(item.code)}?</legend>
          ${REASONS.map((r) => `<label class="check-row"><input type="radio" name="reason" value="${esc(r)}"><span>${esc(r)}</span></label>`).join('')}
        </fieldset>
        <div class="radius-status is-alert" id="reportError" aria-live="polite"></div>
        <button type="submit" class="btn btn-solid">Enviar reporte</button>
      </form>`);
    $('reportForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const reason = e.target.elements.reason.value;
      if (!reason) {
        $('reportError').textContent = 'Elige un motivo, por favor.';
        return;
      }
      logActivity('Reporte', item, { reason });
      done('Gracias por avisarnos', 'Revisaríamos el anuncio antes de 48 h. (Demostración: todavía no se envía nada.)');
    });
  }

  async function share(item) {
    const url = `${location.origin}/marketplace.html#${item.code}`;
    try {
      await navigator.clipboard.writeText(url);
      detail().feedback('Enlace copiado. Pégalo en WhatsApp.');
    } catch {
      openSheet('Compartir anuncio', `<label class="filter-label" for="shareUrl">Copia este enlace</label><input id="shareUrl" class="filter-control" readonly value="${esc(url)}">`);
      $('shareUrl').select();
    }
  }

  /* ---------- Detalle ---------- */
  function specRows(item) {
    const rows = item.kind === 'ganado'
      ? [['Edad', item.age], ['Peso', item.weight], ['Raza', item.breed], ['Salud y vacunas', item.health], ['Arete SINIIGA', item.arete]]
      : [['Condición', item.condition], ['Categoría', item.category], ['Sirve para', item.species]];
    rows.push(['Entrega', item.delivery ? 'El vendedor puede entregar' : 'Se recoge con el vendedor'], ['Publicado', postedLabel(item)]);
    return rows.filter(([, v]) => v).map(([k, v]) => `<div class="mk-spec"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  }

  function decorate(item, root) {
    const q = (selector) => root.querySelector(selector);
    q('#detailItemPrice').textContent = money(item.price_mxn);
    q('.detail-tax').textContent = `MXN · ${item.negotiable ? 'negociable' : 'precio fijo'}`;
    q('#detailStatusBadge').className = 'mono-badge';
    q('#actionAlertBtn span').textContent = 'Reportar';
    q('#detailItemDesc').parentElement.querySelectorAll('.detail-desc-text').forEach((p, i) => { if (i) p.remove(); });
    const desc = q('#detailItemDesc');
    desc.textContent = item.description[0];
    if (item.description[1]) {
      const second = desc.cloneNode();
      second.removeAttribute('id');
      second.textContent = item.description[1];
      desc.after(second);
    }

    let contact = q('#detailContactBtn');
    if (!contact) {
      contact = document.createElement('button');
      contact.type = 'button';
      contact.id = 'detailContactBtn';
      contact.className = 'btn btn-solid detail-contact';
      q('.detail-action-grid').before(contact);
    }
    contact.textContent = item.own ? 'Este es tu anuncio' : 'Contactar';
    contact.disabled = Boolean(item.own);
    contact.onclick = () => contactSheet(item);
    q('#actionOfferBtn').disabled = Boolean(item.own);

    let specs = q('#detailSpecs');
    if (!specs) {
      specs = document.createElement('dl');
      specs.id = 'detailSpecs';
      specs.className = 'mk-specs';
      q('#detailImportantMeta').before(specs);
    }
    specs.innerHTML = specRows(item);
    q('#detailImportantMeta').textContent = item.own
      ? `Zona aproximada: ${item.municipio}. Nunca mostramos tu dirección.`
      : `Zona aproximada: ${item.municipio}, a ~${item.approxKm} km de la ciudad de Puebla. Sin dirección exacta.`;

    const s = item.seller;
    q('.detail-vendor-card').innerHTML = `
      <img class="vendor-avatar ${s.avatar.startsWith('data:') ? '' : 'line-art'}" src="${esc(s.avatar)}" alt="" width="64" height="64">
      <div class="detail-vendor-meta">
        <span class="detail-vendor-name" id="detailVendorName">${esc(s.name)}</span>
        ${s.verified ? '<span class="mono-badge mono-badge--oak vendor-badge">Vendedor verificado</span>' : '<span class="mono-badge vendor-badge">Sin verificar</span>'}
        <span class="detail-vendor-sub">${esc(s.municipio)} · Miembro desde ${esc(s.memberSince)}</span>
        <span class="detail-vendor-sub tabular">${s.deals ? `★ ${Number(s.rating).toFixed(1)} · ${esc(s.deals)} tratos cerrados` : 'Todavía sin tratos'}</span>
      </div>`;
  }

  function openListing(code) {
    const item = find(code);
    if (!item || !detail()) return false;
    const images = [...item.images, item.scaleImage].filter(Boolean);
    detail().open({
      code: item.code,
      title: item.title,
      price: money(item.price_mxn),
      approxKm: item.approxKm,
      zone: item.municipio,
      mode: 'marketplace',
      isLivestock: item.kind === 'ganado',
      images,
      videoNote: item.own
        ? 'Tu video se revisará antes de publicarse (demostración: no se sube a ningún servidor).'
        : 'Es una demostración: este anuncio de muestra no tiene archivo de video.',
      videoLength: item.own ? '' : '1:12',
      decorate: (root) => decorate(item, root),
      nearby: () => all()
        .filter((other) => other.code !== item.code && (detail().radius() >= MAX_RADIUS || other.approxKm <= detail().radius()))
        .sort((a, b) => (a.species === item.species ? 0 : 1) - (b.species === item.species ? 0 : 1) || a.approxKm - b.approxKm)
        .slice(0, 4)
        .map((o) => ({ title: o.title, image: o.images[0], meta: distance(o), price: money(o.price_mxn), open: () => openListing(o.code) })),
      handlers: {
        report: () => reportSheet(item),
        offer: () => offerSheet(item),
        share: () => share(item)
      }
    });
    return true;
  }

  /* ---------- Menú ☰: guardados, mis anuncios y actividad ---------- */
  const rowButton = (item, extra = '') => `<div class="drawer-item-row"><button type="button" class="drawer-item" data-open="${esc(item.code)}"><span>${esc(item.title)}</span><span class="tabular">${money(item.price_mxn)}</span></button>${extra}</div>`;

  function renderSaved() {
    const saved = detail().saved().map(find).filter(Boolean);
    $('drawerSavedCount').textContent = String(saved.length);
    $('panelSaved').innerHTML = saved.length
      ? saved.map((item) => rowButton(item)).join('')
      : '<span>Aún no guardas anuncios. Abre uno y toca «Guardar».</span>';
  }

  function renderMine() {
    $('myAdsCount').textContent = String(mine.length);
    $('panelMyAds').innerHTML = mine.length
      ? mine.map((item) => rowButton(item, `<button type="button" class="btn" data-remove="${esc(item.code)}">Quitar</button>`)).join('')
      : '<span>Aún no tienes anuncios publicados.</span>';
  }

  function renderActivity() {
    $('salesCount').textContent = String(activity.length);
    $('panelSales').innerHTML = activity.length
      ? activity.slice(0, 8).map((a) => `<span><strong>${esc(a.type)}</strong>${a.amount ? ` de ${money(a.amount)}` : ''} · ${esc(a.code)} ${esc(a.title)}</span>`).join('')
      : '<span>Aquí verás tus ofertas y mensajes.</span>';
  }

  $('marketDrawerMenu').addEventListener('click', (e) => {
    const open = e.target.closest('[data-open]');
    if (open) openListing(open.dataset.open);
    const remove = e.target.closest('[data-remove]');
    if (remove) {
      e.stopPropagation();
      mine = mine.filter((item) => item.code !== remove.dataset.remove);
      save('at_my_listings', mine);
      renderMine();
      renderSaved();
      render();
    }
  });

  $('drawerReportBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    $('drawerReportHint').textContent = 'Abre el anuncio que quieres reportar y toca «Reportar».';
  });

  /* ---------- Publicación propia (la llama publish-flow.js) ---------- */
  window.AnimalTratMarket = {
    publish(data) {
      const seq = mine.reduce((max, item) => Math.max(max, item.id), sample.length) + 1;
      const item = { ...data, id: seq, code: `AT-MK-${String(seq).padStart(2, '0')}`, createdAt: Date.now(), approxKm: 0, own: true };
      mine.unshift(item);
      const stored = save('at_my_listings', mine);
      resetFilters();
      renderMine();
      return { code: item.code, stored };
    }
  };

  /* ---------- Controles ---------- */
  $('quickSearch').addEventListener('input', () => {
    filters.keyword = $('quickSearch').value.trim();
    $('filterKeyword').value = $('quickSearch').value;
    render();
  });
  $('marketSort').addEventListener('change', render);
  document.querySelectorAll('[data-kind]').forEach((btn) => btn.addEventListener('click', () => setKind(btn.dataset.kind)));
  $('quickFiltersBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    $('marketMenuBtn').click();
    $('filterCategory').scrollIntoView({ block: 'center' });
  });
  $('quickClearBtn').addEventListener('click', resetFilters);
  $('applyFiltersBtn').addEventListener('click', () => {
    readDrawer();
    detail().closeMenu();
  });
  $('clearFiltersBtn').addEventListener('click', resetFilters);
  $('marketDrawerMenu').querySelector('.filter-grid').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') $('applyFiltersBtn').click();
  });

  grid.addEventListener('click', (e) => {
    if (e.target.closest('[data-reset]')) {
      resetFilters();
      return;
    }
    const link = e.target.closest('[data-code]');
    if (!link || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    openListing(link.dataset.code);
  });

  document.addEventListener('at:radius', render);
  document.addEventListener('at:saved', renderSaved);
  document.addEventListener('at:detail-closed', () => {
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  });
  const openFromHash = () => {
    const code = decodeURIComponent(location.hash.slice(1)).toUpperCase();
    if (code) openListing(code);
  };
  window.addEventListener('hashchange', openFromHash);

  fetch('/assets/data/market.json')
    .then((res) => {
      if (!res.ok) throw new Error('market');
      return res.json();
    })
    .then((data) => {
      sample = data;
      render();
      renderSaved();
      renderMine();
      renderActivity();
      openFromHash();
    })
    .catch(() => {
      grid.innerHTML = '<div class="panel empty-state"><strong>No pudimos cargar los anuncios</strong><p>Revisa tu conexión y vuelve a cargar la página.</p></div>';
    });
})();
