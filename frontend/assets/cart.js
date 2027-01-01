/* Utilidades de la tienda, carrito (localStorage) y página carrito.html */
(() => {
  const KEY = 'at_cart';
  const MAX_QTY = 99;

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (n) => '$' + Number(n || 0).toLocaleString('es-MX', { maximumFractionDigits: 2 });
  const norm = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const leadText = ([a, b]) => (a === b ? `Llega en ${a} ${a === 1 ? 'día' : 'días'}` : `Llega en ${a}–${b} días`);
  const img = (path) => `/assets/${path}`;
  const productUrl = (p) => `/producto.html?code=${encodeURIComponent(p.code)}`;

  let catalogPromise = null;
  function loadCatalog() {
    if (!catalogPromise) {
      catalogPromise = fetch('/assets/data/catalog.json')
        .then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.json();
        })
        .catch((err) => {
          catalogPromise = null;
          throw err;
        });
    }
    return catalogPromise;
  }

  let memory = {};
  function read() {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
      const clean = {};
      Object.entries(raw || {}).forEach(([code, qty]) => {
        const n = Math.floor(Number(qty));
        if (/^AT-[A-Z]{2}-\d{2}$/.test(code) && n > 0) clean[code] = Math.min(MAX_QTY, n);
      });
      return clean;
    } catch {
      return { ...memory };
    }
  }
  function write(cart) {
    memory = cart;
    try {
      localStorage.setItem(KEY, JSON.stringify(cart));
    } catch {
      // Sin almacenamiento: el carrito vive solo en esta página
    }
    syncCounters();
  }
  const count = () => Object.values(read()).reduce((s, n) => s + n, 0);
  function setQty(code, qty) {
    const cart = read();
    if (qty <= 0) delete cart[code];
    else cart[code] = Math.min(MAX_QTY, Math.floor(qty));
    write(cart);
  }
  const add = (code, qty = 1) => setQty(code, (read()[code] || 0) + qty);

  function syncCounters() {
    const n = count();
    document.querySelectorAll('#cartCounter, [data-cart-count]').forEach((el) => {
      el.textContent = String(n);
    });
    document.querySelectorAll('[data-cart-link]').forEach((el) => {
      el.setAttribute('aria-label', `Ver carrito, ${n} ${n === 1 ? 'artículo' : 'artículos'}`);
    });
  }

  let toastTimer = null;
  function toast(message) {
    let box = document.getElementById('atToast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'atToast';
      box.className = 'at-toast';
      box.innerHTML = '<span role="status"></span><a href="/carrito.html" class="at-toast-link">Ver carrito</a>';
      document.body.appendChild(box);
    }
    box.querySelector('span').textContent = message;
    box.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => box.classList.remove('is-visible'), 3500);
  }

  window.AT = { esc, money, norm, leadText, img, productUrl, loadCatalog, toast, cart: { read, setQty, add, count, clear: () => write({}) } };

  syncCounters();
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      syncCounters();
      document.dispatchEvent(new CustomEvent('at:cart-external'));
    }
  });
  window.addEventListener('pageshow', syncCounters);

  /* ---------- Página del carrito ---------- */
  if (document.body.dataset.pageMode !== 'carrito') return;

  const root = document.getElementById('cartRoot');
  const linesBox = document.getElementById('cartLines');
  const totalsBox = document.getElementById('cartTotals');
  const formCard = document.getElementById('orderCard');
  const form = document.getElementById('orderForm');
  const done = document.getElementById('orderDone');
  const muni = document.getElementById('orderMuni');
  let products = new Map();

  try {
    const saved = localStorage.getItem('at_zone_muni');
    if (saved) muni.value = saved;
  } catch {
    // Sin preferencia guardada
  }

  const entries = () => Object.entries(read())
    .filter(([code]) => products.has(code))
    .map(([code, qty]) => ({ p: products.get(code), qty }));
  const totalOf = (list) => list.reduce((s, { p, qty }) => s + p.price_mxn * qty, 0);

  function render() {
    const list = entries();
    root.removeAttribute('aria-busy');
    formCard.hidden = !list.length;
    totalsBox.hidden = !list.length;
    if (!list.length) {
      linesBox.innerHTML = `
        <div class="empty-state">
          <h2>Tu carrito está vacío</h2>
          <p>Cuando agregues productos los verás aquí.</p>
          <a class="btn btn-solid" href="/index.html">Ir a la Tienda</a>
        </div>`;
      return;
    }
    linesBox.innerHTML = list.map(({ p, qty }) => `
      <article class="cart-line" data-code="${esc(p.code)}">
        <a class="cart-thumb" href="${esc(productUrl(p))}" tabindex="-1" aria-hidden="true">
          <img class="line-art" src="${esc(img(p.images[0]))}" alt="" width="400" height="300">
        </a>
        <div class="cart-line-info">
          <a class="card-title" href="${esc(productUrl(p))}">${esc(p.name)}</a>
          <span class="product-code">Cód. ${esc(p.code)}</span>
          <span class="cart-unit tabular">${money(p.price_mxn)} por ${esc(p.unit)} · ${esc(leadText(p.lead_days))}</span>
        </div>
        <div class="cart-line-side">
          <div class="pdp-qty" role="group" aria-label="Cantidad de ${esc(p.name)}">
            <button type="button" class="pdp-qty-btn" data-act="minus" aria-label="Quitar uno" ${qty <= 1 ? 'disabled' : ''}>−</button>
            <span class="pdp-qty-val" aria-live="polite">${qty}</span>
            <button type="button" class="pdp-qty-btn" data-act="plus" aria-label="Agregar uno" ${qty >= MAX_QTY ? 'disabled' : ''}>+</button>
          </div>
          <strong class="cart-line-total tabular">${money(p.price_mxn * qty)}</strong>
          <button type="button" class="btn btn-remove" data-act="remove">Quitar</button>
        </div>
      </article>`).join('');

    const total = totalOf(list);
    totalsBox.innerHTML = `
      <div class="total-row"><span>Subtotal (${count()} art.)</span><span class="tabular">${money(total)}</span></div>
      <div class="total-row total-row--muted"><span>Envío</span><span>Se calcula según tu municipio</span></div>
      <div class="total-row total-row--big"><span>Total sin envío</span><span class="tabular">${money(total)}</span></div>
      <span class="product-tax">Precios con IVA incluido.</span>`;
  }

  linesBox.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const code = btn.closest('.cart-line').dataset.code;
    const qty = read()[code] || 0;
    const act = btn.dataset.act;
    setQty(code, act === 'remove' ? 0 : qty + (act === 'plus' ? 1 : -1));
    render();
    const line = linesBox.querySelector(`[data-code="${code}"]`);
    const again = line?.querySelector(`[data-act="${act}"]:not([disabled])`) || line?.querySelector('button:not([disabled])');
    (again || linesBox.querySelector('button, a'))?.focus();
  });

  const fields = {
    nombre: { el: document.getElementById('orderName'), check: (v) => (v.trim().length >= 3 && /\p{L}/u.test(v) ? '' : 'Escribe tu nombre (mínimo 3 letras).') },
    whatsapp: { el: document.getElementById('orderPhone'), check: (v) => (/^\d{10}$/.test(v.replace(/[\s()-]/g, '')) ? '' : 'Tu WhatsApp debe tener 10 dígitos. Ejemplo: 222 123 4567.') },
    municipio: { el: muni, check: (v) => (v ? '' : 'Elige tu municipio.') }
  };
  function validate(field) {
    const msg = field.check(field.el.value);
    field.el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    document.getElementById(`${field.el.id}Error`).textContent = msg;
    return !msg;
  }
  Object.values(fields).forEach((field) => {
    field.el.addEventListener('input', () => {
      if (field.el.getAttribute('aria-invalid') === 'true') validate(field);
    });
  });

  function makeFolio() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const rnd = Array.from(crypto.getRandomValues(new Uint8Array(4)), (n) => chars[n % chars.length]).join('');
    return `AT-P-${String(d.getFullYear()).slice(2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${rnd}`;
  }

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const bad = Object.values(fields).filter((f) => !validate(f));
    if (bad.length) {
      bad[0].el.focus();
      return;
    }
    const list = entries();
    if (!list.length) return;
    const folio = makeFolio();
    const total = totalOf(list);
    const nombre = fields.nombre.el.value.trim();
    const phone = fields.whatsapp.el.value.replace(/\D/g, '');
    const municipio = muni.selectedOptions[0].textContent;
    const notas = document.getElementById('orderNotes').value.trim();
    const summary = [
      `Pedido ${folio} · AnimalTrat+`,
      ...list.map(({ p, qty }) => `${qty} x ${p.name} (${p.code}) = ${money(p.price_mxn * qty)}`),
      `Total sin envío: ${money(total)}`,
      `Nombre: ${nombre}`,
      `WhatsApp: ${phone}`,
      `Municipio: ${municipio}`,
      notas ? `Notas: ${notas}` : ''
    ].filter(Boolean).join('\n');

    try {
      const history = JSON.parse(localStorage.getItem('at_orders') || '[]');
      history.unshift({ folio, date: new Date().toISOString(), total, municipio, items: list.map(({ p, qty }) => ({ code: p.code, qty })) });
      localStorage.setItem('at_orders', JSON.stringify(history.slice(0, 10)));
    } catch {
      // El resumen en pantalla es suficiente
    }

    done.innerHTML = `
      <span class="done-check" aria-hidden="true">✓</span>
      <h2 tabindex="-1" id="doneTitle">¡Listo, ${esc(nombre.split(/\s+/)[0])}! Tu folio es</h2>
      <p class="done-folio tabular">${esc(folio)}</p>
      <p class="done-warning">Falta un paso: el pedido todavía no se envía solo. Manda el resumen por WhatsApp a tu contacto de AnimalTrat+ para confirmar existencia, envío y pago.</p>
      <ul class="done-list">
        ${list.map(({ p, qty }) => `<li><span>${qty} × ${esc(p.name)}</span><span class="tabular">${money(p.price_mxn * qty)}</span></li>`).join('')}
        <li class="done-total"><span>Total sin envío</span><span class="tabular">${money(total)}</span></li>
      </ul>
      <p>Entrega en <strong>${esc(municipio)}</strong>. El envío se calcula según tu municipio. Pago 100% previo al despacho.</p>
      <div class="done-actions">
        <a class="btn btn-solid" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(summary)}">Enviar resumen por WhatsApp</a>
        <button type="button" class="btn" id="copySummary">Copiar resumen</button>
        <a class="btn" href="/index.html">Seguir comprando</a>
      </div>
      <p class="done-copy" role="status" id="copyStatus"></p>`;

    write({});
    root.hidden = true;
    done.hidden = false;
    window.scrollTo(0, 0);
    document.getElementById('doneTitle').focus();
    document.getElementById('copySummary').addEventListener('click', async () => {
      const status = document.getElementById('copyStatus');
      try {
        await navigator.clipboard.writeText(summary);
        status.textContent = 'Resumen copiado.';
      } catch {
        status.textContent = 'No se pudo copiar. Toma una foto de esta pantalla.';
      }
    });
  });

  document.addEventListener('at:cart-external', () => {
    if (done.hidden) render();
  });

  function start() {
    loadCatalog()
      .then((list) => {
        products = new Map(list.map((p) => [p.code, p]));
        const cart = read();
        const clean = Object.fromEntries(Object.entries(cart).filter(([c]) => products.has(c)));
        write(clean);
        render();
      })
      .catch(() => {
        root.removeAttribute('aria-busy');
        formCard.hidden = true;
        totalsBox.hidden = true;
        linesBox.innerHTML = '<div class="empty-state"><h2>No pudimos cargar tu carrito</h2><p>Revisa tu conexión e inténtalo otra vez.</p><button type="button" class="btn btn-solid" id="retryCart">Reintentar</button></div>';
        document.getElementById('retryCart').addEventListener('click', start);
      });
  }
  start();
})();
