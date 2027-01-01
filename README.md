# AnimalTrat

Sitio web estático con servidor Node.js ligero para AnimalTrat (Tienda Ganadera, Marketplace, Desliza/Muro y Foros).

## Estructura del proyecto

```text
animaltrat/
├── public/                 # Archivos servidos al navegador
│   ├── index.html          # Tienda Ganadera
│   ├── producto.html       # Página dedicada de producto
│   ├── marketplace.html    # Marketplace con filtros y mapa
│   ├── desliza.html        # Desliza / Muro
│   ├── foros.html          # Foros
│   └── assets/             # Estilos y scripts del cliente
│       ├── styles.css
│       ├── item-detail.js
│       └── maps-loader.js
├── _legacy/                # Respaldo del esqueleto inicial (no se sirve)
│   ├── index.html
│   ├── muro.html
│   └── styles.css
├── server.js               # Servidor local HTTP y endpoints /api/*
├── package.json
└── .env.example            # Plantilla opcional de variables de entorno
```

## Ejecutar en local

Requisitos: **Node.js 22+**

```bash
npm install
npm start
```

Luego abre `http://localhost:8080`.

### Rutas disponibles
- `/` o `/index.html` — Tienda
- `/producto` o `/producto.html` — Detalle de producto
- `/marketplace` o `/marketplace.html` — Marketplace
- `/desliza` o `/desliza.html` (también `/muro`) — Desliza / Muro
- `/foros` o `/foros.html` — Foros
- `/api/maps-config`, `/api/geocode`, `/api/nearby` — Endpoints del servidor

### Mapas (opcional)
Copia `.env.example` a `.env` y completa tus claves si vas a probar Google Maps o Geocoding en local.
