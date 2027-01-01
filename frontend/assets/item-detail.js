(() => {
  const ALLOWED_RADII = [5, 15, 30, 60, 100];
  const MODE = document.body.dataset.pageMode === 'marketplace' ? 'marketplace' : 'tienda';

  function sanitizeRadius(raw) {
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0) return 30;
    const clamped = Math.min(100, Math.max(5, Math.round(num)));
    return ALLOWED_RADII.reduce((prev, curr) =>
      Math.abs(curr - clamped) < Math.abs(prev - clamped) ? curr : prev
    );
  }

  function sanitizeZoneText(raw) {
    const cleaned = String(raw || '').trim().replace(/[^\p{L}\p{N}\s,.-]/gu, '').slice(0, 60);
    return cleaned || 'San Pedro Cholula';
  }

  function readSavedCodes() {
    try {
      const parsed = JSON.parse(localStorage.getItem('at_saved_ads') || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  const state = {
    radiusKm: sanitizeRadius(localStorage.getItem('at_radius_km') || 30),
    zoneLabel: sanitizeZoneText(localStorage.getItem('at_zone_label') || 'San Pedro Cholula'),
    usingGeoApprox: false,
    sortBy: 'nearest',
    savedCodes: readSavedCodes(),
    activeItem: null
  };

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
          <span class="mono-badge" id="detailModeBadge">DETALLE</span>

          <div class="detail-topbar-actions">
            <button
              type="button"
              class="detail-menu-btn"
              id="detailMenuBtn"
              aria-label="Abrir menú de Marketplace"
              aria-expanded="false"
              aria-controls="detailDrawerMenu"
            >☰</button>
            <button type="button" class="detail-close" id="detailCloseBtn" aria-label="Cerrar detalle">Cerrar</button>
          </div>

          <div class="detail-drawer-menu" id="detailDrawerMenu" role="menu" aria-label="Opciones de Marketplace">
            <div class="drawer-section">
              <span class="drawer-section-title">Ubicación y radio</span>
              <div class="radius-pills" id="drawerRadiusPills">
                ${ALLOWED_RADII.map((km) => `<button type="button" class="radius-pill" data-km="${km}">${km} km</button>`).join('')}
              </div>
              <input
                type="text"
                id="drawerZoneInput"
                class="radius-input"
                placeholder="Municipio, zona o CP"
                maxlength="60"
                autocomplete="postal-code"
                aria-label="Zona manual o municipio"
              >
              <div class="radius-actions">
                <button type="button" class="btn" id="drawerGeoBtn">Usar GPS</button>
                <button type="button" class="btn btn-solid" id="drawerApplyZoneBtn">Aplicar</button>
              </div>
              <div class="radius-status" id="drawerZoneStatus" aria-live="polite"></div>
            </div>

            <div class="drawer-section">
              <button type="button" class="drawer-item" id="drawerPublishBtn">
                <span>Publicar anuncio</span>
                <span class="mono-badge">+</span>
              </button>
              <button type="button" class="drawer-item" id="drawerSavedBtn">
                <span id="drawerSavedLabel">Guardados</span>
                <span class="mono-badge tabular" id="drawerSavedCount">0</span>
              </button>
            </div>

            <div class="drawer-section">
              <span class="drawer-section-title">Ordenar</span>
              <div class="drawer-sort-row" id="drawerSortRow">
                <button type="button" class="drawer-sort-btn is-active" data-sort="nearest">Más cercanos</button>
                <button type="button" class="drawer-sort-btn" data-sort="price">Menor precio</button>
                <button type="button" class="drawer-sort-btn" data-sort="recent">Más recientes</button>
              </div>
            </div>

            <div class="drawer-section">
              <button type="button" class="drawer-item drawer-report-btn" id="drawerReportBtn">
                <span>Reportar anuncio</span>
                <span aria-hidden="true">!</span>
              </button>
            </div>
          </div>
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

            <h2 class="detail-title" id="detailItemTitle">Plantilla de artículo</h2>

            <div class="detail-code-row">
              <span class="mono-badge" id="detailItemCode">Cód. AT-MK-02</span>
              <span class="mono-badge mono-badge--oak" id="detailStatusBadge">DISPONIBLE</span>
            </div>

            <div class="detail-zone-box">
              <div class="detail-zone-info">
                <span class="detail-zone-label">Zona</span>
                <span class="detail-zone-value" id="detailZoneDistance">~12 km aprox. · San Pedro Cholula</span>
                <span class="detail-zone-note" id="detailZoneNote">Referencia general por municipio (sin dirección exacta).</span>
              </div>
            </div>

            <button type="button" class="detail-cta" id="detailPrimaryCta">Contactar</button>
            <div class="detail-cta-feedback" id="detailCtaFeedback" aria-live="polite"></div>

            <div class="detail-section-card">
              <span class="detail-section-label">Descripción</span>
              <p class="detail-desc-text" id="detailItemDesc">Plantilla de anuncio entre productores. Revisa zona aproximada y condiciones antes de contactar.</p>
            </div>

            <div class="detail-vendor-card">
              <span class="detail-vendor-avatar" id="detailVendorAvatar" aria-hidden="true">M</span>
              <div class="detail-vendor-meta">
                <span class="detail-vendor-name" id="detailVendorName">Productor verificado (plantilla)</span>
                <span class="detail-vendor-sub" id="detailVendorSub">Cobertura regional · Referencia general</span>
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

  const detailMenuBtn = document.getElementById('detailMenuBtn');
  const detailDrawerMenu = document.getElementById('detailDrawerMenu');
  const drawerRadiusPills = document.querySelectorAll('#drawerRadiusPills .radius-pill');
  const drawerZoneInput = document.getElementById('drawerZoneInput');
  const drawerZoneStatus = document.getElementById('drawerZoneStatus');
  const drawerSavedCount = document.getElementById('drawerSavedCount');
  const drawerSavedLabel = document.getElementById('drawerSavedLabel');
  const drawerSortBtns = document.querySelectorAll('#drawerSortRow .drawer-sort-btn');

  const detailMainFrame = document.getElementById('detailMainFrame');
  const detailThumbs = document.querySelectorAll('#detailThumbs .detail-thumb');
  const detailModeBadge = document.getElementById('detailModeBadge');
  const detailItemPrice = document.getElementById('detailItemPrice');
  const detailItemTitle = document.getElementById('detailItemTitle');
  const detailItemCode = document.getElementById('detailItemCode');
  const detailZoneDistance = document.getElementById('detailZoneDistance');
  const detailZoneNote = document.getElementById('detailZoneNote');
  const detailPrimaryCta = document.getElementById('detailPrimaryCta');
  const detailCtaFeedback = document.getElementById('detailCtaFeedback');
  const detailItemDesc = document.getElementById('detailItemDesc');
  const detailVendorAvatar = document.getElementById('detailVendorAvatar');
  const detailVendorName = document.getElementById('detailVendorName');
  const detailVendorSub = document.getElementById('detailVendorSub');
  const detailNearbyRadiusBadge = document.getElementById('detailNearbyRadiusBadge');
  const detailNearbyStrip = document.getElementById('detailNearbyStrip');

  function toggleDrawer(forceOpen) {
    const nextOpen = typeof forceOpen === 'boolean'
      ? forceOpen
      : !detailDrawerMenu.classList.contains('is-open');
    detailDrawerMenu.classList.toggle('is-open', nextOpen);
    detailMenuBtn.setAttribute('aria-expanded', String(nextOpen));
    if (nextOpen) {
      drawerZoneInput.value = state.zoneLabel;
      syncRadiusPills(state.radiusKm);
      syncSavedUI();
    }
  }

  function syncRadiusPills(km) {
    drawerRadiusPills.forEach((pill) => {
      pill.classList.toggle('is-active', Number(pill.dataset.km) === km);
    });
  }

  function syncSavedUI() {
    drawerSavedCount.textContent = String(state.savedCodes.length);
    const activeCode = state.activeItem ? state.activeItem.code : '';
    const isSaved = activeCode && state.savedCodes.includes(activeCode);
    drawerSavedLabel.textContent = isSaved ? 'Guardados (actual guardado)' : 'Guardados';
  }

  function updateZoneDisplay() {
    const itemKm = state.activeItem ? Math.min(state.activeItem.approxKm, state.radiusKm) : 12;
    detailZoneDistance.textContent = `~${itemKm} km aprox. · ${state.zoneLabel}`;
    detailZoneNote.textContent = state.usingGeoApprox
      ? 'Ubicación aproximada del navegador (sin coordenadas ni dirección exacta).'
      : 'Referencia general por municipio (sin dirección exacta).';
    detailNearbyRadiusBadge.textContent = `RADIO ${state.radiusKm} km`;
  }

  function parsePriceNumber(priceStr) {
    const num = Number(String(priceStr || '').replace(/[^0-9.]/g, ''));
    return Number.isFinite(num) ? num : 0;
  }

  function sortItems(items) {
    const copy = [...items];
    if (state.sortBy === 'price') {
      copy.sort((a, b) => parsePriceNumber(a.price) - parsePriceNumber(b.price));
    } else if (state.sortBy === 'recent') {
      copy.reverse();
    } else {
      copy.sort((a, b) => a.approxKm - b.approxKm);
    }
    return copy;
  }

  async function loadNearbyItems() {
    const safeRadius = sanitizeRadius(state.radiusKm);
    const safeZone = sanitizeZoneText(state.zoneLabel);
    detailNearbyStrip.innerHTML = '';

    try {
      const res = await fetch(`/api/nearby?radius=${encodeURIComponent(safeRadius)}&zone=${encodeURIComponent(safeZone)}`);
      if (!res.ok) throw new Error('nearby unavailable');
      const data = await res.json();
      const items = sortItems(Array.isArray(data.items) ? data.items : []);

      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'nearby-card';
        empty.style.gridColumn = '1 / -1';
        empty.innerHTML = '<span class="nearby-card-meta">Sin plantillas en este radio. Ajusta km desde el menú ☰.</span>';
        detailNearbyStrip.appendChild(empty);
        return;
      }

      items.forEach((item) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'nearby-card';
        btn.innerHTML = `
          <div class="nearby-card-media">4:3</div>
          <span class="nearby-card-title">${item.title}</span>
          <span class="nearby-card-meta">Cód. ${item.code} · ${item.distanceLabel}</span>
          <span class="nearby-card-meta">${item.price} IVA incl.</span>
        `;
        btn.addEventListener('click', () => {
          openItemDetail({
            code: item.code,
            title: item.title,
            price: item.price,
            approxKm: item.approxKm,
            zone: item.zone,
            mode: MODE
          });
        });
        detailNearbyStrip.appendChild(btn);
      });
    } catch {
      const fallback = document.createElement('div');
      fallback.className = 'nearby-card';
      fallback.style.gridColumn = '1 / -1';
      fallback.innerHTML = '<span class="nearby-card-meta">Vista previa local de cercanía por zona general.</span>';
      detailNearbyStrip.appendChild(fallback);
    }
  }

  function applyZoneAndRadius(km, zoneText, fromGeo) {
    state.radiusKm = sanitizeRadius(km);
    state.zoneLabel = sanitizeZoneText(zoneText);
    state.usingGeoApprox = Boolean(fromGeo);
    try {
      localStorage.setItem('at_radius_km', String(state.radiusKm));
      localStorage.setItem('at_zone_label', state.zoneLabel);
    } catch {
      // Ignore storage errors
    }
    syncRadiusPills(state.radiusKm);
    updateZoneDisplay();
    loadNearbyItems();
  }

  function openItemDetail(item) {
    state.activeItem = {
      code: item.code || 'AT-MK-02',
      title: item.title || 'Plantilla de anuncio',
      price: item.price || '$0.00',
      approxKm: sanitizeRadius(item.approxKm || 12),
      zone: sanitizeZoneText(item.zone || state.zoneLabel),
      mode: item.mode || MODE
    };

    const isMarket = state.activeItem.mode === 'marketplace';
    detailModeBadge.textContent = isMarket ? 'MARKETPLACE' : 'TIENDA';
    detailItemPrice.textContent = state.activeItem.price;
    detailItemTitle.textContent = state.activeItem.title;
    detailItemCode.textContent = `Cód. ${state.activeItem.code}`;
    detailPrimaryCta.textContent = isMarket ? 'Contactar' : 'Agregar al 🛒';
    detailCtaFeedback.textContent = '';

    detailItemDesc.textContent = isMarket
      ? 'Plantilla de anuncio entre productores. Revisa zona aproximada y condiciones antes de contactar.'
      : 'Plantilla técnica de catálogo web. Espacio reservado para medidas, material y entrega sobre pedido.';

    detailVendorAvatar.textContent = isMarket ? 'M' : 'G';
    detailVendorName.textContent = isMarket ? 'Productor verificado (plantilla)' : 'AnimalTrat+ · Catálogo base';
    detailVendorSub.textContent = `Zona general: ${state.zoneLabel} · sin domicilio público`;

    detailThumbs.forEach((t, idx) => t.classList.toggle('is-active', idx === 0));
    detailMainFrame.textContent = 'VISTA 1 · 4:3';
    drawerZoneStatus.textContent = '';
    drawerZoneStatus.className = 'radius-status';

    toggleDrawer(false);
    syncSavedUI();
    updateZoneDisplay();
    loadNearbyItems();
    detailBackdrop.classList.add('is-open');
  }

  function closeItemDetail() {
    toggleDrawer(false);
    detailBackdrop.classList.remove('is-open');
  }

  detailMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleDrawer();
  });

  document.getElementById('detailCloseBtn').addEventListener('click', closeItemDetail);

  detailBackdrop.addEventListener('click', (e) => {
    if (e.target === detailBackdrop) {
      closeItemDetail();
      return;
    }
    if (
      detailDrawerMenu.classList.contains('is-open') &&
      !detailDrawerMenu.contains(e.target) &&
      !detailMenuBtn.contains(e.target)
    ) {
      toggleDrawer(false);
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (detailDrawerMenu.classList.contains('is-open')) {
        toggleDrawer(false);
      } else if (detailBackdrop.classList.contains('is-open')) {
        closeItemDetail();
      }
    }
  });

  drawerRadiusPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const safeKm = sanitizeRadius(pill.dataset.km);
      const zone = sanitizeZoneText(drawerZoneInput.value || state.zoneLabel);
      applyZoneAndRadius(safeKm, zone, state.usingGeoApprox);
      drawerZoneStatus.textContent = `Radio actualizado: ${safeKm} km aprox.`;
      drawerZoneStatus.className = 'radius-status is-ok';
    });
  });

  document.getElementById('drawerApplyZoneBtn').addEventListener('click', () => {
    const activePill = document.querySelector('#drawerRadiusPills .radius-pill.is-active');
    const chosenKm = activePill ? sanitizeRadius(activePill.dataset.km) : state.radiusKm;
    const manualZone = sanitizeZoneText(drawerZoneInput.value || state.zoneLabel);
    applyZoneAndRadius(chosenKm, manualZone, false);
    drawerZoneStatus.textContent = `Zona aplicada: ${manualZone} (${chosenKm} km aprox.).`;
    drawerZoneStatus.className = 'radius-status is-ok';
  });

  document.getElementById('drawerGeoBtn').addEventListener('click', () => {
    if (!navigator.geolocation) {
      drawerZoneStatus.textContent = 'Ubicación no disponible. Escribe tu zona o municipio manual.';
      drawerZoneStatus.className = 'radius-status is-alert';
      drawerZoneInput.focus();
      return;
    }
    drawerZoneStatus.textContent = 'Solicitando permiso de ubicación...';
    drawerZoneStatus.className = 'radius-status';
    navigator.geolocation.getCurrentPosition(
      () => {
        const activePill = document.querySelector('#drawerRadiusPills .radius-pill.is-active');
        const chosenKm = activePill ? sanitizeRadius(activePill.dataset.km) : state.radiusKm;
        const zone = sanitizeZoneText(drawerZoneInput.value || state.zoneLabel);
        applyZoneAndRadius(chosenKm, zone, true);
        drawerZoneStatus.textContent = 'Ubicación aproximada aplicada (sin coordenadas exactas).';
        drawerZoneStatus.className = 'radius-status is-ok';
      },
      () => {
        drawerZoneStatus.textContent = 'Permiso denegado. Usa tu municipio o CP manual sin bloqueo.';
        drawerZoneStatus.className = 'radius-status is-alert';
        drawerZoneInput.focus();
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 300000 }
    );
  });

  document.getElementById('drawerPublishBtn').addEventListener('click', () => {
    closeItemDetail();
    const publishModal = document.getElementById('publishModal');
    if (publishModal) {
      publishModal.classList.add('is-open');
    } else {
      window.location.href = '/marketplace.html';
    }
  });

  document.getElementById('drawerSavedBtn').addEventListener('click', () => {
    if (!state.activeItem) return;
    const code = state.activeItem.code;
    const idx = state.savedCodes.indexOf(code);
    if (idx >= 0) {
      state.savedCodes.splice(idx, 1);
      detailCtaFeedback.textContent = `Quitado de Guardados · Cód. ${code}`;
    } else {
      state.savedCodes.push(code);
      detailCtaFeedback.textContent = `Guardado · Cód. ${code}`;
    }
    try {
      localStorage.setItem('at_saved_ads', JSON.stringify(state.savedCodes));
    } catch {
      // Ignore storage errors
    }
    syncSavedUI();
  });

  drawerSortBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      drawerSortBtns.forEach((b) => b.classList.remove('is-active'));
      btn.classList.add('is-active');
      state.sortBy = btn.dataset.sort || 'nearest';
      loadNearbyItems();
    });
  });

  document.getElementById('drawerReportBtn').addEventListener('click', () => {
    toggleDrawer(false);
    detailCtaFeedback.style.color = 'var(--cost-alert)';
    detailCtaFeedback.textContent = 'Reporte registrado como plantilla (sin envío real todavía).';
    setTimeout(() => {
      detailCtaFeedback.style.color = '';
    }, 3500);
  });

  detailThumbs.forEach((thumb) => {
    thumb.addEventListener('click', () => {
      detailThumbs.forEach((t) => t.classList.remove('is-active'));
      thumb.classList.add('is-active');
      detailMainFrame.textContent = thumb.dataset.view || 'VISTA · 4:3';
    });
  });

  detailPrimaryCta.addEventListener('click', () => {
    if (state.activeItem && state.activeItem.mode === 'marketplace') {
      detailCtaFeedback.textContent = 'Canal de contacto en preparación (plantilla web).';
      return;
    }
    const counter = document.getElementById('cartCounter');
    if (counter) {
      counter.textContent = String((Number(counter.textContent) || 0) + 1);
    }
    detailCtaFeedback.textContent = `Agregado al 🛒 (${state.activeItem ? `Cód. ${state.activeItem.code}` : 'ítems'}).`;
  });

  // Sincroniza selector de municipio de sub-barra en Tienda
  const coverageSelect = document.getElementById('coverageZone');
  if (coverageSelect) {
    coverageSelect.addEventListener('change', () => {
      const selectedOption = coverageSelect.options[coverageSelect.selectedIndex];
      const label = selectedOption ? selectedOption.textContent : 'San Pedro Cholula';
      applyZoneAndRadius(state.radiusKm, label, false);
    });
  }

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

  // Enlazar tarjetas de Marketplace hacia el modal rápido con menú ☰
  document.querySelectorAll('.market-card').forEach((card, index) => {
    const priceText = card.querySelector('.mono')?.textContent || '$0.00';
    const num = String(index + 1).padStart(2, '0');
    const item = {
      code: `AT-MK-${num}`,
      title: `Anuncio plantilla ${index + 1}`,
      price: priceText,
      approxKm: 6 + (index % 5) * 9,
      mode: 'marketplace'
    };

    card.addEventListener('click', () => openItemDetail(item));
  });
})();
