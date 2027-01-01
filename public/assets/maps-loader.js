// Source: Google Maps Platform Code Assist
import { setOptions, importLibrary } from '@googlemaps/js-api-loader';

const PUEBLA_CENTER = { lat: 19.0414, lng: -98.2063 };
let libsPromise = null;
let cachedConfig = null;
let authErrorMessage = null;

window.gm_authFailure = () => {
  authErrorMessage = 'Google Maps no pudo autenticar la clave en este origen (gm_authFailure). Verifica las restricciones HTTP referrer de la clave.';
  document.querySelectorAll('[data-map-alert]').forEach((el) => {
    el.hidden = false;
    el.textContent = authErrorMessage;
  });
};

async function loadMapsConfig() {
  if (cachedConfig) return cachedConfig;
  const resp = await fetch('/api/maps-config', { cache: 'no-store' });
  cachedConfig = resp.ok ? await resp.json() : { apiKey: '', mapId: 'DEMO_MAP_ID' };
  return cachedConfig;
}

export async function ensureMapsLibraries() {
  if (authErrorMessage) {
    throw new Error(authErrorMessage);
  }
  const config = await loadMapsConfig();
  if (!config.apiKey) {
    throw new Error('Falta GOOGLE_MAPS_CLIENT_KEY en el servidor para mostrar el mapa interactivo de Google Maps.');
  }
  if (!libsPromise) {
    setOptions({ key: config.apiKey, v: 'weekly', language: 'es', region: 'MX' });
    libsPromise = Promise.all([
      importLibrary('maps'),
      importLibrary('marker')
    ]).then(([mapsLib, markerLib]) => ({
      Map: mapsLib.Map,
      Circle: mapsLib.Circle,
      AdvancedMarkerElement: markerLib.AdvancedMarkerElement,
      PinElement: markerLib.PinElement,
      mapId: config.mapId || 'DEMO_MAP_ID'
    }));
  }
  return libsPromise;
}

function showMapError(container, message) {
  let banner = container.parentElement?.querySelector('[data-map-alert]');
  if (!banner) {
    banner = document.createElement('div');
    banner.setAttribute('role', 'alert');
    banner.setAttribute('data-map-alert', '1');
    banner.className = 'map-error-banner';
    container.replaceWith(banner);
  }
  banner.hidden = false;
  banner.textContent = message;
}

export async function createRadiusMap(container, options = {}) {
  const center = options.center || PUEBLA_CENTER;
  const radiusKm = Math.min(100, Math.max(5, Number(options.radiusKm) || 30));
  const zoom = options.zoom || 10;

  try {
    const { Map, Circle, AdvancedMarkerElement, PinElement, mapId } = await ensureMapsLibraries();
    const map = new Map(container, {
      center,
      zoom,
      mapId,
      internalUsageAttributionIds: ['gmp_git_agentskills_v1'],
      gestureHandling: 'greedy',
      streetViewControl: false,
      mapTypeControl: false,
      fullscreenControl: false
    });

    const circle = new Circle({
      map,
      center,
      radius: radiusKm * 1000,
      strokeColor: '#5C3A21',
      strokeOpacity: 0.85,
      strokeWeight: 2,
      fillColor: '#9E744B',
      fillOpacity: 0.16,
      clickable: false
    });

    let gpsMarker = null;
    function setMarkerPosition(pos, title = 'Ubicación aproximada') {
      if (!gpsMarker) {
        const pin = new PinElement({
          background: '#6B4423',
          borderColor: '#3E2511',
          glyphColor: '#FFFFFF',
          glyphText: '●'
        });
        gpsMarker = new AdvancedMarkerElement({
          map,
          position: pos,
          title,
          content: pin
        });
      } else {
        gpsMarker.position = pos;
        gpsMarker.title = title;
      }
    }

    if (options.showInitialPin) {
      setMarkerPosition(center, options.pinTitle || 'Referencia Puebla');
    }

    map.addListener('dragend', () => {
      const c = map.getCenter();
      if (!c) return;
      const next = { lat: c.lat(), lng: c.lng() };
      circle.setCenter(next);
      if (typeof options.onCenterChange === 'function') {
        options.onCenterChange(next);
      }
    });

    return {
      map,
      circle,
      setRadiusKm(km) {
        const safeKm = Math.min(100, Math.max(5, Number(km) || 30));
        circle.setRadius(safeKm * 1000);
        const z = safeKm <= 8 ? 12 : safeKm <= 20 ? 11 : safeKm <= 45 ? 10 : safeKm <= 75 ? 9 : 8;
        map.setZoom(z);
      },
      setCenter(pos, showPin = true, title = 'Posición actual') {
        map.setCenter(pos);
        circle.setCenter(pos);
        if (showPin) setMarkerPosition(pos, title);
      }
    };
  } catch (err) {
    showMapError(container, err?.message || 'No se pudo cargar Google Maps.');
    return null;
  }
}

window.AnimalTratMaps = {
  PUEBLA_CENTER,
  createRadiusMap
};
