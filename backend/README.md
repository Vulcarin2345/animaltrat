# Backend AnimalTrat+ (FastAPI + SQLite)

## Cómo correrlo
Requiere Python 3.11+ y, para video, `ffmpeg`/`ffprobe` (`apt-get install -y ffmpeg`).

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env                  # ENV=dev; agrega INE_ENCRYPTION_KEY para probar la INE
.venv/bin/python -m app.seed          # catálogo y, solo en dev, datos demo
.venv/bin/uvicorn app.main:app --reload --port 8000
.venv/bin/python -m pytest -q
```
Documentación interactiva (solo `ENV=dev`): http://localhost:8000/docs

Roles: `python -m app.seed --promote 2221234567 moderator`.
Purga de INE (programar a diario): `python -m app.purge`.

## Variables de entorno
| Variable | Uso |
|---|---|
| `ENV` | `dev` o `prod`. Si falta se asume `prod`. |
| `DATABASE_URL`, `MEDIA_DIR` | Por defecto `backend/animaltrat.db` y `backend/media/`. |
| `JWT_SECRET`, `PHONE_PEPPER` | Obligatorios en prod (32+). Cambiar el pepper desvincula todas las cuentas. |
| `INE_ENCRYPTION_KEY` | Llave Fernet. Sin ella no se aceptan INE. Respaldarla aparte. |
| `CORS_ORIGINS` | Orígenes permitidos separados por coma (sin `*`). |
| `OTP_PROVIDER` | `console` (solo dev). Agregar proveedores en `app/security.py`. |
| `FFMPEG_BIN`, `FFPROBE_BIN` | Rutas alternativas. |

## Reglas principales
- Precios de pedidos: siempre de la base; se ignoran los del cliente.
- Búsqueda por zona: `lat`, `lng` y `radius_km` de 5 a 100 (fuera de rango: 422). Coordenadas
  redondeadas (~1 km); las respuestas solo dan `distance_km`, nunca coordenadas ni teléfono.
- Ganado: se publica solo con vendedor `verificado` y video `listo` de 59.5–91 s en la vista 5.
- Anuncio rechazado: al republicar queda `en_revision` hasta que un moderador lo apruebe.
- La foto pública es la selfie. La INE se cifra, se purga 30 días después de la decisión
  (90 si nunca hay decisión) y cada lectura de moderación queda en `access_log`.

## Subida de archivos
1. `POST /api/uploads` `{"kind":"video"|"image","size":bytes}` → `id`, `chunk_size`
2. `PUT /api/uploads/{id}/chunks/{n}` (cuerpo binario, n desde 0, máx. 8 MB)
3. `GET /api/uploads/{id}` para reanudar; `POST /api/uploads/{id}/complete`
4. `GET /api/media/{id}/status` hasta `listo` o `error` (`error_code`)
5. `POST /api/listings/{code}/media` `{"media_id":...,"slot":1-5}` y `PATCH .../publish`

## Conectar con el frontend
Servir frontend y API bajo el mismo origen (proxy inverso que mande `/api` a este servicio).
La cookie es `SameSite=Lax`, así que entre sitios distintos no viaja. `server.js` hoy
atiende `/api/nearby`, `/api/geocode` y `/api/maps-config`, que este backend no reemplaza.

## Pendientes antes de producción
Un solo proceso (límites de peticiones y cola de video están en memoria; para escalar usar
Redis y arq/RQ), migraciones con Alembic, proveedor OTP real, respaldo de base y medios,
cuota de almacenamiento por usuario y limpieza de subidas abandonadas.
