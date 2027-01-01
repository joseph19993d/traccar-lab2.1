export type VehicleIconKey =
  | 'moto_urban'
  | 'moto_sport'
  | 'moto_touring'
  | 'moto_scooter'
  | 'moto_delivery'
  | 'moto_cross'
  | 'moto_cruiser'
  | 'car_sedan'
  | 'car_suv'
  | 'car_pickup'
  | 'van'
  | 'truck'
  | 'atv'
  | 'ebike';

export type VehicleIconCategory = 'moto' | 'car' | 'other';

export interface VehicleIconMeta {
  key: VehicleIconKey;
  label: string;
  subtitle: string;
  category: VehicleIconCategory;
  vehicleType: 'moto' | 'car' | 'truck';
  defaultPaint: string;
  /** Genera los elementos SVG internos para viewBox="0 0 64 42" con pintura dinámica. */
  renderBody: (paint: string) => string;
}

const SHADOW = (cx = 32, rx = 25) =>
  `<ellipse cx="${cx}" cy="37.2" rx="${rx}" ry="2.4" fill="rgba(0,0,0,0.34)"/>`;

const WHEEL = (cx: number, cy: number, r: number, rimColor = '#cbd5e1', spokes = true) => `
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="#0f172a" stroke="#334155" stroke-width="1"/>
  <circle cx="${cx}" cy="${cy}" r="${(r * 0.62).toFixed(2)}" fill="#1e293b" stroke="${rimColor}" stroke-width="1.15"/>
  ${
    spokes
      ? `<path d="M${cx - r * 0.45} ${cy}h${(r * 0.9).toFixed(2)}M${cx} ${cy - r * 0.45}v${(r * 0.9).toFixed(2)}" stroke="${rimColor}" stroke-width="0.9" opacity="0.85"/>`
      : ''
  }
  <circle cx="${cx}" cy="${cy}" r="${Math.max(1.3, r * 0.2).toFixed(2)}" fill="#e2e8f0"/>
`;

const KNOBBY_WHEEL = (cx: number, cy: number, r: number, rimColor = '#cbd5e1') => `
  <circle cx="${cx}" cy="${cy}" r="${r}" fill="#0f172a" stroke="#475569" stroke-width="1.8" stroke-dasharray="2.4 1.6"/>
  <circle cx="${cx}" cy="${cy}" r="${(r * 0.62).toFixed(2)}" fill="#1e293b" stroke="${rimColor}" stroke-width="1.1"/>
  <path d="M${cx - r * 0.44} ${cy - r * 0.25}l${(r * 0.88).toFixed(2)} ${(r * 0.5).toFixed(2)}M${cx + r * 0.44} ${cy - r * 0.25}l-${(r * 0.88).toFixed(2)} ${(r * 0.5).toFixed(2)}M${cx} ${cy - r * 0.5}v${r.toFixed(2)}" stroke="#94a3b8" stroke-width="0.7" opacity="0.8"/>
  <circle cx="${cx}" cy="${cy}" r="1.6" fill="#e2e8f0"/>
`;

export const VEHICLE_ICON_LIST: VehicleIconMeta[] = [
  // ── MOTOS (7) ──────────────────────────────────────────────────────────
  {
    key: 'moto_touring',
    label: 'Adventure / Trail',
    subtitle: 'GS / Doble propósito',
    category: 'moto',
    vehicleType: 'moto',
    defaultPaint: '#ef4444',
    renderBody: (p) => `
      ${SHADOW(32, 24)}
      ${KNOBBY_WHEEL(16, 29, 7)}
      ${KNOBBY_WHEEL(48.5, 29, 7.3)}
      <!-- Top box y maleta lateral aluminio -->
      <rect x="4" y="10" width="9" height="7" rx="1.5" fill="#cbd5e1" stroke="#475569" stroke-width="0.9"/>
      <rect x="4.8" y="11" width="7.4" height="1.5" rx="0.6" fill="#f8fafc" opacity="0.85"/>
      <rect x="6" y="18.2" width="9.5" height="7" rx="1.2" fill="#94a3b8" stroke="#334155" stroke-width="0.9"/>
      <line x1="7.5" y1="20.5" x2="14" y2="20.5" stroke="#e2e8f0" stroke-width="0.9"/>
      <!-- Subchasis, motor boxer y defensa -->
      <path d="M16 29l9-10h13l4-3" stroke="#64748b" stroke-width="2" stroke-linecap="round"/>
      <rect x="24" y="21.5" width="13.5" height="8" rx="2" fill="#1e293b" stroke="#475569" stroke-width="0.9"/>
      <path d="M26 24.5h9.5M28 27h6" stroke="#94a3b8" stroke-width="0.9" opacity="0.7"/>
      <path d="M29 22l3.5-5h4l2 5.5" stroke="#e2e8f0" stroke-width="1" opacity="0.65"/>
      <!-- Escape elevado -->
      <path d="M23 26.5l-12-3.5 1-2.2 12.5 3.6" fill="#475569" stroke="#cbd5e1" stroke-width="0.6"/>
      <!-- Horquilla invertida dorada -->
      <path d="M42.5 13.5l6 15.5" stroke="#f59e0b" stroke-width="2.7" stroke-linecap="round"/>
      <path d="M44.5 19l3.8 10" stroke="#e2e8f0" stroke-width="1.3" stroke-linecap="round"/>
      <!-- Carenado tanque + pico adventure -->
      <path d="M24 15.5Q32.5 9.5 41.5 13.5L43 18.5L36.5 22L27 21Z" fill="${p}" stroke="rgba(0,0,0,0.28)" stroke-width="0.6"/>
      <path d="M27.5 14Q33.5 11.2 40 14" stroke="rgba(255,255,255,0.45)" stroke-width="1.3" stroke-linecap="round"/>
      <!-- Pico frontal característico trail -->
      <path d="M40.5 13.8L53 16.5L50.5 18.6L41 16.8Z" fill="${p}"/>
      <!-- Cúpula alta transparente -->
      <path d="M41.5 12.2L45.5 4.2L48.5 5.4L44.8 13Z" fill="#7dd3fc" fill-opacity="0.78" stroke="#e0f2fe" stroke-width="0.8"/>
      <!-- Asiento doble nivel y manillar -->
      <path d="M14.5 17.5Q21 15 27.5 17.8L26.5 20.5L15 19.6Z" fill="#1e293b"/>
      <path d="M39.5 11.5l-2.5-3.2h4.2" stroke="#cbd5e1" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Faro LED y stop -->
      <circle cx="44.8" cy="14.2" r="1.8" fill="#fef08a" stroke="#f59e0b" stroke-width="0.5"/>
      <rect x="13" y="16.4" width="2.2" height="1.6" rx="0.6" fill="#f43f5e"/>
    `,
  },
  {
    key: 'moto_sport',
    label: 'Superbike / Deportiva',
    subtitle: 'Racing / Carenada',
    category: 'moto',
    vehicleType: 'moto',
    defaultPaint: '#3b82f6',
    renderBody: (p) => `
      ${SHADOW(32, 24)}
      ${WHEEL(15, 29, 7, p)}
      ${WHEEL(49, 29.2, 6.8, p)}
      <!-- Basculante trasero y escape racing -->
      <path d="M15 29l11.5-2.5" stroke="#64748b" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M22.5 27.5L9.5 19.8L11.2 17.6L25 25.4Z" fill="#334155" stroke="#cbd5e1" stroke-width="0.6"/>
      <path d="M9.5 19.8L8.2 18.8L9.6 16.9L11.2 17.6Z" fill="#f8fafc" opacity="0.8"/>
      <!-- Horquilla invertida dorada -->
      <path d="M43 16l6 13.2" stroke="#f59e0b" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M45 20.5l4 8.7" stroke="#e2e8f0" stroke-width="1.2" stroke-linecap="round"/>
      <!-- Guardabarros delantero -->
      <path d="M44 23Q49 20.8 53.5 24.5L51 25.6Q48 23.2 44.5 24.5Z" fill="${p}"/>
      <!-- Carenado aerodinámico completo -->
      <path d="M25.5 28L26.5 18.5L36.5 13L46 13.8L52 17.8L44.5 23.5L40 29H25.5Z" fill="${p}" stroke="rgba(0,0,0,0.28)" stroke-width="0.6"/>
      <!-- Brillo y toma de aire lateral -->
      <path d="M29 21.5L37 16.8L47 17.2L41 22.8Z" fill="#0f172a" fill-opacity="0.58"/>
      <path d="M29.5 15.6Q38 12.2 49.5 16.8" stroke="rgba(255,255,255,0.45)" stroke-width="1.3" stroke-linecap="round"/>
      <!-- Colín elevado agresivo -->
      <path d="M10.5 14L24.5 16.5L26 20.2L17.5 19.5Z" fill="${p}"/>
      <!-- Sillín piloto -->
      <path d="M22.5 16.5L30.5 16.2L29.5 19L23 18.8Z" fill="#0f172a"/>
      <!-- Cúpula burbuja oscura racing -->
      <path d="M41.5 13.5Q45.5 7.5 51.2 12.5L47.5 15Z" fill="#7dd3fc" fill-opacity="0.72" stroke="#e0f2fe" stroke-width="0.8"/>
      <!-- Semimanillar -->
      <path d="M39 14l-3-1.2" stroke="#cbd5e1" stroke-width="1.7" stroke-linecap="round"/>
      <!-- Faro afilado LED y stop -->
      <path d="M49.5 16.6L53 18L49.5 19.3Z" fill="#fef08a"/>
      <path d="M10.5 14.3l2.6 1" stroke="#f43f5e" stroke-width="1.7" stroke-linecap="round"/>
    `,
  },
  {
    key: 'moto_urban',
    label: 'Naked / Urbana',
    subtitle: 'Street / MT / FZ',
    category: 'moto',
    vehicleType: 'moto',
    defaultPaint: '#10b981',
    renderBody: (p) => `
      ${SHADOW(32, 24)}
      ${WHEEL(15.5, 29, 6.8)}
      ${WHEEL(48.5, 29, 6.8)}
      <!-- Chasis expuesto y motor -->
      <path d="M15.5 29l11.5-2.5L37 22" stroke="#475569" stroke-width="2.5" stroke-linecap="round"/>
      <rect x="24.5" y="20.5" width="13" height="8" rx="1.8" fill="#1e293b" stroke="#64748b" stroke-width="0.9"/>
      <circle cx="31" cy="24.5" r="2.2" fill="#334155" stroke="#94a3b8" stroke-width="0.8"/>
      <!-- Escape corto bajo motor -->
      <path d="M27.5 29.5h-9l-1-2.5 10.5 0.6Z" fill="#64748b" stroke="#cbd5e1" stroke-width="0.5"/>
      <!-- Horquilla delantera -->
      <path d="M42.5 14.5l6 14.5" stroke="#94a3b8" stroke-width="2.5" stroke-linecap="round"/>
      <path d="M44 22.8Q48.5 21 52.5 24L50 25Q47 23 44.5 24Z" fill="${p}"/>
      <!-- Tanque musculoso y tapas laterales -->
      <path d="M24 16Q32 10 41 14.5L39.5 21.5L27 21Z" fill="${p}" stroke="rgba(0,0,0,0.28)" stroke-width="0.6"/>
      <path d="M27 14.5Q33.5 11.8 39 14.8" stroke="rgba(255,255,255,0.45)" stroke-width="1.3" stroke-linecap="round"/>
      <path d="M35.5 15.5L41.5 18L39.5 22.5L34.5 20.5Z" fill="${p}"/>
      <!-- Colín minimalista y asiento -->
      <path d="M13.5 16.5L25 18L24.5 20.5L15 19Z" fill="${p}"/>
      <path d="M17.5 16.8L27 16.5L26.5 19.2L17.8 18.8Z" fill="#0f172a"/>
      <!-- Manillar Street -->
      <path d="M40.5 13.5l-2.5-3.2h4" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Faro angular Streetfighter y stop -->
      <path d="M44 13.2L49.5 15.5L47.5 19L43.2 17Z" fill="#1e293b" stroke="#64748b" stroke-width="0.6"/>
      <path d="M46.5 14.6L49.5 15.8L47.8 18Z" fill="#fef08a"/>
      <rect x="12.8" y="16.5" width="2.5" height="1.5" rx="0.6" fill="#f43f5e"/>
    `,
  },
  {
    key: 'moto_scooter',
    label: 'Scooter / Automática',
    subtitle: 'NMAX / PCX / Vespa',
    category: 'moto',
    vehicleType: 'moto',
    defaultPaint: '#06b6d4',
    renderBody: (p) => `
      ${SHADOW(32, 23)}
      ${WHEEL(16.5, 30, 5.6)}
      ${WHEEL(47.5, 30, 5.6)}
      <!-- Escape compacto y piso plano -->
      <rect x="10.5" y="27.2" width="11" height="2.8" rx="1.4" fill="#475569"/>
      <path d="M26 27.5h15.5v3H24.5Z" fill="#1e293b"/>
      <!-- Carrocería trasera redondeada clásica de scooter -->
      <path d="M10.5 23.5Q15.5 18 28 21.5L31 28.5L11 28.5Z" fill="${p}" stroke="rgba(0,0,0,0.25)" stroke-width="0.6"/>
      <path d="M13 22.8Q19 19.8 26.5 22.2" stroke="rgba(255,255,255,0.42)" stroke-width="1.2" stroke-linecap="round"/>
      <!-- Escudo frontal curvo y horquilla -->
      <path d="M42.5 11.5Q50.5 14.5 51 27.5H43.5L40 27.5L39.5 17.5Z" fill="${p}" stroke="rgba(0,0,0,0.25)" stroke-width="0.6"/>
      <path d="M44.5 13.5Q48.5 16.5 49 24.5" stroke="rgba(255,255,255,0.4)" stroke-width="1.2" stroke-linecap="round"/>
      <!-- Guardabarros delantero -->
      <path d="M42.5 25Q47.5 22.5 52.8 26.5L51 27.8H43Z" fill="${p}"/>
      <!-- Asiento amplio escalonado -->
      <path d="M12.5 19.5Q21 17 29.5 20.5L29 22.8L12.8 21.8Z" fill="#1e293b"/>
      <!-- Cabezal, manillar y parabrisas -->
      <path d="M41.5 11.5L44 7L46.5 7.8L44 12.2Z" fill="#7dd3fc" fill-opacity="0.78" stroke="#e0f2fe" stroke-width="0.7"/>
      <path d="M41 11.8l-3.5-1.2" stroke="#cbd5e1" stroke-width="1.9" stroke-linecap="round"/>
      <ellipse cx="47.2" cy="14.5" rx="2" ry="1.6" fill="#fef08a"/>
      <rect x="9.8" y="21.5" width="2.2" height="2" rx="0.7" fill="#f43f5e"/>
    `,
  },
  {
    key: 'moto_delivery',
    label: 'Moto Domicilio',
    subtitle: 'Caja térmica / Reparto',
    category: 'moto',
    vehicleType: 'moto',
    defaultPaint: '#f59e0b',
    renderBody: (p) => `
      ${SHADOW(32, 24)}
      ${WHEEL(16, 29.5, 6.2)}
      ${WHEEL(48.5, 29.5, 6.2)}
      <!-- Motor, escape y parrilla -->
      <rect x="25" y="22.5" width="12.5" height="7" rx="1.6" fill="#1e293b" stroke="#64748b" stroke-width="0.8"/>
      <path d="M26 28.2H11.5v2.2H26Z" fill="#64748b"/>
      <path d="M11 21.5H26" stroke="#cbd5e1" stroke-width="1.8" stroke-linecap="round"/>
      <!-- Horquilla delantera -->
      <path d="M43 15.5l5.5 14" stroke="#94a3b8" stroke-width="2.3" stroke-linecap="round"/>
      <path d="M44 23.5Q48.5 22 52.5 25.2" stroke="${p}" stroke-width="2" stroke-linecap="round"/>
      <!-- Tanque y asiento -->
      <path d="M28 16Q34.5 12.2 41 15.5L39.5 22L28.5 21.5Z" fill="${p}"/>
      <path d="M21 18.2H29.5V21.2H21Z" fill="#0f172a"/>
      <!-- Caja térmica grande de domicilios con franja reflectiva -->
      <rect x="5" y="6.8" width="16.5" height="14.2" rx="2.4" fill="${p}" stroke="#ffffff" stroke-width="1"/>
      <rect x="5" y="10.2" width="16.5" height="2.4" fill="rgba(255,255,255,0.85)"/>
      <rect x="11.2" y="14.2" width="4" height="3.2" rx="0.8" fill="#0f172a" fill-opacity="0.35"/>
      <path d="M7.5 8.5h11.5" stroke="rgba(255,255,255,0.55)" stroke-width="1" stroke-linecap="round"/>
      <!-- Manillar y faro -->
      <path d="M41.5 13.5l-2.5-3h3.6" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="46.2" cy="15.8" r="2.2" fill="#fef08a" stroke="#f59e0b" stroke-width="0.6"/>
      <rect x="4" y="18.2" width="1.8" height="2" rx="0.6" fill="#f43f5e"/>
    `,
  },
  {
    key: 'moto_cross',
    label: 'Cross / Enduro',
    subtitle: 'Off-road / YZ / CRF',
    category: 'moto',
    vehicleType: 'moto',
    defaultPaint: '#f97316',
    renderBody: (p) => `
      ${SHADOW(32, 24)}
      ${KNOBBY_WHEEL(14, 29, 7.2)}
      ${KNOBBY_WHEEL(50, 29, 7.5)}
      <!-- Escape alto enduro -->
      <path d="M27 25L12 18.5L13 16.5L28 23Z" fill="#475569" stroke="#cbd5e1" stroke-width="0.6"/>
      <!-- Chasis y motor -->
      <path d="M14 29l12-10h13l4-3.5" stroke="#cbd5e1" stroke-width="1.6" stroke-linecap="round"/>
      <rect x="25.5" y="21.5" width="11.5" height="7.2" rx="1.5" fill="#1e293b" stroke="#64748b" stroke-width="0.9"/>
      <!-- Horquilla invertida de largo recorrido -->
      <path d="M42.5 11.5L50 29" stroke="#f59e0b" stroke-width="2.6" stroke-linecap="round"/>
      <path d="M45.2 18L50 29" stroke="#f8fafc" stroke-width="1.2" stroke-linecap="round"/>
      <!-- Guardabarros delantero alto MX -->
      <path d="M41.5 13.5L55 15.2L53 17.2L40.5 15.6Z" fill="${p}"/>
      <!-- Guardabarros trasero elevado + asiento plano MX -->
      <path d="M6.5 13L22 15.5L39.5 11.8L40 15.8L25 19.5L8.5 16.2Z" fill="${p}" stroke="rgba(0,0,0,0.25)" stroke-width="0.5"/>
      <path d="M15.5 14.2L37.5 12L37 14.4L16 16.4Z" fill="#0f172a"/>
      <!-- Porta número frontal blanco -->
      <path d="M43 8.8L48.5 10.6L47.5 14.6L42 13Z" fill="#f8fafc" stroke="#334155" stroke-width="0.7"/>
      <!-- Manillar alto con crossbar -->
      <path d="M40.5 11.5l-2-4.2h4" stroke="#cbd5e1" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
    `,
  },
  {
    key: 'moto_cruiser',
    label: 'Cruiser / Chopper',
    subtitle: 'Custom / Harley',
    category: 'moto',
    vehicleType: 'moto',
    defaultPaint: '#8b5cf6',
    renderBody: (p) => `
      ${SHADOW(32, 25)}
      ${WHEEL(15, 29.2, 6.8, '#e2e8f0')}
      ${WHEEL(50.5, 29.2, 7, '#e2e8f0')}
      <!-- Doble escape cromado bajo -->
      <path d="M29 27.5H9.5v2H29Z" fill="#e2e8f0"/>
      <path d="M31 30.2H11.5v1.8H31Z" fill="#cbd5e1"/>
      <!-- Motor V-Twin cromado -->
      <path d="M25 22l4.5 6.5h6l4-6.5" fill="#1e293b" stroke="#cbd5e1" stroke-width="1"/>
      <path d="M27.5 22.5l2.5 4.2M36.5 22.5l-2.5 4.2" stroke="#e2e8f0" stroke-width="1.2"/>
      <!-- Horquilla cromada inclinada (raked) -->
      <path d="M39.5 11.5L50.5 29.2" stroke="#e2e8f0" stroke-width="2.7" stroke-linecap="round"/>
      <!-- Guardabarros envolvente trasero -->
      <path d="M8 25Q15 19 22 25.5L20 27.5Q15 22.2 9.5 26.8Z" fill="${p}"/>
      <!-- Tanque lágrima (teardrop) -->
      <path d="M27 17.5Q35 12 41 15.8L38 20.5L27.5 20.2Z" fill="${p}" stroke="rgba(0,0,0,0.28)" stroke-width="0.6"/>
      <path d="M29.5 16.5Q35 13.8 39 16" stroke="rgba(255,255,255,0.48)" stroke-width="1.2" stroke-linecap="round"/>
      <!-- Sillín bajo cruiser -->
      <path d="M18 20.5Q23.5 23.2 28.5 19.8L28 22.5L18.5 22.8Z" fill="#0f172a"/>
      <!-- Manillar alto custom y faro cromado -->
      <path d="M39.5 11.5L35 6.5L31.5 7.5" stroke="#e2e8f0" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="43.5" cy="14.5" r="2.4" fill="#fef08a" stroke="#e2e8f0" stroke-width="1"/>
      <rect x="7.8" y="22.8" width="2" height="1.8" rx="0.6" fill="#f43f5e"/>
    `,
  },

  // ── CARROS Y CARGA (5) ─────────────────────────────────────────────────
  {
    key: 'car_sedan',
    label: 'Carro Sedán',
    subtitle: 'Particular / Taxi',
    category: 'car',
    vehicleType: 'car',
    defaultPaint: '#3b82f6',
    renderBody: (p) => `
      ${SHADOW(32, 26)}
      <!-- Carrocería principal fastback -->
      <path d="M6.5 24.5L9.5 19.8L18.5 18.8L25.5 13H40L47.5 19L57 20.8Q58.5 24.5 57.5 29H6.5Q5.5 27 6.5 24.5Z" fill="${p}" stroke="rgba(0,0,0,0.28)" stroke-width="0.6"/>
      <!-- Brillo longitudinal -->
      <path d="M10.5 20.5H55.5" stroke="rgba(255,255,255,0.42)" stroke-width="1.2" stroke-linecap="round"/>
      <!-- Ventanas polarizadas -->
      <path d="M21 18.8L26.2 14.3H38.8L45.2 18.8Z" fill="#7dd3fc" fill-opacity="0.82" stroke="#0f172a" stroke-width="0.8"/>
      <line x1="33.5" y1="14.3" x2="33" y2="18.8" stroke="#0f172a" stroke-width="1.2"/>
      <!-- Espejo, manija, faro LED y stop -->
      <rect x="42.5" y="18.3" width="2.8" height="1.8" rx="0.7" fill="#0f172a"/>
      <line x1="28.5" y1="22.2" x2="31.5" y2="22.2" stroke="#e2e8f0" stroke-width="1" stroke-linecap="round"/>
      <path d="M54 21.5H57.5V23.4H54Z" fill="#fef08a"/>
      <path d="M6.5 21.5H9.8V23.4H6.5Z" fill="#f43f5e"/>
      ${WHEEL(16.8, 29.8, 5.4)}
      ${WHEEL(47.2, 29.8, 5.4)}
    `,
  },
  {
    key: 'car_suv',
    label: 'Camioneta SUV',
    subtitle: 'Familiar / 4×4',
    category: 'car',
    vehicleType: 'car',
    defaultPaint: '#10b981',
    renderBody: (p) => `
      ${SHADOW(32, 26)}
      <!-- Rieles de techo -->
      <path d="M13 11.2H39.5" stroke="#cbd5e1" stroke-width="1.4" stroke-linecap="round"/>
      <path d="M16 11.2v1.8M27 11.2v1.8M37 11.2v1.8" stroke="#94a3b8" stroke-width="1"/>
      <!-- Carrocería alta SUV -->
      <path d="M6.5 28.5V19.5L11.5 12.8H40.5L47.5 18.8H56.5Q58 23.5 57.5 28.5Z" fill="${p}" stroke="rgba(0,0,0,0.28)" stroke-width="0.6"/>
      <path d="M8.5 20.5H55.5" stroke="rgba(255,255,255,0.4)" stroke-width="1.1"/>
      <!-- 3 ventanas amplias -->
      <path d="M11.8 18.4L14.2 14.3H39.5L45.2 18.4Z" fill="#7dd3fc" fill-opacity="0.82" stroke="#0f172a" stroke-width="0.8"/>
      <line x1="23.5" y1="14.3" x2="23.5" y2="18.4" stroke="#0f172a" stroke-width="1.2"/>
      <line x1="34.5" y1="14.3" x2="34.5" y2="18.4" stroke="#0f172a" stroke-width="1.2"/>
      <!-- Molduras negras SUV -->
      <rect x="6.5" y="26.5" width="51" height="2.4" rx="1" fill="#0f172a" fill-opacity="0.65"/>
      <path d="M54 20.2H57.5V22.5H54Z" fill="#fef08a"/>
      <path d="M6.5 20.2H9V22.8H6.5Z" fill="#f43f5e"/>
      ${WHEEL(16.5, 29.8, 5.9)}
      ${WHEEL(47.5, 29.8, 5.9)}
    `,
  },
  {
    key: 'car_pickup',
    label: 'Pickup 4×4',
    subtitle: 'Doble cabina',
    category: 'car',
    vehicleType: 'car',
    defaultPaint: '#f59e0b',
    renderBody: (p) => `
      ${SHADOW(32, 26)}
      <!-- Barra antivuelco (sport bar) -->
      <path d="M21 18.8L25.8 12.2H29.2" stroke="#cbd5e1" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Platón + cabina doble + capó -->
      <path d="M5.5 28.5V19H26L28.5 12.8H42L47.5 18.8H57.5Q58.8 23.5 58 28.5Z" fill="${p}" stroke="rgba(0,0,0,0.28)" stroke-width="0.6"/>
      <path d="M6.5 20.2H56.5" stroke="rgba(255,255,255,0.4)" stroke-width="1.1"/>
      <!-- Ventanas doble cabina -->
      <path d="M28.5 18.5L30.2 14.3H41L45.8 18.5Z" fill="#7dd3fc" fill-opacity="0.82" stroke="#0f172a" stroke-width="0.8"/>
      <line x1="36.2" y1="14.3" x2="36.2" y2="18.5" stroke="#0f172a" stroke-width="1.2"/>
      <!-- Estribo y luces -->
      <rect x="23" y="27.2" width="18" height="1.8" rx="0.8" fill="#1e293b"/>
      <path d="M54.5 20.4H58V22.8H54.5Z" fill="#fef08a"/>
      <path d="M5.5 20.4H7.8V23.2H5.5Z" fill="#f43f5e"/>
      ${KNOBBY_WHEEL(16, 29.8, 6)}
      ${KNOBBY_WHEEL(47.8, 29.8, 6)}
    `,
  },
  {
    key: 'van',
    label: 'Furgón / Van',
    subtitle: 'Reparto / Logística',
    category: 'car',
    vehicleType: 'truck',
    defaultPaint: '#06b6d4',
    renderBody: (p) => `
      ${SHADOW(32, 26)}
      <path d="M6 28.5V12.2Q6 10.5 8 10.5H42.5L51.5 18.2L57.2 20.2Q58.5 24 57.8 28.5Z" fill="${p}" stroke="rgba(0,0,0,0.28)" stroke-width="0.6"/>
      <!-- Panel de carga y puerta corrediza -->
      <rect x="8.8" y="13.2" width="29" height="8" rx="1.4" fill="rgba(255,255,255,0.2)"/>
      <line x1="29" y1="11.5" x2="29" y2="27.5" stroke="rgba(15,23,42,0.35)" stroke-width="1"/>
      <line x1="40.5" y1="11.5" x2="40.5" y2="27.5" stroke="rgba(15,23,42,0.35)" stroke-width="1"/>
      <!-- Parabrisas inclinado -->
      <path d="M41.5 18.5V12.8L49.5 18.5Z" fill="#7dd3fc" fill-opacity="0.82" stroke="#0f172a" stroke-width="0.8"/>
      <rect x="6" y="25.8" width="51.8" height="2.4" fill="#0f172a" fill-opacity="0.55"/>
      <path d="M54.5 21.2H57.8V23.4H54.5Z" fill="#fef08a"/>
      <path d="M6 20.8H8V23.6H6Z" fill="#f43f5e"/>
      ${WHEEL(16.2, 29.8, 5.4)}
      ${WHEEL(47.8, 29.8, 5.4)}
    `,
  },
  {
    key: 'truck',
    label: 'Camión Carga',
    subtitle: 'Transporte pesado',
    category: 'car',
    vehicleType: 'truck',
    defaultPaint: '#6366f1',
    renderBody: (p) => `
      ${SHADOW(32, 27)}
      <!-- Furgón / caja metálica -->
      <rect x="4.5" y="8.2" width="34.5" height="19.5" rx="1.8" fill="#e2e8f0" stroke="#475569" stroke-width="0.9"/>
      <rect x="4.5" y="8.2" width="34.5" height="4.2" rx="1" fill="${p}"/>
      <path d="M12 13.8v12.5M20 13.8v12.5M28 13.8v12.5" stroke="#94a3b8" stroke-width="0.85" opacity="0.7"/>
      <!-- Chasis -->
      <rect x="5" y="27.2" width="51" height="2.4" fill="#1e293b"/>
      <!-- Deflector aerodinámico -->
      <path d="M40.5 14L47 10.5V14Z" fill="${p}"/>
      <!-- Cabina cab-over -->
      <path d="M40.5 28.2V14H53.8L57.5 19.5V28.2Z" fill="${p}" stroke="rgba(0,0,0,0.28)" stroke-width="0.6"/>
      <path d="M45 15.8H53L55.8 19.8H45Z" fill="#7dd3fc" fill-opacity="0.84" stroke="#0f172a" stroke-width="0.8"/>
      <path d="M54.5 23.2H57.5V25.4H54.5Z" fill="#fef08a"/>
      <path d="M4.5 23.8H6.5V26H4.5Z" fill="#f43f5e"/>
      ${WHEEL(12.2, 30, 5)}
      ${WHEEL(22.8, 30, 5)}
      ${WHEEL(49, 30, 5.2)}
    `,
  },

  // ── OTROS (2) ──────────────────────────────────────────────────────────
  {
    key: 'atv',
    label: 'Cuatrimoto / ATV',
    subtitle: '4 ruedas / Campo',
    category: 'other',
    vehicleType: 'moto',
    defaultPaint: '#ef4444',
    renderBody: (p) => `
      ${SHADOW(32, 24)}
      <!-- Parrilla delantera y trasera -->
      <path d="M8.5 16.5H19M45.5 16.5H54" stroke="#cbd5e1" stroke-width="1.6" stroke-linecap="round"/>
      <!-- Motor y chasis robusto -->
      <rect x="22.5" y="20.5" width="19" height="8" rx="2" fill="#1e293b" stroke="#64748b" stroke-width="0.9"/>
      <!-- Carrocería agresiva ATV + guardabarros -->
      <path d="M10.5 18.8H22.5L26 14.5H39L43.5 18.5H54.5L51.5 22H42L37.5 18.5H26.5L22 22H12Z" fill="${p}" stroke="rgba(0,0,0,0.28)" stroke-width="0.6"/>
      <path d="M25.5 15.2H39" stroke="rgba(255,255,255,0.45)" stroke-width="1.2" stroke-linecap="round"/>
      <!-- Sillín central + manillar -->
      <path d="M21 15.2Q28 16.8 34.5 14.8L34 17.6H21.2Z" fill="#0f172a"/>
      <path d="M40.5 14.2L43 9.2H47" stroke="#e2e8f0" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="51.2" cy="18.2" r="1.8" fill="#fef08a"/>
      <rect x="9.8" y="17.5" width="2" height="1.6" rx="0.5" fill="#f43f5e"/>
      ${KNOBBY_WHEEL(15.8, 28.8, 7.2)}
      ${KNOBBY_WHEEL(48.2, 28.8, 7.2)}
    `,
  },
  {
    key: 'ebike',
    label: 'Bici / Eléctrica',
    subtitle: 'E-Bike / Urbana',
    category: 'other',
    vehicleType: 'moto',
    defaultPaint: '#22c55e',
    renderBody: (p) => `
      ${SHADOW(32, 24)}
      ${WHEEL(15, 29, 7, '#94a3b8')}
      ${WHEEL(49, 29, 7, '#94a3b8')}
      <!-- Cuadro de aluminio E-Bike -->
      <path d="M15 29L25.5 16H41.5L31.5 29H15Z" stroke="${p}" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M41.5 16L49 29" stroke="#cbd5e1" stroke-width="2.1" stroke-linecap="round"/>
      <!-- Batería integrada en el tubo diagonal + rayo -->
      <path d="M31.5 28.2L40.8 16.5L43 18.2L33.8 29.8Z" fill="#0f172a" stroke="#334155" stroke-width="0.7"/>
      <path d="M38.2 20.5l-2.1 3h1.8l-.8 2.4 2.2-3.1h-1.8Z" fill="#facc15"/>
      <!-- Tija, sillín y manillar -->
      <path d="M25.5 16l-1.5-4.5M21 11.2h6.8" stroke="#e2e8f0" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M41.5 16L39.5 10.5H45" stroke="#e2e8f0" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <!-- Pedalera y luz LED -->
      <circle cx="31.5" cy="29" r="2.6" fill="#334155" stroke="#e2e8f0" stroke-width="0.9"/>
      <circle cx="44.8" cy="14" r="1.5" fill="#fef08a"/>
    `,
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
  { value: null, label: 'Auto (color propio)', preview: 'linear-gradient(135deg,#ef4444,#3b82f6,#10b981)' },
  { value: '#ef4444', label: 'Rojo Racing', preview: '#ef4444' },
  { value: '#2563eb', label: 'Azul Eléctrico', preview: '#2563eb' },
  { value: '#10b981', label: 'Verde Esmeralda', preview: '#10b981' },
  { value: '#06b6d4', label: 'Cian', preview: '#06b6d4' },
  { value: '#f97316', label: 'Naranja KTM', preview: '#f97316' },
  { value: '#f59e0b', label: 'Ámbar', preview: '#f59e0b' },
  { value: '#8b5cf6', label: 'Violeta', preview: '#8b5cf6' },
  { value: '#cbd5e1', label: 'Plata', preview: '#cbd5e1' },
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

/**
 * Renderiza la ilustración SVG a todo color (perfil lateral viewBox 64×42).
 * Si no hay customPaint (o llega el valor legado '#ffffff'), usa el color propio del modelo.
 */
export function renderVehicleIconSvg(
  key?: string | null,
  width = 44,
  customPaint?: string | null,
  fallbackType?: string | null
): string {
  const meta = getVehicleIcon(key, fallbackType);
  const paint =
    customPaint && customPaint.trim() !== '' && customPaint.toLowerCase() !== '#ffffff'
      ? customPaint
      : meta.defaultPaint;
  const height = Math.round(width * (42 / 64));
  return `<svg width="${width}" height="${height}" viewBox="0 0 64 42" fill="none" xmlns="http://www.w3.org/2000/svg">${meta.renderBody(paint)}</svg>`;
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
