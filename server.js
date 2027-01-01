const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT) || 8080;
const ROOT = __dirname;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const ALLOWED_RADII = [5, 15, 30, 60, 100];

function sanitizeRadius(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 30;
  const clamped = Math.min(100, Math.max(5, Math.round(num)));
  return ALLOWED_RADII.reduce((prev, curr) =>
    Math.abs(curr - clamped) < Math.abs(prev - clamped) ? curr : prev
  );
}

function sanitizeZoneLabel(raw) {
  const cleaned = String(raw || '').trim().replace(/[^\p{L}\p{N}\s,.-]/gu, '').slice(0, 60);
  return cleaned || 'San Pedro Cholula';
}

const NEARBY_STUBS = [
  { code: 'AT-CM-01', title: 'Plantilla comedero tolva', approxKm: 4, price: '$0.00', zone: 'San Pedro Cholula' },
  { code: 'AT-BB-02', title: 'Plantilla bebedero campana', approxKm: 12, price: '$0.00', zone: 'San Andrés Cholula' },
  { code: 'AT-BS-03', title: 'Plantilla báscula colgante', approxKm: 24, price: '$0.00', zone: 'Atlixco' },
  { code: 'AT-CR-05', title: 'Plantilla energizador cerco', approxKm: 42, price: '$0.00', zone: 'Tepeaca' },
  { code: 'AT-ML-04', title: 'Plantilla rollo malla sombra', approxKm: 75, price: '$0.00', zone: 'Izúcar de Matamoros' }
];

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  const urlPath = reqUrl.pathname;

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
        zone: item.zone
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

  let relPath = urlPath === '/' ? 'frontend/index.html' : urlPath.replace(/^\/+/, '');
  if (relPath === 'index.html') {
    relPath = 'frontend/index.html';
  } else if (relPath === 'producto.html' || relPath === 'producto') {
    relPath = 'frontend/producto.html';
  } else if (relPath === 'muro.html' || relPath === 'muro') {
    relPath = 'desliza.html';
  } else if (relPath.startsWith('assets/')) {
    relPath = `frontend/${relPath}`;
  }
  if (!path.extname(relPath)) {
    relPath = `${relPath}.html`;
  }

  const filePath = path.resolve(ROOT, relPath);
  if (!filePath.startsWith(ROOT)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`AnimalTrat static server listening on port ${PORT}`);
});
