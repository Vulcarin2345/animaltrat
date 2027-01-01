// Publicación de anuncios, video de ganado y verificación de vendedor (maqueta sin servidor).
// Las imágenes de la INE nunca se guardan: solo la bandera de que se adjuntaron.
(() => {
  const MIN_SECONDS = 59.5;
  const MAX_SECONDS = 90.9;
  const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

  const $ = (id) => document.getElementById(id);

  function store(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Sin almacenamiento disponible
    }
  }

  function read(key) {
    try {
      return localStorage.getItem(key) || '';
    } catch {
      return '';
    }
  }

  const STATUSES = ['sin_verificar', 'en_revision', 'verificado', 'rechazado', 'suspendido'];
  const seller = {
    status: STATUSES.includes(read('at_seller_status')) ? read('at_seller_status') : 'sin_verificar',
    selfie: read('at_seller_selfie').startsWith('data:image/') ? read('at_seller_selfie') : '',
    ine: read('at_seller_ine_attached') === 'true'
  };

  const STATUS_COPY = {
    sin_verificar: ['SIN VERIFICAR', 'Verifica tu perfil para vender ganado. Es rápido: tu selfie y tu INE.'],
    en_revision: ['EN REVISIÓN', 'Estamos revisando tus datos, te avisamos en menos de 48 h.'],
    verificado: ['VENDEDOR VERIFICADO', 'Tu identidad está confirmada. ¡Ya puedes vender ganado!'],
    rechazado: ['NECESITA CORRECCIÓN', 'No pudimos confirmar tu identidad, quizá la foto salió borrosa. Con gusto puedes intentarlo otra vez.'],
    suspendido: ['SUSPENDIDO', 'Tu perfil de venta está suspendido por ahora. Escríbenos para revisarlo juntos.']
  };

  function statusText() {
    if (seller.status === 'verificado' && !seller.ine) {
      return 'Tu perfil está verificado, pero para vender ganado falta tu INE.';
    }
    return STATUS_COPY[seller.status][1];
  }

  function canSellLivestock() {
    return seller.status === 'verificado' && seller.ine && Boolean(seller.selfie);
  }

  window.AnimalTratSeller = {
    get() {
      return {
        status: seller.status,
        selfie: seller.selfie,
        zone: read('at_profile_global_zone') || 'Puebla',
        since: read('at_seller_since') || String(new Date().getFullYear())
      };
    }
  };

  function setStatusLine(el, text, kind = '') {
    el.textContent = text;
    el.className = `radius-status${kind ? ` is-${kind}` : ''}`;
  }

  function imageElement(src, alt) {
    const img = document.createElement('img');
    img.decoding = 'async';
    img.alt = alt;
    img.src = src;
    return img;
  }

  // Reduce la imagen (selfie a 320 px) y de paso quita metadatos como el GPS.
  function shrinkImage(file, max = 320) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('imagen'));
      };
      img.src = url;
    });
  }

  function renderAvatar(el, fallback) {
    if (seller.selfie) el.replaceChildren(imageElement(seller.selfie, 'Tu selfie'));
    else el.textContent = fallback;
  }

  async function saveSelfie(file, statusEl) {
    if (!file) return;
    try {
      seller.selfie = await shrinkImage(file);
    } catch {
      setStatusLine(statusEl, 'No pudimos abrir esa foto. Prueba con otra, por favor.', 'alert');
      return;
    }
    store('at_seller_selfie', seller.selfie);
    setStatusLine(statusEl, '¡Qué bien sales! Foto lista.', 'ok');
    refresh();
  }

  function pickWith(buttonId, inputId) {
    $(buttonId).addEventListener('click', () => $(inputId).click());
  }

  /* ---------- Publicar ---------- */
  const publishModal = $('publishModal');
  const form = $('publishForm');
  const category = $('pubCategory');
  const submit = $('publishSubmit');
  const videoInput = $('pubVideoInput');
  const preview = $('pubVideoPreview');
  const videoStatus = $('videoStatus');
  const videoOrientation = $('videoOrientation');
  const checks = [...document.querySelectorAll('.video-check')];
  const photoInputs = [...document.querySelectorAll('.photo-input')];
  const photoUrls = [];

  let videoUrl = '';
  let videoOk = false;
  let videoToken = 0;

  const currentType = () => form.elements.pubType.value;

  function missingItems() {
    const missing = [];
    if (!$('pubTitle').value.trim()) missing.push('título');
    if (!category.value) missing.push('categoría o especie');
    if (!(Number($('pubPrice').value) > 0)) missing.push('precio');
    if (!$('pubZone').value.trim()) missing.push('municipio');
    if (!photoInputs[0].files.length) missing.push('foto principal');
    if (currentType() === 'ganado') {
      if (!canSellLivestock()) missing.push('perfil verificado');
      if (!videoOk) missing.push('video de 1:00 a 1:30');
      if (!checks.every((c) => c.checked)) missing.push('marcar la lista del video');
    }
    if (seller.status === 'suspendido') missing.push('perfil activo');
    return missing;
  }

  function updatePublishState() {
    const missing = missingItems();
    submit.disabled = missing.length > 0;
    setStatusLine($('publishStatus'), missing.length ? `Te falta: ${missing.join(', ')}.` : '¡Todo listo para publicar!', missing.length ? '' : 'ok');
  }

  function updateType() {
    const livestock = currentType() === 'ganado';
    $('pubVideoBlock').hidden = !livestock;
    $('pubConditionField').hidden = livestock;
    const card = $('pubSellerCard');
    card.hidden = !(seller.status === 'suspendido' || (livestock && !canSellLivestock()));
    $('pubSellerText').textContent = statusText();
    $('pubVerifyBtn').hidden = seller.status === 'suspendido';
    $('pubVerifyBtn').textContent = seller.status === 'rechazado' ? 'Volver a intentar' : 'Verificar mi perfil de vendedor';
    updatePublishState();
  }

  const clock = (seconds) => {
    const whole = Math.floor(seconds >= MIN_SECONDS && seconds < 60 ? 60 : seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
  };

  function drawDuration(seconds) {
    const scale = Math.max(120, seconds || 0);
    const zone = $('durationZone');
    zone.style.left = `${(60 / scale) * 100}%`;
    zone.style.width = `${(30 / scale) * 100}%`;
    const marker = $('durationMarker');
    marker.hidden = !seconds;
    if (seconds) {
      marker.style.left = `${Math.min(100, (seconds / scale) * 100)}%`;
      marker.classList.toggle('is-ok', seconds >= MIN_SECONDS && seconds <= MAX_SECONDS);
    }
    $('durationValue').textContent = seconds ? clock(seconds) : '—';
  }

  function probeVideo(url) {
    return new Promise((resolve, reject) => {
      const probe = document.createElement('video');
      probe.preload = 'metadata';
      probe.muted = true;
      let timer = 0;
      const finish = (result) => {
        clearTimeout(timer);
        probe.onloadedmetadata = probe.ondurationchange = probe.onerror = null;
        probe.removeAttribute('src');
        probe.load();
        if (result) resolve(result);
        else reject(new Error('video'));
      };
      const check = () => {
        if (Number.isFinite(probe.duration) && probe.duration > 0) {
          finish({ duration: probe.duration, width: probe.videoWidth, height: probe.videoHeight });
        }
      };
      timer = setTimeout(() => finish(null), 15000);
      probe.onerror = () => finish(null);
      probe.ondurationchange = check;
      probe.onloadedmetadata = () => {
        // Algunos WebM grabados en el navegador reportan duración Infinity.
        if (probe.duration === Infinity) probe.currentTime = 1e101;
        else check();
      };
      probe.src = url;
    });
  }

  function releaseVideo() {
    videoToken += 1;
    videoOk = false;
    preview.pause();
    preview.removeAttribute('src');
    preview.load();
    preview.hidden = true;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    videoUrl = '';
    checks.forEach((c) => { c.checked = false; });
    $('videoSkeleton').hidden = true;
    $('pubVideoBtnLabel').textContent = 'Elegir o grabar video';
    setStatusLine(videoStatus, '');
    setStatusLine(videoOrientation, '');
    drawDuration(0);
  }

  async function handleVideo() {
    const file = videoInput.files?.[0];
    releaseVideo();
    if (!file) {
      updatePublishState();
      return;
    }
    const token = videoToken;
    const reject = (message) => {
      setStatusLine(videoStatus, message, 'alert');
      videoInput.value = '';
      updatePublishState();
    };
    const typeOk = ['video/mp4', 'video/quicktime', 'video/webm'].includes(file.type) || /\.(mp4|mov|webm)$/i.test(file.name);
    if (!typeOk) {
      reject('Ese formato no lo podemos usar. Envía un video MP4, MOV o WebM.');
      return;
    }
    if (file.size > MAX_VIDEO_BYTES) {
      reject('Tu video pesa más de 300 MB. Graba en calidad normal e intenta de nuevo.');
      return;
    }

    $('videoSkeleton').hidden = false;
    setStatusLine(videoStatus, 'Revisando tu video...');
    updatePublishState();
    videoUrl = URL.createObjectURL(file);
    let info;
    try {
      info = await probeVideo(videoUrl);
    } catch {
      if (token !== videoToken) return;
      releaseVideo();
      reject('No pudimos leer tu video en este navegador. Prueba grabarlo en formato MP4.');
      return;
    }
    if (token !== videoToken) return;

    $('videoSkeleton').hidden = true;
    $('pubVideoBtnLabel').textContent = 'Cambiar video';
    drawDuration(info.duration);
    preview.src = videoUrl;
    preview.hidden = false;

    if (!info.width) {
      setStatusLine(videoStatus, 'El archivo no tiene imagen. Graba un video donde se vean tú y tu animal.', 'alert');
    } else if (info.duration < MIN_SECONDS) {
      setStatusLine(videoStatus, `Tu video dura ${clock(info.duration)}. Es un poco corto: graba al menos 1 minuto.`, 'alert');
    } else if (info.duration > MAX_SECONDS) {
      setStatusLine(videoStatus, `Tu video dura ${clock(info.duration)}. Es un poco largo: no pases de 1 minuto y medio.`, 'alert');
    } else {
      videoOk = true;
      setStatusLine(videoStatus, `¡Duración correcta! ${clock(info.duration)}.`, 'ok');
    }
    if (info.width && info.width < info.height) {
      setStatusLine(videoOrientation, 'Tu video está vertical. Sirve, pero acostado (horizontal) se ve mejor el animal.');
    }
    updatePublishState();
  }

  function showPhoto(index) {
    const input = photoInputs[index];
    const thumb = document.querySelector(`[data-photo="${index + 1}"] .photo-thumb`);
    if (photoUrls[index]) URL.revokeObjectURL(photoUrls[index]);
    photoUrls[index] = '';
    const file = input.files?.[0];
    if (!file) {
      thumb.textContent = '+';
      return;
    }
    photoUrls[index] = URL.createObjectURL(file);
    thumb.replaceChildren(imageElement(photoUrls[index], ''));
  }

  function clearMedia() {
    videoInput.value = '';
    releaseVideo();
    photoInputs.forEach((input, i) => {
      input.value = '';
      showPhoto(i);
    });
  }

  function openPublish() {
    if (!$('pubZone').value) $('pubZone').value = read('at_profile_global_zone');
    publishModal.classList.add('is-open');
    updateType();
  }

  function closePublish() {
    publishModal.classList.remove('is-open');
    clearMedia();
  }

  $('openPublishModal').addEventListener('click', openPublish);
  $('closePublishModal').addEventListener('click', closePublish);
  $('cancelPublishModal').addEventListener('click', closePublish);
  publishModal.addEventListener('click', (e) => {
    // Un toque fuera no debe borrar fotos o video ya elegidos.
    const hasMedia = videoInput.files.length || photoInputs.some((i) => i.files.length);
    if (e.target === publishModal && !hasMedia) closePublish();
  });

  form.addEventListener('input', updatePublishState);
  form.addEventListener('change', (e) => {
    if (e.target.name === 'pubType') {
      const selected = category.selectedOptions[0];
      if (selected?.dataset.type && selected.dataset.type !== currentType()) category.value = '';
    } else if (e.target === category) {
      const type = category.selectedOptions[0]?.dataset.type;
      if (type) form.elements.pubType.value = type;
    }
    const photoIndex = photoInputs.indexOf(e.target);
    if (photoIndex >= 0) showPhoto(photoIndex);
    if (e.target === videoInput) handleVideo();
    else updateType();
  });
  // Arma el anuncio de demostración que se muestra en la cuadrícula (solo en este equipo).
  async function buildListing() {
    const livestock = currentType() === 'ganado';
    const value = category.selectedOptions[0].textContent.trim();
    const zone = $('pubZone').value.trim();
    const images = [];
    for (const input of photoInputs) {
      const file = input.files?.[0];
      if (file) images.push(await shrinkImage(file, 640));
    }
    const name = 'Tú';
    return {
      title: $('pubTitle').value.trim(),
      kind: livestock ? 'ganado' : 'equipo',
      category: livestock ? 'Animales' : value,
      species: livestock ? value : '',
      price_mxn: Number($('pubPrice').value),
      negotiable: true,
      municipio: zone,
      condition: livestock ? null : $('pubCondition').value,
      delivery: $('pubDelivery').checked,
      description: [$('pubDesc').value.trim() || 'Sin descripción todavía.'],
      images,
      scaleImage: '',
      hasVideo: livestock,
      seller: {
        name,
        municipio: zone,
        memberSince: read('at_seller_since') || String(new Date().getFullYear()),
        verified: seller.status === 'verificado',
        rating: 0,
        deals: 0,
        avatar: seller.selfie || '/assets/img/avatars/tu.svg'
      }
    };
  }

  let publishing = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (publishing || missingItems().length) return;
    publishing = true;
    submit.disabled = true;
    let result;
    try {
      result = window.AnimalTratMarket.publish(await buildListing());
    } catch {
      publishing = false;
      updatePublishState();
      setStatusLine($('publishStatus'), 'No pudimos abrir una de tus fotos. Prueba con otra, por favor.', 'alert');
      return;
    }
    publishing = false;
    clearMedia();
    form.reset();
    updateType();
    setStatusLine($('publishStatus'), `¡Listo! Tu anuncio ${result.code} ya aparece en la lista${result.stored ? '' : ' (no cupo en la memoria: se borrará al salir)'}. Es una demostración: solo tú lo ves.`, 'ok');
  });

  pickWith('pubVideoBtn', 'pubVideoInput');
  document.querySelectorAll('[data-photo]').forEach((btn) => {
    btn.addEventListener('click', () => $(`pubPhoto${btn.dataset.photo}`).click());
  });

  /* ---------- Verificación de vendedor ---------- */
  const sellerModal = $('sellerModal');
  const livestockToggle = $('sellerLivestockToggle');
  const ineInputs = [$('ineFrontInput'), $('ineBackInput')];
  const ineButtons = [$('ineFrontBtn'), $('ineBackBtn')];
  const consent = $('ineConsent');

  const wantsLivestock = () => livestockToggle.getAttribute('aria-checked') === 'true';

  function updateSellerModal() {
    renderAvatar($('selfiePreview'), '?');
    $('ineStep').hidden = !wantsLivestock();
    ineInputs.forEach((input, i) => {
      const side = i === 0 ? 'frente' : 'reverso';
      ineButtons[i].textContent = input.files.length ? `Listo: ${side} · cambiar` : `Adjuntar ${side}`;
    });
    const ineReady = !wantsLivestock() || (ineInputs.every((i) => i.files.length) && consent.checked);
    const locked = seller.status === 'en_revision' || seller.status === 'suspendido';
    const alreadyDone = seller.status === 'verificado' && (seller.ine || !wantsLivestock());
    const sendBtn = $('sellerSubmit');
    sendBtn.disabled = locked || alreadyDone || !seller.selfie || !ineReady;
    sendBtn.textContent = seller.status === 'rechazado' ? 'Volver a intentar' : 'Enviar a revisión';
  }

  function showSellerStatus() {
    if (seller.status === 'sin_verificar') {
      setStatusLine($('sellerStatus'), '');
      return;
    }
    const kinds = { verificado: 'ok', en_revision: '' };
    setStatusLine($('sellerStatus'), statusText(), kinds[seller.status] ?? 'alert');
  }

  function clearIne() {
    ineInputs.forEach((input) => { input.value = ''; });
    consent.checked = false;
  }

  function openSeller(forLivestock) {
    livestockToggle.setAttribute('aria-checked', String(Boolean(forLivestock)));
    showSellerStatus();
    updateSellerModal();
    sellerModal.classList.add('is-open');
  }

  function closeSeller() {
    sellerModal.classList.remove('is-open');
    clearIne();
  }

  function setSellerStatus(status) {
    seller.status = status;
    store('at_seller_status', status);
    if (status === 'verificado' && !read('at_seller_since')) store('at_seller_since', String(new Date().getFullYear()));
    showSellerStatus();
    refresh();
  }

  livestockToggle.addEventListener('click', () => {
    livestockToggle.setAttribute('aria-checked', String(!wantsLivestock()));
    updateSellerModal();
  });
  pickWith('selfieCameraBtn', 'selfieCameraInput');
  pickWith('selfieGalleryBtn', 'selfieGalleryInput');
  ['selfieCameraInput', 'selfieGalleryInput'].forEach((id) => {
    $(id).addEventListener('change', async (e) => {
      await saveSelfie(e.target.files?.[0], $('sellerStatus'));
      e.target.value = '';
    });
  });
  pickWith('ineFrontBtn', 'ineFrontInput');
  pickWith('ineBackBtn', 'ineBackInput');
  ineInputs.forEach((input) => {
    input.addEventListener('change', () => {
      if (input.files[0] && !input.files[0].type.startsWith('image/')) {
        input.value = '';
        setStatusLine($('sellerStatus'), 'Tu INE debe ser una foto. Inténtalo de nuevo, por favor.', 'alert');
      }
      updateSellerModal();
    });
  });
  consent.addEventListener('change', updateSellerModal);

  $('sellerSubmit').addEventListener('click', () => {
    if (wantsLivestock()) {
      seller.ine = true;
      store('at_seller_ine_attached', 'true');
    }
    clearIne();
    setSellerStatus('en_revision');
  });
  document.querySelectorAll('[data-demo]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!seller.selfie) {
        setStatusLine($('sellerStatus'), 'Primero agrega tu selfie, por favor.', 'alert');
        return;
      }
      setSellerStatus(btn.dataset.demo);
    });
  });

  $('closeSellerModal').addEventListener('click', closeSeller);
  $('cancelSellerModal').addEventListener('click', closeSeller);
  sellerModal.addEventListener('click', (e) => {
    if (e.target === sellerModal) closeSeller();
  });
  $('pubVerifyBtn').addEventListener('click', () => openSeller(true));

  /* ---------- Perfil ---------- */
  function updateProfile() {
    renderAvatar($('profileAvatarPreview'), 'U');
    const badge = $('profileSellerBadge');
    badge.textContent = STATUS_COPY[seller.status][0];
    badge.className = `mono-badge${seller.status === 'verificado' ? ' mono-badge--oak' : ''}`;
    $('profileSellerText').textContent = statusText();
    $('profileVerifyBtn').hidden = seller.status === 'suspendido' || (seller.status === 'verificado' && seller.ine);
    $('profileVerifyBtn').textContent = seller.status === 'rechazado' ? 'Volver a intentar' : 'Verificar mi perfil de vendedor';
  }

  pickWith('profilePhotoBtn', 'profilePhotoInput');
  $('profilePhotoInput').addEventListener('change', async (e) => {
    await saveSelfie(e.target.files?.[0], $('profileStatus'));
    e.target.value = '';
  });
  $('profileVerifyBtn').addEventListener('click', () => {
    $('profileModal').classList.remove('is-open');
    openSeller(true);
  });

  function refresh() {
    updateProfile();
    updateSellerModal();
    updateType();
  }

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (sellerModal.classList.contains('is-open')) closeSeller();
    else if (publishModal.classList.contains('is-open')) closePublish();
  });

  drawDuration(0);
  refresh();
})();
