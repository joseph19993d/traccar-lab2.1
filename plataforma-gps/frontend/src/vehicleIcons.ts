export type VehicleIconKey =
  | 'moto_urban'
  | 'moto_sport'
  | 'moto_touring'
  | 'moto_scooter'
  | 'car_sedan'
  | 'car_suv'
  | 'car_pickup'
  | 'van'
  | 'truck'
  | 'ebike';

export interface VehicleIconMeta {
  key: VehicleIconKey;
  label: string;
  category: 'moto' | 'car' | 'other';
  vehicleType: 'moto' | 'car' | 'truck';
  /** Contenido SVG interno (viewBox 0 0 24 24), trazos limpios y ultraligeros. */
  svgInner: string;
}

export const VEHICLE_ICON_LIST: VehicleIconMeta[] = [
  {
    key: 'moto_urban',
    label: 'Moto Urbana',
    category: 'moto',
    vehicleType: 'moto',
    svgInner:
      '<circle cx="5.5" cy="17" r="3"/><circle cx="18.5" cy="17" r="3"/><path d="M5.5 17 9 11h5.5l4 6"/><path d="M14.5 11l1-4h2.5"/><path d="M9 11 7.2 8.5H5"/>',
  },
  {
    key: 'moto_sport',
    label: 'Moto Deportiva',
    category: 'moto',
    vehicleType: 'moto',
    svgInner:
      '<circle cx="5.5" cy="17" r="3"/><circle cx="18.5" cy="17" r="3"/><path d="M5.5 17 10 10.5l5.5 1.5L18.5 17"/><path d="M10 10.5 13 8l5.2 2.5"/><path d="M4.5 12h4.2"/>',
  },
  {
    key: 'moto_touring',
    label: 'Enduro / Touring',
    category: 'moto',
    vehicleType: 'moto',
    svgInner:
      '<circle cx="5.5" cy="17" r="3"/><circle cx="18.5" cy="17" r="3"/><path d="M5.5 17 9 11h5l4.5 6"/><path d="M14 11l1.2-5H18"/><path d="M3 10.5h4.2v3.5H3z"/>',
  },
  {
    key: 'moto_scooter',
    label: 'Scooter / Domicilio',
    category: 'moto',
    vehicleType: 'moto',
    svgInner:
      '<circle cx="6" cy="17" r="2.6"/><circle cx="18" cy="17" r="2.6"/><path d="M6 17h3.2l2.6-4.5h3.7L18 17"/><path d="M15.5 12.5V8h2.5"/><path d="M4 11h5.2v3H4z"/>',
  },
  {
    key: 'car_sedan',
    label: 'Carro Sedán',
    category: 'car',
    vehicleType: 'car',
    svgInner:
      '<path d="M4 13.5 6.2 8h11.6L20 13.5v4h-2a1.5 1.5 0 0 1-3 0H9a1.5 1.5 0 0 1-3 0H4z"/><path d="M5.5 13.5h13"/>',
  },
  {
    key: 'car_suv',
    label: 'Camioneta / SUV',
    category: 'car',
    vehicleType: 'car',
    svgInner:
      '<path d="M3.5 12.5 5.4 7h12.8l2.3 5.5v5h-2a1.6 1.6 0 0 1-3.2 0H8.7a1.6 1.6 0 0 1-3.2 0h-2z"/><path d="M5 12h14"/><path d="M11.5 7v5"/>',
  },
  {
    key: 'car_pickup',
    label: 'Pickup',
    category: 'car',
    vehicleType: 'car',
    svgInner:
      '<path d="M2.5 12.5h7V7.5h5.2L17.5 12H21v5.2h-1.8a1.6 1.6 0 0 1-3.2 0H8.2a1.6 1.6 0 0 1-3.2 0H2.5z"/><path d="M10 12h7.5"/>',
  },
  {
    key: 'van',
    label: 'Furgón / Van',
    category: 'car',
    vehicleType: 'truck',
    svgInner:
      '<path d="M3 7h12.5l4.5 5v5.5h-1.8a1.6 1.6 0 0 1-3.2 0H8.2a1.6 1.6 0 0 1-3.2 0H3z"/><path d="M14.5 7v5.5H20"/>',
  },
  {
    key: 'truck',
    label: 'Camión',
    category: 'car',
    vehicleType: 'truck',
    svgInner:
      '<path d="M2 7h11.5v10.5H2z"/><path d="M13.5 10h4.8l3.2 3.5v4h-1.6a1.6 1.6 0 0 1-3.2 0H8.2a1.6 1.6 0 0 1-3.2 0"/><circle cx="6.6" cy="17.5" r="1.6"/><circle cx="18.3" cy="17.5" r="1.6"/>',
  },
  {
    key: 'ebike',
    label: 'Bici / Eléctrica',
    category: 'other',
    vehicleType: 'moto',
    svgInner:
      '<circle cx="6" cy="16.5" r="3"/><circle cx="18" cy="16.5" r="3"/><path d="M6 16.5l4-7h4.5l3.5 7"/><path d="M10 9.5L8.2 7.5H6"/><path d="M12.5 11.5l-1 3h2.2l-.9 2.5"/>',
  },
];

export const VEHICLE_ICON_MAP: Record<VehicleIconKey, VehicleIconMeta> = VEHICLE_ICON_LIST.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<VehicleIconKey, VehicleIconMeta>
);

export const ICON_COLOR_SWATCHES: Array<{ value: string | null; label: string; preview: string }> = [
  { value: null, label: 'Auto (estado)', preview: 'linear-gradient(135deg,#10b981,#3b82f6,#ef4444)' },
  { value: '#2563eb', label: 'Azul', preview: '#2563eb' },
  { value: '#10b981', label: 'Esmeralda', preview: '#10b981' },
  { value: '#06b6d4', label: 'Cian', preview: '#06b6d4' },
  { value: '#6366f1', label: 'Índigo', preview: '#6366f1' },
  { value: '#9333ea', label: 'Violeta', preview: '#9333ea' },
  { value: '#f59e0b', label: 'Ámbar', preview: '#f59e0b' },
  { value: '#ef4444', label: 'Rojo', preview: '#ef4444' },
  { value: '#334155', label: 'Grafito', preview: '#334155' },
];

export function getVehicleIcon(
  key?: string | null,
  fallbackType?: string | null
): VehicleIconMeta {
  if (key && key in VEHICLE_ICON_MAP) {
    return VEHICLE_ICON_MAP[key as VehicleIconKey];
  }
  if (fallbackType === 'car') return VEHICLE_ICON_MAP.car_sedan;
  if (fallbackType === 'truck') return VEHICLE_ICON_MAP.truck;
  return VEHICLE_ICON_MAP.moto_urban;
}

export function renderVehicleIconSvg(
  key?: string | null,
  size = 16,
  strokeColor = '#ffffff',
  fallbackType?: string | null
): string {
  const meta = getVehicleIcon(key, fallbackType);
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${strokeColor}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${meta.svgInner}</svg>`;
}

export function getUserInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Comprime cualquier imagen seleccionada a WebP (o JPEG fallback) de máximo 160×160 px
 * para que pese muy poco (usualmente 6–25 KB) antes de enviarla al backend.
 */
export function compressImageToDataUrl(file: File, maxDim = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Selecciona un archivo de imagen válido (JPG, PNG o WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo leer la imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('No se pudo procesar la imagen.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas no disponible en este navegador.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        let dataUrl = canvas.toDataURL('image/webp', 0.78);
        if (!dataUrl.startsWith('data:image/webp')) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.78);
        }
        if (dataUrl.length > 135_000) {
          dataUrl = canvas.toDataURL('image/jpeg', 0.58);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
