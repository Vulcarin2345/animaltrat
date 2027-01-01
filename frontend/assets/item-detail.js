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

  const state = {
    radiusKm: sanitizeRadius(localStorage.getItem('at_radius_km') || 30),
    zoneLabel: sanitizeZoneText(localStorage.getItem('at_zone_label') || 'San Pedro Cholula'),
    usingGeoApprox: false,
    activeItem: null
  };

  function buildModals() {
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

            <h2 class="detail-title" id="detailItemTitle">Plantilla de artículo</h2>

            <div class="detail-code-row">
              <span class="mono-badge" id="detailItemCode">Cód. AT-XX-00</span>
              <span class="mono-badge mono-badge--oak" id="detailStatusBadge">DISPONIBLE</span>
            </div>

            <div class="detail-zone-box">
              <div class="detail-zone-info">
                <span class="detail-zone-label">Zona</span>
                <span class="detail-zone-value" id="detailZoneDistance">~12 km aprox. · San Pedro Cholula</span>
                <span class="detail-zone-note" id="detailZoneNote">Referencia general por municipio (sin dirección exacta).</span>
              </div>
              <button type="button" class="btn" id="openRadiusBtn">Cambiar radio</button>
            </div>

            <button type="button" class="detail-cta" id="detailPrimaryCta">Agregar al 🛒</button>
            <div class="detail-cta-feedback" id="detailCtaFeedback" aria-live="polite"></div>

            <div class="detail-section-card">
              <span class="detail-section-label">Descripción</span>
              <p class="detail-desc-text" id="detailItemDesc">Espacio reservado para descripción técnica, medidas y condiciones de entrega sobre pedido.</p>
            </div>

            <div class="detail-vendor-card">
              <span class="detail-vendor-avatar" id="detailVendorAvatar" aria-hidden="true">G</span>
              <div class="detail-vendor-meta">
                <span class="detail-vendor-name" id="detailVendorName">Origen / Vendedor</span>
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

    const radiusBackdrop = document.createElement('div');
    radiusBackdrop.className = 'radius-backdrop';
    radiusBackdrop.id = 'radiusModalBackdrop';
    radiusBackdrop.setAttribute('role', 'dialog');
    radiusBackdrop.setAttribute('aria-modal', 'true');
    radiusBackdrop.setAttribute('aria-labelledby', 'radiusModalTitle');

    radiusBackdrop.innerHTML = `
      <div class="radius-dialog">
        <div class="detail-topbar">
          <span class="mono-badge" id="radiusModalTitle">UBICACIÓN Y RADIO</span>
          <button type="button" class="detail-close" id="radiusCloseBtn" aria-label="Cerrar ubicación y radio">Cerrar</button>
        </div>

        <div style="display: flex; flex-direction: column; gap: 8px;">
          <span class="detail-section-label">Radio de búsqueda (km)</span>
          <div class="radius-pills" id="radiusPills">
            ${ALLOWED_RADII.map((km) => `<button type="button" class="radius-pill" data-km="${km}">${km} km</button>`).join('')}
          </div>
        </div>

        <div style="display: flex; flex-direction: column; gap: 8px;">
          <label for="manualZoneInput" class="detail-section-label">Zona manual / municipio o CP</label>
          <input type="text" id="manualZoneInput" class="radius-input" placeholder="Ej. San Pedro Cholula o 72760" maxlength="60" autocomplete="postal-code">
        </div>

        <div class="radius-actions">
          <button type="button" class="btn" id="useGeoBtn">Usar mi ubicación</button>
          <button type="button" class="btn btn-solid" id="saveRadiusBtn">Aplicar</button>
        </div>

        <div class="radius-status" id="radiusStatus" aria-live="polite"></div>

        <p class="radius-privacy-note">Por privacidad, nunca mostramos coordenadas exactas ni domicilio. Todas las distancias se calculan de forma aproximada.</p>
      </div>
    `;

    document.body.appendChild(detailBackdrop);
    document.body.appendChild(radiusBackdrop);
    return { detailBackdrop, radiusBackdrop };
  }

  const { detailBackdrop, radiusBackdrop } = buildModals();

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

  const radiusPills = document.querySelectorAll('#radiusPills .radius-pill');
  const manualZoneInput = document.getElementById('manualZoneInput');
  const radiusStatus = document.getElementById('radiusStatus');

  function syncRadiusPills(km) {
    radiusPills.forEach((pill) => {
      pill.classList.toggle('is-active', Number(pill.dataset.km) === km);
    });
  }

  function updateZoneDisplay() {
    const itemKm = state.activeItem ? Math.min(state.activeItem.approxKm, state.radiusKm) : 12;
    const distanceText = `~${itemKm} km aprox. · ${state.zoneLabel}`;
    detailZoneDistance.textContent = distanceText;
    detailZoneNote.textContent = state.usingGeoApprox
      ? 'Ubicación aproximada del navegador (coordenadas exactas ocultas).'
      : 'Referencia general por zona manual o municipio (sin dirección exacta).';
    detailNearbyRadiusBadge.textContent = `RADIO ${state.radiusKm} km`;
  }

  async function loadNearbyItems() {
    const safeRadius = sanitizeRadius(state.radiusKm);
    const safeZone = sanitizeZoneText(state.zoneLabel);
    detailNearbyStrip.innerHTML = '';

    try {
      const res = await fetch(`/api/nearby?radius=${encodeURIComponent(safeRadius)}&zone=${encodeURIComponent(safeZone)}`);
      if (!res.ok) throw new Error('nearby unavailable');
      const data = await res.json();
      const items = Array.isArray(data.items) ? data.items : [];

      if (!items.length) {
        const empty = document.createElement('div');
        empty.className = 'nearby-card';
        empty.style.gridColumn = '1 / -1';
        empty.innerHTML = '<span class="nearby-card-meta">Sin plantillas en este radio. Prueba ampliar km en Cambiar radio.</span>';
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

  function openItemDetail(item) {
    state.activeItem = {
      code: item.code || 'AT-XX-00',
      title: item.title || 'Plantilla de artículo',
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

    updateZoneDisplay();
    loadNearbyItems();
    detailBackdrop.classList.add('is-open');
  }

  function closeItemDetail() {
    detailBackdrop.classList.remove('is-open');
  }

  function openRadiusModal() {
    manualZoneInput.value = state.zoneLabel;
    radiusStatus.textContent = '';
    radiusStatus.className = 'radius-status';
    syncRadiusPills(state.radiusKm);
    radiusBackdrop.classList.add('is-open');
  }

  function closeRadiusModal() {
    radiusBackdrop.classList.remove('is-open');
  }

  function applyZoneAndRadius(km, zoneText, fromGeo) {
    state.radiusKm = sanitizeRadius(km);
    state.zoneLabel = sanitizeZoneText(zoneText);
    state.usingGeoApprox = Boolean(fromGeo);
    try {
      localStorage.setItem('at_radius_km', String(state.radiusKm));
      localStorage.setItem('at_zone_label', state.zoneLabel);
    } catch {
      // Ignore storage errors in private contexts
    }
    updateZoneDisplay();
    loadNearbyItems();
  }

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
      const next = Math.max(0, Number(counter.textContent) || 0) + 1;
      counter.textContent = String(next);
    }
    detailCtaFeedback.textContent = `Agregado al 🛒 (${state.activeItem ? `Cód. ${state.activeItem.code}` : 'ítems'}).`;
  });

  document.getElementById('detailCloseBtn').addEventListener('click', closeItemDetail);
  document.getElementById('openRadiusBtn').addEventListener('click', openRadiusModal);
  document.getElementById('radiusCloseBtn').addEventListener('click', closeRadiusModal);

  detailBackdrop.addEventListener('click', (e) => {
    if (e.target === detailBackdrop) closeItemDetail();
  });

  radiusBackdrop.addEventListener('click', (e) => {
    if (e.target === radiusBackdrop) closeRadiusModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (radiusBackdrop.classList.contains('is-open')) {
        closeRadiusModal();
      } else if (detailBackdrop.classList.contains('is-open')) {
        closeItemDetail();
      }
    }
  });

  radiusPills.forEach((pill) => {
    pill.addEventListener('click', () => {
      const safeKm = sanitizeRadius(pill.dataset.km);
      syncRadiusPills(safeKm);
      radiusStatus.textContent = `Radio seleccionado: ${safeKm} km aprox.`;
      radiusStatus.className = 'radius-status';
    });
  });

  document.getElementById('saveRadiusBtn').addEventListener('click', () => {
    const activePill = document.querySelector('#radiusPills .radius-pill.is-active');
    const chosenKm = activePill ? sanitizeRadius(activePill.dataset.km) : state.radiusKm;
    const manualZone = sanitizeZoneText(manualZoneInput.value || state.zoneLabel);
    applyZoneAndRadius(chosenKm, manualZone, false);
    radiusStatus.textContent = `Zona aplicada: ${manualZone} (${chosenKm} km aprox.).`;
    radiusStatus.className = 'radius-status is-ok';
    setTimeout(closeRadiusModal, 350);
  });

  document.getElementById('useGeoBtn').addEventListener('click', () => {
    if (!navigator.geolocation) {
      radiusStatus.textContent = 'Tu navegador no permite ubicación automática. Usa la zona manual.';
      radiusStatus.className = 'radius-status is-alert';
      manualZoneInput.focus();
      return;
    }

    radiusStatus.textContent = 'Solicitando permiso de ubicación...';
    radiusStatus.className = 'radius-status';

    navigator.geolocation.getCurrentPosition(
      () => {
        const activePill = document.querySelector('#radiusPills .radius-pill.is-active');
        const chosenKm = activePill ? sanitizeRadius(activePill.dataset.km) : state.radiusKm;
        const zone = sanitizeZoneText(manualZoneInput.value || state.zoneLabel || 'Zona detectada');
        applyZoneAndRadius(chosenKm, zone, true);
        radiusStatus.textContent = `Ubicación aplicada en forma aproximada (sin mostrar coordenadas).`;
        radiusStatus.className = 'radius-status is-ok';
      },
      () => {
        radiusStatus.textContent = 'Permiso denegado o no disponible. Continúa con tu zona manual o CP sin bloqueo.';
        radiusStatus.className = 'radius-status is-alert';
        manualZoneInput.focus();
      },
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 300000 }
    );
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

  // Enlazar tarjetas de Marketplace
  document.querySelectorAll('.market-card').forEach((card, index) => {
    const priceText = card.querySelector('.mono')?.textContent || '$0.00';
    const item = {
      code: `AT-MK-0${index + 1}`,
      title: `Anuncio plantilla ${index + 1}`,
      price: priceText,
      approxKm: 6 + (index % 5) * 9,
      mode: 'marketplace'
    };

    card.addEventListener('click', () => openItemDetail(item));
  });
})();
