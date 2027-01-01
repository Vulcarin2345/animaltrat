(() => {
  const PUEBLA_CENTER = { lat: 19.0414, lng: -98.2063 };
  const MODE = document.body.dataset.pageMode === 'marketplace' ? 'marketplace' : 'tienda';

  function sanitizeRadius(raw) {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return 30;
    return Math.min(100, Math.max(5, Math.round(num)));
  }

  function sanitizeZoneText(raw) {
    const cleaned = String(raw || '').trim().replace(/[^\p{L}\p{N}\s,.-]/gu, '').slice(0, 60);
    return cleaned || 'Puebla';
  }

  function readSavedCodes() {
    try {
      const parsed = JSON.parse(localStorage.getItem('at_saved_ads') || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  // Marketplace guarda su propio radio; 100 km significa "todo Puebla" y es el inicial.
  const RADIUS_KEY = MODE === 'marketplace' ? 'at_market_radius' : 'at_radius_km';
  const radiusLabel = (km) => (MODE === 'marketplace' && km >= 100 ? 'Todo Puebla' : `${km} km`);

  const state = {
    radiusKm: sanitizeRadius(localStorage.getItem(RADIUS_KEY) || (MODE === 'marketplace' ? 100 : 30)),
    zoneLabel: sanitizeZoneText(localStorage.getItem('at_zone_label') || 'Puebla'),
    center: { ...PUEBLA_CENTER },
    usingGeoApprox: false,
    allowFollowers: localStorage.getItem('at_allow_followers') !== 'false',
    vacationMode: localStorage.getItem('at_vacation_mode') === 'true',
    savedCodes: readSavedCodes(),
    activeItem: null
  };

  let drawerMapCtrl = null;
  let bigMapCtrl = null;
  let detailMapCtrl = null;

  function buildDetailModal() {
    const detailBackdrop = document.createElement('div');
    detailBackdrop.className = 'detail-backdrop';
    detailBackdrop.id = 'itemDetailBackdrop';
    detailBackdrop.setAttribute('role', 'dialog');
    detailBackdrop.setAttribute('aria-modal', 'true');
    detailBackdrop.setAttribute('aria-labelledby', 'detailItemTitle');

    detailBackdrop.innerHTML = `
      <div class="detail-dialog">
        <div class="detail-topbar">
          <span class="mono-badge" id="detailModeBadge">MARKETPLACE</span>
          <button type="button" class="detail-close" id="detailCloseBtn" aria-label="Cerrar detalle">Cerrar</button>
        </div>

        <div class="detail-grid">
          <div class="detail-gallery">
            <div class="detail-main-frame" id="detailMainFrame">VISTA 1 · 4:3</div>
            <div class="detail-thumbs" id="detailThumbs" aria-label="Miniaturas">
              <button type="button" class="detail-thumb is-active" data-view="VISTA 1 · 4:3">1</button>
              <button type="button" class="detail-thumb" data-view="VISTA 2 · DETALLE">2</button>
              <button type="button" class="detail-thumb" data-view="VISTA 3 · ESCALA">3</button>
              <button type="button" class="detail-thumb" data-view="VISTA 4 · EMPAQUE">4</button>
            </div>
          </div>

          <div class="detail-sheet">
            <div class="detail-price-row">
              <span class="detail-price" id="detailItemPrice">$0.00</span>
              <span class="detail-tax">IVA incl.</span>
            </div>

            <h2 class="detail-title" id="detailItemTitle">Plantilla de anuncio</h2>

            <div class="detail-code-row">
              <span class="mono-badge" id="detailItemCode">Cód. AT-MK-01</span>
              <span class="mono-badge mono-badge--oak" id="detailStatusBadge">DISPONIBLE</span>
            </div>

            <!-- 4 acciones con símbolo arriba y texto abajo (reemplaza bloque ZONA) -->
            <div class="detail-action-grid" role="group" aria-label="Acciones de la publicación">
              <button type="button" class="detail-action-btn is-alert" id="actionAlertBtn">
                <svg class="detail-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                  <line x1="12" y1="9" x2="12" y2="13"/>
                  <line x1="12" y1="17" x2="12.01" y2="17"/>
                </svg>
                <span>Alerta</span>
              </button>

              <button type="button" class="detail-action-btn" id="actionOfferBtn">
                <svg class="detail-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                  <path d="M12 7v6M9.5 9.5c0-1 1-1.5 2.5-1.5s2.5.5 2.5 1.5-1 1.5-2.5 1.5-2.5.5-2.5 1.5 1 1.5 2.5 1.5 2.5-.5 2.5-1.5"/>
                </svg>
                <span>Enviar oferta</span>
              </button>

              <button type="button" class="detail-action-btn" id="actionShareBtn">
                <svg class="detail-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="18" cy="5" r="3"/>
                  <circle cx="6" cy="12" r="3"/>
                  <circle cx="18" cy="19" r="3"/>
                  <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
                  <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
                </svg>
                <span>Compartir</span>
              </button>

              <button type="button" class="detail-action-btn" id="actionSaveBtn">
                <svg class="detail-action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>
                </svg>
                <span id="actionSaveLabel">Guardar</span>
              </button>
            </div>

            <div class="detail-cta-feedback" id="detailCtaFeedback" aria-live="polite"></div>

            <div class="detail-section-card">
              <span class="detail-section-label">Descripción</span>
              <p class="detail-desc-text" id="detailItemDesc">Plantilla de anuncio entre productores. Revisa el mapa de referencia antes de acordar la entrega.</p>
            </div>

            <!-- Mini sección de detalles importantes + mapa pequeño de referencia -->
            <div class="detail-section-card">
              <span class="detail-section-label">Detalles importantes</span>
              <span class="detail-vendor-sub" id="detailImportantMeta">Referencia aproximada de publicación (sin dirección exacta).</span>
              <div class="detail-mini-map" id="detailMiniMap" aria-label="Mapa de ubicación aproximada de la publicación"></div>
              <div class="map-error-banner" role="alert" data-map-alert hidden></div>
            </div>

            <div class="detail-vendor-card">
              <span class="detail-vendor-avatar" id="detailVendorAvatar" aria-hidden="true">M</span>
              <div class="detail-vendor-meta">
                <span class="detail-vendor-name" id="detailVendorName">Productor verificado (plantilla)</span>
                <span class="detail-vendor-sub" id="detailVendorSub">Referencia general · Sin domicilio público</span>
                <span class="mono-badge mono-badge--oak vendor-badge" id="detailVendorBadge" hidden>Vendedor verificado</span>
              </div>
            </div>
          </div>
        </div>

        <section class="detail-nearby" aria-label="Cerca de tu radio">
          <div class="detail-nearby-head">
            <h3 class="section-title">Cerca de tu radio</h3>
            <span class="mono-badge tabular" id="detailNearbyRadiusBadge">RADIO 30 km</span>
          </div>
          <div class="detail-nearby-strip" id="detailNearbyStrip"></div>
        </section>
      </div>
    `;

    document.body.appendChild(detailBackdrop);
    return detailBackdrop;
  }

  const detailBackdrop = buildDetailModal();

  // Controles del menú externo ☰ en Marketplace
  const marketMenuBtn = document.getElementById('marketMenuBtn');
  const marketDrawerMenu = document.getElementById('marketDrawerMenu');
  const marketRadiusBadge = document.getElementById('marketRadiusBadge');
  const drawerRadiusSlider = document.getElementById('drawerRadiusSlider');
  const drawerRadiusValue = document.getElementById('drawerRadiusValue');
  const drawerZoneStatus = document.getElementById('drawerZoneStatus');
  const drawerSavedCount = document.getElementById('drawerSavedCount');
  const drawerSavedLabel = document.getElementById('drawerSavedLabel');
  const drawerMiniMapEl = document.getElementById('drawerMiniMap');

  // Controles del modal de detalle
  const detailMainFrame = document.getElementById('detailMainFrame');
  const detailThumbsBox = document.getElementById('detailThumbs');
  const detailThumbs = detailThumbsBox.querySelectorAll('.detail-thumb');
  const detailVendorAvatar = document.getElementById('detailVendorAvatar');
  const detailVendorName = document.getElementById('detailVendorName');
  const detailVendorSub = document.getElementById('detailVendorSub');
  const detailVendorBadge = document.getElementById('detailVendorBadge');
  const detailModeBadge = document.getElementById('detailModeBadge');
  const detailItemPrice = document.getElementById('detailItemPrice');
  const detailItemTitle = document.getElementById('detailItemTitle');
  const detailItemCode = document.getElementById('detailItemCode');
  const detailCtaFeedback = document.getElementById('detailCtaFeedback');
  const detailImportantMeta = document.getElementById('detailImportantMeta');
  const detailNearbyRadiusBadge = document.getElementById('detailNearbyRadiusBadge');
  const detailNearbyStrip = document.getElementById('detailNearbyStrip');
  const detailMiniMapEl = document.getElementById('detailMiniMap');
  const actionSaveBtn = document.getElementById('actionSaveBtn');
  const actionSaveLabel = document.getElementById('actionSaveLabel');

  // Controles del Mapa Grande
  const bigMapBackdrop = document.getElementById('bigMapBackdrop');
  const bigMapCanvas = document.getElementById('bigMapCanvas');
  const bigMapRadiusSlider = document.getElementById('bigMapRadiusSlider');
  const bigMapRadiusValue = document.getElementById('bigMapRadiusValue');
  const bigMapStatus = document.getElementById('bigMapStatus');
  const bigMapSearchInput = document.getElementById('bigMapSearchInput');

  function setFeedback(msg, isAlert = false) {
    detailCtaFeedback.style.color = isAlert ? 'var(--cost-alert)' : 'var(--ok)';
    detailCtaFeedback.textContent = msg;
  }

  function syncRadiusUI(km) {
    const safeKm = sanitizeRadius(km);
    state.radiusKm = safeKm;
    const label = radiusLabel(safeKm);
    const badgeText = label.startsWith('Todo') ? label.toUpperCase() : `RADIO ${label}`;
    if (marketRadiusBadge) marketRadiusBadge.textContent = badgeText;
    if (detailNearbyRadiusBadge) detailNearbyRadiusBadge.textContent = badgeText;
    if (drawerRadiusSlider) drawerRadiusSlider.value = String(safeKm);
    if (drawerRadiusValue) drawerRadiusValue.textContent = label;
    if (bigMapRadiusSlider) bigMapRadiusSlider.value = String(safeKm);
    if (bigMapRadiusValue) bigMapRadiusValue.textContent = label;
    if (drawerMapCtrl) drawerMapCtrl.setRadiusKm(safeKm);
    if (bigMapCtrl) bigMapCtrl.setRadiusKm(safeKm);
    try {
      localStorage.setItem(RADIUS_KEY, String(safeKm));
    } catch {
      // Ignore storage errors
    }
    document.dispatchEvent(new CustomEvent('at:radius'));
  }

  function syncSavedUI() {
    if (drawerSavedCount) drawerSavedCount.textContent = String(state.savedCodes.length);
    const activeCode = state.activeItem ? state.activeItem.code : '';
    const isSaved = Boolean(activeCode && state.savedCodes.includes(activeCode));
    if (actionSaveBtn) actionSaveBtn.classList.toggle('is-saved', isSaved);
    if (actionSaveLabel) actionSaveLabel.textContent = isSaved ? 'Guardado' : 'Guardar';
    if (drawerSavedLabel) drawerSavedLabel.textContent = 'Guardados';
  }

  // En Marketplace, sin clave de Google Maps se muestra un aviso amable en lugar del error técnico.
  let mapsKeyCheck = null;
  async function mapAvailable(container, text) {
    if (MODE !== 'marketplace') return true;
    mapsKeyCheck ||= fetch('/api/maps-config').then((r) => r.json()).then((c) => Boolean(c.apiKey)).catch(() => false);
    const ok = await mapsKeyCheck;
    if (!ok) {
      container.classList.add('map-fallback');
      container.textContent = text;
    }
    return ok;
  }

  // Se guarda la promesa para no crear dos mapas si se pide otra vez mientras carga.
  const pendingMaps = {};
  function createMapOnce(key, container, options) {
    if (!pendingMaps[key]) {
      pendingMaps[key] = window.AnimalTratMaps.createRadiusMap(container, options).then((ctrl) => {
        if (!ctrl) delete pendingMaps[key];
        return ctrl;
      });
    }
    return pendingMaps[key];
  }

  async function ensureDrawerMap() {
    if (!drawerMiniMapEl || drawerMapCtrl) return;
    if (!(await mapAvailable(drawerMiniMapEl, 'El mapa aún no está disponible. Usa el control de radio de abajo.'))) return;
    if (!window.AnimalTratMaps) return;
    drawerMapCtrl = await createMapOnce('drawer', drawerMiniMapEl, {
      center: state.center,
      radiusKm: state.radiusKm,
      zoom: 10,
      showInitialPin: true,
      pinTitle: 'Ciudad de Puebla',
      onCenterChange: (next) => {
        state.center = next;
      }
    });
  }

  async function ensureBigMap() {
    if (!bigMapCanvas || bigMapCtrl) return;
    if (!(await mapAvailable(bigMapCanvas, 'El mapa aún no está disponible. Usa el control de radio de abajo.'))) return;
    if (!window.AnimalTratMaps) return;
    bigMapCtrl = await createMapOnce('big', bigMapCanvas, {
      center: state.center,
      radiusKm: state.radiusKm,
      zoom: 10,
      showInitialPin: true,
      pinTitle: 'Ubicación de referencia',
      onCenterChange: (next) => {
        state.center = next;
      }
    });
  }

  let detailCenter = null;
  async function ensureDetailMiniMap(centerPos) {
    if (!detailMiniMapEl) return;
    detailCenter = centerPos;
    if (!(await mapAvailable(detailMiniMapEl, 'Mapa no disponible por ahora. Pregunta al vendedor el punto de encuentro.'))) return;
    if (!window.AnimalTratMaps) return;
    detailMapCtrl = await createMapOnce('detail', detailMiniMapEl, {
      center: centerPos,
      radiusKm: 10,
      zoom: 11,
      showInitialPin: true,
      pinTitle: 'Ubicación aproximada'
    });
    if (detailMapCtrl) {
      detailMapCtrl.setCenter(detailCenter, true, 'Ubicación aproximada');
      detailMapCtrl.setRadiusKm(10);
    }
  }

  function detectUserLocation(statusEl) {
    if (!navigator.geolocation) {
      if (statusEl) {
        statusEl.textContent = 'Tu navegador no permite detectar ubicación automática.';
        statusEl.className = 'radius-status is-alert';
      }
      return;
    }
    if (statusEl) {
      statusEl.textContent = 'Detectando tu ubicación...';
      statusEl.className = 'radius-status';
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        state.center = next;
        state.usingGeoApprox = true;
        if (drawerMapCtrl) drawerMapCtrl.setCenter(next, true, 'Tu posición actual');
        if (bigMapCtrl) bigMapCtrl.setCenter(next, true, 'Tu posición actual');
        if (statusEl) {
          statusEl.textContent = `Ubicación detectada en el mapa (radio actual: ${state.radiusKm} km).`;
          statusEl.className = 'radius-status is-ok';
        }
        loadNearbyItems();
      },
      () => {
        if (statusEl) {
          statusEl.textContent = 'Permiso denegado. Puedes mover el mapa manualmente desde Puebla.';
          statusEl.className = 'radius-status is-alert';
        }
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 300000 }
    );
  }

  let nearbyRequest = null;

  function textElement(tag, className, text) {
    const el = document.createElement(tag);
    el.className = className;
    el.textContent = text;
    return el;
  }

  function nearbyMessage(text) {
    const box = document.createElement('div');
    box.className = 'nearby-card nearby-card--wide';
    box.appendChild(textElement('span', 'nearby-card-meta', text));
    return box;
  }

  function nearbySkeleton() {
    const box = document.createElement('div');
    box.className = 'nearby-card';
    box.setAttribute('aria-hidden', 'true');
    ['nearby-card-media shimmer', 'sk-line sk-line--md shimmer', 'sk-line sk-line--sm shimmer'].forEach((cls) => {
      box.appendChild(textElement('div', cls, ''));
    });
    return box;
  }

  async function loadNearbyItems() {
    if (state.activeItem?.nearby) {
      renderLocalNearby(state.activeItem.nearby());
      return;
    }
    const safeRadius = sanitizeRadius(state.radiusKm);
    const safeZone = sanitizeZoneText(state.zoneLabel);
    nearbyRequest?.abort();
    const request = new AbortController();
    nearbyRequest = request;
    // Lo anterior se queda a la vista hasta que llegue lo nuevo.
    if (!detailNearbyStrip.querySelector('button')) {
      detailNearbyStrip.replaceChildren(...Array.from({ length: 4 }, nearbySkeleton));
    }

    try {
      const res = await fetch(`/api/nearby?radius=${encodeURIComponent(safeRadius)}&zone=${encodeURIComponent(safeZone)}`, { signal: request.signal });
      if (!res.ok) throw new Error('nearby unavailable');
      const data = await res.json();
      const items = Array.isArray(data.items) ? data.items : [];

      if (!items.length) {
        detailNearbyStrip.replaceChildren(nearbyMessage('Sin plantillas en este radio. Ajusta el control en km desde el menú ☰.'));
        return;
      }

      detailNearbyStrip.replaceChildren(...items.map((item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nearby-card';
        btn.append(
          textElement('div', 'nearby-card-media', '4:3'),
          textElement('span', 'nearby-card-title', item.title),
          textElement('span', 'nearby-card-meta', `Cód. ${item.code} · ${item.distanceLabel}`),
          textElement('span', 'nearby-card-meta', `${item.price} IVA incl.`)
        );
        btn.addEventListener('click', () => {
          openItemDetail({
            code: item.code,
            title: item.title,
            price: item.price,
            approxKm: item.approxKm,
            zone: item.zone,
            mode: MODE,
            isLivestock: item.isLivestock
          });
        });
        return btn;
      }));
    } catch (err) {
      if (err?.name === 'AbortError') return;
      detailNearbyStrip.replaceChildren(nearbyMessage('Vista previa local de cercanía por radio aproximado.'));
    }
  }

  function renderLocalNearby(items) {
    if (!items.length) {
      detailNearbyStrip.replaceChildren(nearbyMessage('No hay otros anuncios en este radio.'));
      return;
    }
    detailNearbyStrip.replaceChildren(...items.map((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'nearby-card';
      const img = document.createElement('img');
      img.className = 'nearby-card-media line-art';
      img.alt = '';
      img.width = 200;
      img.height = 150;
      img.loading = 'lazy';
      img.src = item.image;
      btn.append(
        img,
        textElement('span', 'nearby-card-title', item.title),
        textElement('span', 'nearby-card-meta', item.meta),
        textElement('span', 'nearby-card-meta tabular', item.price)
      );
      btn.addEventListener('click', () => {
        item.open();
        detailBackdrop.querySelector('.detail-dialog').scrollTop = 0;
      });
      return btn;
    }));
  }

  function toggleMarketMenu(forceOpen) {
    if (!marketMenuBtn || !marketDrawerMenu) return;
    const nextOpen = typeof forceOpen === 'boolean'
      ? forceOpen
      : !marketDrawerMenu.classList.contains('is-open');
    marketDrawerMenu.classList.toggle('is-open', nextOpen);
    marketMenuBtn.setAttribute('aria-expanded', String(nextOpen));
    if (nextOpen) {
      syncRadiusUI(state.radiusKm);
      syncSavedUI();
      ensureDrawerMap();
    }
  }

  function openBigMapModal() {
    if (!bigMapBackdrop) return;
    toggleMarketMenu(false);
    bigMapBackdrop.classList.add('is-open');
    syncRadiusUI(state.radiusKm);
    ensureBigMap();
  }

  function closeBigMapModal() {
    if (!bigMapBackdrop) return;
    bigMapBackdrop.classList.remove('is-open');
  }

  const PLAY_ICON_SVG = '<svg class="thumb-play" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>';

  function selectThumb(thumb) {
    detailThumbsBox.querySelectorAll('.detail-thumb').forEach((t) => t.classList.toggle('is-active', t === thumb));
  }

  function resetMainFrame(label) {
    const video = detailMainFrame.querySelector('video');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
    detailMainFrame.classList.remove('is-video');
    detailMainFrame.textContent = label;
  }

  function artImage(src, alt) {
    const img = document.createElement('img');
    img.className = src.startsWith('data:') ? 'detail-art' : 'detail-art line-art';
    img.alt = alt;
    img.width = 400;
    img.height = 300;
    img.decoding = 'async';
    img.src = src;
    return img;
  }

  const VIEW_NAMES = ['de lado', 'detalle', 'en el lugar', 'a escala'];

  function showView(index) {
    const item = state.activeItem;
    const thumb = detailThumbs[index];
    resetMainFrame(thumb.dataset.view);
    const src = item?.images?.[index];
    if (src) detailMainFrame.replaceChildren(artImage(src, `${item.title}: vista ${index + 1}, ${VIEW_NAMES[index]}`));
  }

  function syncThumbs(images) {
    detailThumbs.forEach((thumb, i) => {
      const src = images?.[i];
      thumb.hidden = Boolean(images) && !src;
      thumb.setAttribute('aria-label', `Vista ${i + 1}`);
      if (src) thumb.replaceChildren(artImage(src, ''));
      else thumb.textContent = String(i + 1);
    });
  }

  // Vista 5: el video solo se carga cuando la persona toca "Ver video".
  function showSellerVideo(item) {
    resetMainFrame('');
    detailMainFrame.classList.add('is-video');

    const play = document.createElement('button');
    play.type = 'button';
    play.className = 'video-placeholder';
    play.innerHTML = PLAY_ICON_SVG;
    const label = document.createElement('span');
    label.textContent = item.videoLength ? `Video del vendedor · ${item.videoLength} (demostración)` : 'Ver video del vendedor';
    play.appendChild(label);
    if (item.images?.[0]) {
      play.classList.add('has-poster');
      play.prepend(artImage(item.images[0], ''));
    }

    play.addEventListener('click', () => {
      if (!item.videoSrc) {
        label.textContent = item.videoNote || 'Este anuncio de plantilla todavía no tiene video.';
        return;
      }
      const video = document.createElement('video');
      video.preload = 'none';
      video.playsInline = true;
      video.controls = true;
      video.setAttribute('controlslist', 'nodownload');
      video.setAttribute('disablepictureinpicture', '');
      if (item.poster) video.poster = item.poster;
      video.src = item.videoSrc;
      detailMainFrame.replaceChildren(video);
    });
    detailMainFrame.appendChild(play);
  }

  function syncVideoThumb(isLivestock) {
    detailThumbsBox.querySelector('.detail-thumb--video')?.remove();
    detailThumbsBox.classList.toggle('has-video', isLivestock);
    if (!isLivestock) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'detail-thumb detail-thumb--video';
    btn.setAttribute('aria-label', 'Vista 5: video del vendedor');
    btn.innerHTML = `${PLAY_ICON_SVG}<span>VIDEO DEL VENDEDOR</span>`;
    btn.addEventListener('click', () => {
      selectThumb(btn);
      showSellerVideo(state.activeItem);
    });
    detailThumbsBox.appendChild(btn);
  }

  function syncVendorCard(item) {
    const seller = window.AnimalTratSeller?.get();
    const preview = Boolean(item.isLivestock && seller?.selfie);
    const verified = Boolean(item.isLivestock && (!preview || seller.status === 'verificado'));

    detailVendorAvatar.textContent = 'M';
    if (preview) {
      const img = document.createElement('img');
      img.src = seller.selfie;
      img.alt = '';
      img.decoding = 'async';
      detailVendorAvatar.replaceChildren(img);
    }
    detailVendorName.textContent = preview
      ? 'Tu perfil (vista previa)'
      : (item.isLivestock ? 'Vendedor de plantilla' : 'Productor verificado (plantilla)');
    detailVendorSub.textContent = item.isLivestock
      ? `${preview ? seller.zone : item.zone} · Miembro desde ${preview ? seller.since : '2026'}`
      : 'Referencia general · Sin domicilio público';
    detailVendorBadge.hidden = !verified;
  }

  function openItemDetail(item) {
    toggleMarketMenu(false);
    state.activeItem = {
      code: item.code || 'AT-MK-01',
      title: item.title || 'Plantilla de anuncio',
      price: item.price || '$0.00',
      approxKm: Number(item.approxKm) || 12,
      images: item.images || null,
      videoNote: item.videoNote || '',
      videoLength: item.videoLength || '',
      nearby: item.nearby || null,
      handlers: item.handlers || null,
      zone: sanitizeZoneText(item.zone || 'Puebla'),
      mode: item.mode || MODE,
      isLivestock: Boolean(item.isLivestock),
      videoSrc: item.videoSrc || '',
      poster: item.poster || ''
    };

    detailModeBadge.textContent = state.activeItem.mode === 'marketplace' ? 'MARKETPLACE' : 'TIENDA';
    detailItemPrice.textContent = state.activeItem.price;
    detailItemTitle.textContent = state.activeItem.title;
    detailItemCode.textContent = `Cód. ${state.activeItem.code}`;
    detailImportantMeta.textContent = `Referencia aproximada: ~${state.activeItem.approxKm} km · ${state.activeItem.zone} (sin dirección exacta).`;
    detailCtaFeedback.textContent = '';

    syncThumbs(state.activeItem.images);
    syncVideoThumb(state.activeItem.isLivestock);
    selectThumb(detailThumbs[0]);
    showView(0);
    // Los anuncios de Marketplace pintan su propia ficha y vendedor.
    if (item.decorate) item.decorate(detailBackdrop);
    else syncVendorCard(state.activeItem);

    syncSavedUI();
    syncRadiusUI(state.radiusKm);
    loadNearbyItems();
    const wasOpen = detailBackdrop.classList.contains('is-open');
    if (!wasOpen) detailReturnFocus = document.activeElement;
    detailBackdrop.classList.add('is-open');
    document.getElementById('detailCloseBtn').focus();

    const offset = ((state.activeItem.approxKm % 7) - 3) * 0.015;
    ensureDetailMiniMap({
      lat: state.center.lat + offset,
      lng: state.center.lng - offset
    });
  }

  let detailReturnFocus = null;
  function closeItemDetail() {
    resetMainFrame('VISTA 1 · 4:3');
    detailBackdrop.classList.remove('is-open');
    detailReturnFocus?.focus?.();
    document.dispatchEvent(new CustomEvent('at:detail-closed'));
  }

  function toggleSaveActiveItem() {
    if (!state.activeItem) return;
    const code = state.activeItem.code;
    const idx = state.savedCodes.indexOf(code);
    if (idx >= 0) {
      state.savedCodes.splice(idx, 1);
      setFeedback(`Quitado de Guardados · Cód. ${code}`);
    } else {
      state.savedCodes.push(code);
      setFeedback(`Guardado · Cód. ${code}`);
    }
    try {
      localStorage.setItem('at_saved_ads', JSON.stringify(state.savedCodes));
    } catch {
      // Ignore storage errors
    }
    syncSavedUI();
    document.dispatchEvent(new CustomEvent('at:saved'));
  }

  // Inicializar estado
  syncRadiusUI(state.radiusKm);
  syncSavedUI();

  // Botón menú ☰
  if (marketMenuBtn && marketDrawerMenu) {
    marketMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      toggleMarketMenu();
    });

    document.addEventListener('click', (e) => {
      if (
        marketDrawerMenu.classList.contains('is-open') &&
        !marketDrawerMenu.contains(e.target) &&
        !marketMenuBtn.contains(e.target)
      ) {
        toggleMarketMenu(false);
      }
    });
  }

  // Slider km en menú ☰ y mapa grande
  if (drawerRadiusSlider) {
    drawerRadiusSlider.addEventListener('input', () => {
      syncRadiusUI(drawerRadiusSlider.value);
      loadNearbyItems();
    });
  }
  if (bigMapRadiusSlider) {
    bigMapRadiusSlider.addEventListener('input', () => {
      syncRadiusUI(bigMapRadiusSlider.value);
      loadNearbyItems();
    });
  }

  // Detectar ubicación (GPS)
  const drawerGeoBtn = document.getElementById('drawerGeoBtn');
  if (drawerGeoBtn) {
    drawerGeoBtn.addEventListener('click', () => detectUserLocation(drawerZoneStatus));
  }
  const bigMapGeoBtn = document.getElementById('bigMapGeoBtn');
  if (bigMapGeoBtn) {
    bigMapGeoBtn.addEventListener('click', () => detectUserLocation(bigMapStatus));
  }

  // Abrir/cerrar Mapa grande
  const drawerOpenBigMapBtn = document.getElementById('drawerOpenBigMapBtn');
  const configOpenLocationBtn = document.getElementById('configOpenLocationBtn');
  const closeBigMapBtn = document.getElementById('closeBigMapBtn');
  if (drawerOpenBigMapBtn) drawerOpenBigMapBtn.addEventListener('click', openBigMapModal);
  if (configOpenLocationBtn) configOpenLocationBtn.addEventListener('click', openBigMapModal);
  if (closeBigMapBtn) closeBigMapBtn.addEventListener('click', closeBigMapModal);
  if (bigMapBackdrop) {
    bigMapBackdrop.addEventListener('click', (e) => {
      if (e.target === bigMapBackdrop) closeBigMapModal();
    });
  }

  // Buscador de dirección en mapa grande (/api/geocode proxy)
  const bigMapSearchBtn = document.getElementById('bigMapSearchBtn');
  if (bigMapSearchBtn && bigMapSearchInput) {
    const runSearch = async () => {
      const q = bigMapSearchInput.value.trim();
      if (!q) return;
      bigMapStatus.textContent = 'Buscando dirección...';
      bigMapStatus.className = 'radius-status';
      try {
        const resp = await fetch(`/api/geocode?address=${encodeURIComponent(q)}`);
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          bigMapStatus.textContent = data.error || 'No se pudo buscar esa dirección.';
          bigMapStatus.className = 'radius-status is-alert';
          return;
        }
        const first = data?.results?.[0];
        if (!first?.location) {
          bigMapStatus.textContent = 'Sin resultados para esa dirección.';
          bigMapStatus.className = 'radius-status is-alert';
          return;
        }
        const nextPos = { lat: first.location.latitude, lng: first.location.longitude };
        state.center = nextPos;
        state.zoneLabel = sanitizeZoneText(first.formattedAddress || q);
        if (bigMapCtrl) bigMapCtrl.setCenter(nextPos, true, state.zoneLabel);
        if (drawerMapCtrl) drawerMapCtrl.setCenter(nextPos, true, state.zoneLabel);
        bigMapStatus.textContent = `Ubicación centrada en: ${state.zoneLabel}`;
        bigMapStatus.className = 'radius-status is-ok';
      } catch {
        bigMapStatus.textContent = 'Error de red al buscar la dirección.';
        bigMapStatus.className = 'radius-status is-alert';
      }
    };
    bigMapSearchBtn.addEventListener('click', runSearch);
    bigMapSearchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runSearch();
      }
    });
  }

  // Sub-paneles desplegables dentro de ☰ (Tus Publicaciones, Seguidores, Estado de Market, etc.)
  document.querySelectorAll('[data-subpanel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.subpanel);
      if (!target) return;
      target.hidden = !target.hidden;
    });
  });

  // Switch Modo vacaciones
  const vacationToggle = document.getElementById('vacationToggle');
  const vacationDates = document.getElementById('vacationDates');
  if (vacationToggle && vacationDates) {
    vacationToggle.setAttribute('aria-checked', String(state.vacationMode));
    vacationDates.hidden = !state.vacationMode;
    vacationToggle.addEventListener('click', () => {
      state.vacationMode = !state.vacationMode;
      vacationToggle.setAttribute('aria-checked', String(state.vacationMode));
      vacationDates.hidden = !state.vacationMode;
      try {
        localStorage.setItem('at_vacation_mode', String(state.vacationMode));
      } catch {
        // Ignore storage errors
      }
    });
  }

  // Switch Permitir seguidores (sincronizado entre ☰ y Perfil)
  const allowFollowersToggle = document.getElementById('allowFollowersToggle');
  const profileAllowFollowersToggle = document.getElementById('profileAllowFollowersToggle');
  function syncFollowerToggles() {
    [allowFollowersToggle, profileAllowFollowersToggle].forEach((el) => {
      if (el) el.setAttribute('aria-checked', String(state.allowFollowers));
    });
  }
  syncFollowerToggles();
  [allowFollowersToggle, profileAllowFollowersToggle].forEach((el) => {
    if (!el) return;
    el.addEventListener('click', () => {
      state.allowFollowers = !state.allowFollowers;
      syncFollowerToggles();
      try {
        localStorage.setItem('at_allow_followers', String(state.allowFollowers));
      } catch {
        // Ignore storage errors
      }
    });
  });

  // Modal de Perfil
  const profileModal = document.getElementById('profileModal');
  const openProfileModal = document.getElementById('openProfileModal');
  const closeProfileModal = document.getElementById('closeProfileModal');
  const cancelProfileModal = document.getElementById('cancelProfileModal');
  const saveProfileBtn = document.getElementById('saveProfileBtn');
  const profileGlobalZone = document.getElementById('profileGlobalZone');
  const profileStatus = document.getElementById('profileStatus');

  if (profileModal && openProfileModal) {
    const closeProf = () => profileModal.classList.remove('is-open');
    openProfileModal.addEventListener('click', () => {
      profileGlobalZone.value = localStorage.getItem('at_profile_global_zone') || '';
      profileStatus.textContent = '';
      syncFollowerToggles();
      profileModal.classList.add('is-open');
    });
    if (closeProfileModal) closeProfileModal.addEventListener('click', closeProf);
    if (cancelProfileModal) cancelProfileModal.addEventListener('click', closeProf);
    profileModal.addEventListener('click', (e) => {
      if (e.target === profileModal) closeProf();
    });

    if (saveProfileBtn) {
      saveProfileBtn.addEventListener('click', () => {
        const zone = sanitizeZoneText(profileGlobalZone.value || 'Puebla');
        try {
          localStorage.setItem('at_profile_global_zone', zone);
        } catch {
          // Ignore storage errors
        }
        profileStatus.textContent = `Perfil guardado · Dirección global: ${zone}`;
        profileStatus.className = 'radius-status is-ok';
      });
    }
  }

  // Botón Guardados en ☰
  const drawerSavedBtn = document.getElementById('drawerSavedBtn');
  const savedPanel = document.getElementById('panelSaved');
  if (drawerSavedBtn && savedPanel) {
    drawerSavedBtn.addEventListener('click', () => {
      savedPanel.hidden = !savedPanel.hidden;
    });
  }

  // 4 acciones del modal de detalle (Alerta, Enviar oferta, Compartir, Guardar)
  document.getElementById('actionAlertBtn').addEventListener('click', () => {
    if (state.activeItem?.handlers) state.activeItem.handlers.report();
    else setFeedback('Alerta registrada para revisión (plantilla).', true);
  });
  document.getElementById('actionOfferBtn').addEventListener('click', () => {
    if (state.activeItem?.handlers) state.activeItem.handlers.offer();
    else setFeedback('Oferta lista para enviarse al vendedor (plantilla).');
  });
  document.getElementById('actionShareBtn').addEventListener('click', () => {
    if (state.activeItem?.handlers) {
      state.activeItem.handlers.share();
      return;
    }
    if (navigator.clipboard && state.activeItem) {
      navigator.clipboard.writeText(`${window.location.origin}/marketplace.html#${state.activeItem.code}`).catch(() => {});
    }
    setFeedback('Enlace listo para compartir.');
  });
  actionSaveBtn.addEventListener('click', toggleSaveActiveItem);

  // Cerrar modal de detalle y galería
  document.getElementById('detailCloseBtn').addEventListener('click', closeItemDetail);
  detailBackdrop.addEventListener('click', (e) => {
    if (e.target === detailBackdrop) closeItemDetail();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (bigMapBackdrop?.classList.contains('is-open')) closeBigMapModal();
      else if (profileModal?.classList.contains('is-open')) profileModal.classList.remove('is-open');
      else if (marketDrawerMenu?.classList.contains('is-open')) toggleMarketMenu(false);
      else if (detailBackdrop.classList.contains('is-open')) closeItemDetail();
    }
  });
  detailThumbs.forEach((thumb) => {
    thumb.addEventListener('click', () => {
      selectThumb(thumb);
      showView([...detailThumbs].indexOf(thumb));
    });
  });

  // Enlazar tarjetas de Tienda hacia página dedicada producto.html
  document.querySelectorAll('.product-card').forEach((card, index) => {
    const codeText = (card.querySelector('.product-code')?.textContent || 'Cód. AT-XX-00').replace(/^Cód\.\s*/i, '');
    const priceText = card.querySelector('.product-price')?.textContent || '$0.00';
    const titleText = `Plantilla producto ${index + 1}`;
    const goToProduct = () => {
      const qs = new URLSearchParams({ code: codeText, title: titleText, price: priceText });
      window.location.href = `/producto.html?${qs.toString()}`;
    };

    card.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      goToProduct();
    });

    card.querySelectorAll('.btn').forEach((btn) => {
      const label = (btn.textContent || '').trim().toLowerCase();
      if (label === 'ver') {
        btn.addEventListener('click', goToProduct);
      } else if (label === 'agregar') {
        btn.addEventListener('click', () => {
          const counter = document.getElementById('cartCounter');
          if (counter) {
            counter.textContent = String((Number(counter.textContent) || 0) + 1);
          }
        });
      }
    });
  });

  // API para market.js (las tarjetas de Marketplace se pintan allá).
  window.AnimalTratDetail = {
    open: openItemDetail,
    radius: () => state.radiusKm,
    setRadius: syncRadiusUI,
    saved: () => [...state.savedCodes],
    closeMenu: () => toggleMarketMenu(false),
    feedback: setFeedback
  };
})();
