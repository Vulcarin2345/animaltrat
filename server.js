const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = __dirname;
try {
  process.loadEnvFile?.(path.join(ROOT, '.env'));
} catch (err) {
  if (err?.code !== 'ENOENT') throw err;
}

const PORT = Number(process.env.PORT) || 8080;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime'
};

function sanitizeRadius(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 30;
  return Math.min(100, Math.max(5, Math.round(num)));
}

function sanitizeZoneLabel(raw) {
  const cleaned = String(raw || '').trim().replace(/[^\p{L}\p{N}\s,.-]/gu, '').slice(0, 60);
  return cleaned || 'Puebla';
}

const NEARBY_STUBS = [
  { code: 'AT-GN-06', title: 'Plantilla becerro en venta', approxKm: 8, price: '$0.00', zone: 'Atlixco', category: 'Animales', species: 'Becerros', condition: 'Usado', delivery: false, isLivestock: true },
  { code: 'AT-CM-01', title: 'Plantilla comedero tolva', approxKm: 4, price: '$0.00', zone: 'San Pedro Cholula', category: 'Comederos', species: 'Gallinas', condition: 'Nuevo', delivery: true, isLivestock: false },
  { code: 'AT-BB-02', title: 'Plantilla bebedero campana', approxKm: 12, price: '$0.00', zone: 'San Andrés Cholula', category: 'Bebederos', species: 'Gallinas', condition: 'Nuevo', delivery: true, isLivestock: false },
  { code: 'AT-BS-03', title: 'Plantilla báscula colgante', approxKm: 24, price: '$0.00', zone: 'Atlixco', category: 'Básculas', species: 'Bovinos', condition: 'Usado', delivery: false, isLivestock: false },
  { code: 'AT-CR-05', title: 'Plantilla energizador cerco', approxKm: 42, price: '$0.00', zone: 'Tepeaca', category: 'Cercos', species: 'Vacas Lecheras', condition: 'Nuevo', delivery: true, isLivestock: false },
  { code: 'AT-ML-04', title: 'Plantilla rollo malla sombra', approxKm: 75, price: '$0.00', zone: 'Izúcar de Matamoros', category: 'Mallas', species: 'Borregos', condition: 'Usado', delivery: false, isLivestock: false }
];

async function handleGeocode(reqUrl, res) {
  const address = String(reqUrl.searchParams.get('address') || '').trim();
  if (!address || address.length > 200) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Ingresa una dirección o municipio válido (1-200 caracteres).' }));
    return;
  }

  const serverKey = process.env.GOOGLE_MAPS_API_KEY || '';
  if (!serverKey) {
    res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Búsqueda de direcciones en servidor pendiente de configurar clave (GOOGLE_MAPS_API_KEY).' }));
    return;
  }

  try {
    const u = new URL('https://geocode.googleapis.com/v4/geocode/address');
    u.searchParams.set('address.addressLines', address);
    const resp = await fetch(u, {
      method: 'GET',
      headers: {
        'X-Goog-Api-Key': serverKey,
        'X-Goog-FieldMask': 'results.placeId,results.formattedAddress,results.location,results.viewport'
      }
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      res.writeHead(resp.status, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: data?.error?.message || 'Error al consultar Geocoding.' }));
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache'
    });
    res.end(JSON.stringify(data));
  } catch {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'No se pudo conectar con Google Geocoding.' }));
  }
}

const FRONTEND_DIR = path.join(ROOT, 'frontend');
const ASSETS_DIR = path.join(FRONTEND_DIR, 'assets');
// Únicas páginas públicas. Todo lo demás responde 404.
const PAGES = new Map([
  ['', 'frontend/index.html'],
  ['index', 'frontend/index.html'],
  ['producto', 'frontend/producto.html'],
  ['marketplace', 'marketplace.html'],
  ['desliza', 'desliza.html'],
  ['muro', 'desliza.html'],
  ['foros', 'foros.html'],
  ['aviso-de-privacidad', 'aviso-de-privacidad.html']
]);

function resolveStatic(urlPath) {
  const clean = urlPath.replace(/^\/+/, '');
  if (clean.startsWith('assets/')) {
    const file = path.resolve(FRONTEND_DIR, clean);
    const hidden = clean.split('/').some((part) => part.startsWith('.'));
    return !hidden && file.startsWith(ASSETS_DIR + path.sep) ? file : null;
  }
  const page = PAGES.get(clean.replace(/\.html$/, ''));
  return page ? path.join(ROOT, page) : null;
}

function notFound(res) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not Found');
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  const urlPath = reqUrl.pathname;

  if (urlPath === '/api/maps-config') {
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache'
    });
    res.end(JSON.stringify({
      apiKey: process.env.GOOGLE_MAPS_CLIENT_KEY || '',
      mapId: process.env.GOOGLE_MAPS_MAP_ID || 'DEMO_MAP_ID'
    }));
    return;
  }

  if (urlPath === '/api/geocode') {
    handleGeocode(reqUrl, res);
    return;
  }

  if (urlPath === '/api/nearby') {
    const radiusKm = sanitizeRadius(reqUrl.searchParams.get('radius'));
    const zone = sanitizeZoneLabel(reqUrl.searchParams.get('zone'));
    const items = NEARBY_STUBS
      .filter((item) => item.approxKm <= radiusKm)
      .slice(0, 4)
      .map((item) => ({
        code: item.code,
        title: item.title,
        approxKm: item.approxKm,
        distanceLabel: `~${item.approxKm} km aprox.`,
        price: item.price,
        zone: item.zone,
        category: item.category,
        species: item.species,
        condition: item.condition,
        delivery: item.delivery,
        isLivestock: item.isLivestock
      }));

    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-cache'
    });
    res.end(JSON.stringify({
      radiusKm,
      zone,
      privacy: 'approximate-zone-only',
      items
    }));
    return;
  }

  if (urlPath.startsWith('/vendor/js-api-loader/')) {
    const subPath = urlPath.replace('/vendor/js-api-loader/', '');
    const vendorBase = path.resolve(ROOT, 'node_modules/@googlemaps/js-api-loader/dist');
    const vendorFile = path.resolve(vendorBase, subPath);
    if (!vendorFile.startsWith(vendorBase + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }
    fs.readFile(vendorFile, (err, data) => {
      if (err) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }
      const ext = path.extname(vendorFile).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
      res.end(data);
    });
    return;
  }

  const filePath = resolveStatic(urlPath);
  if (!filePath) {
    notFound(res);
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      notFound(res);
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': filePath.startsWith(ASSETS_DIR + path.sep) ? 'public, max-age=86400' : 'no-cache'
    });
    res.end(data);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`AnimalTrat static server listening on port ${PORT}`);
});
