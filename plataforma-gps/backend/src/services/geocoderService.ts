import { env } from '../config/env';

/**
 * Servicio de geocodificación inversa 100% libre usando OpenStreetMap Nominatim.
 * Incluye caché en memoria por coordenadas redondeadas (~11 m) y fallback seguro offline.
 */
export class GeocoderService {
  private cache = new Map<string, string>();
  private maxCacheSize = 500;

  async reverseGeocode(lat: number, lng: number): Promise<string> {
    const key = `${lat.toFixed(4)},${lng.toFixed(4)}`;
    const cached = this.cache.get(key);
    if (cached) return cached;

    const fallback = `Lat ${lat.toFixed(5)}, Lng ${lng.toFixed(5)}`;
    if (!env.GEOCODER_ENABLED || env.NODE_ENV === 'test') {
      return fallback;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`;
      const res = await fetch(url, {
        headers: {
          'User-Agent': env.GEOCODER_USER_AGENT,
          'Accept-Language': 'es',
        },
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (!res.ok) return fallback;
      const data = (await res.json()) as { display_name?: string };
      const address = data.display_name
        ? data.display_name.split(',').slice(0, 3).join(', ').trim()
        : fallback;

      if (this.cache.size >= this.maxCacheSize) {
        const firstKey = this.cache.keys().next().value;
        if (firstKey) this.cache.delete(firstKey);
      }
      this.cache.set(key, address);
      return address;
    } catch {
      return fallback;
    }
  }
}
