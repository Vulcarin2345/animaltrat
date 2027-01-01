/* Buscador del encabezado para cualquier página. Autocontenido. */
(() => {
  const inner = document.querySelector('.site-header .header-inner');
  if (!inner || inner.querySelector('.header-search')) return;

  const form = document.createElement('form');
  form.className = 'header-search';
  form.setAttribute('role', 'search');
  form.action = '/index.html';
  form.innerHTML = `
    <div class="search-input-wrap">
      <span class="search-icon" aria-hidden="true">BUSCAR</span>
      <input type="search" name="q" class="search-input" autocomplete="off" enterkeyhint="search"
        placeholder="Buscar producto o código..." aria-label="Buscar en la Tienda por nombre o código">
    </div>`;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const q = form.elements.q.value.trim();
    window.location.href = q ? `/index.html?q=${encodeURIComponent(q)}` : '/index.html';
  });
  inner.insertBefore(form, inner.querySelector('.header-right'));
})();
