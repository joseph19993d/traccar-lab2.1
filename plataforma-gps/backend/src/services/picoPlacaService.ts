import { z } from 'zod';
import { env } from '../config/env';
import { DayOfWeek, PicoPlacaCity, PicoPlacaConfigDTO, VehicleType } from '../types/models';

export interface CityCatalogItem {
  key: PicoPlacaCity;
  label: string;
  defaultHours: string;
  startTime: string;
  endTime: string;
  motosApply: boolean;
  note: string;
}

export const PICO_PLACA_CITY_CATALOG: CityCatalogItem[] = [
  {
    key: 'bogota',
    label: 'Bogotá D.C.',
    defaultHours: '06:00–21:00',
    startTime: '06:00',
    endTime: '21:00',
    motosApply: false,
    note: 'Particulares: días impares circulan 1-5 (restringe 6-0); días pares circulan 6-0 (restringe 1-5). Motos exentas.',
  },
  {
    key: 'medellin',
    label: 'Medellín / Valle de Aburrá',
    defaultHours: '05:00–20:00',
    startTime: '05:00',
    endTime: '20:00',
    motosApply: true,
    note: 'Carros por último dígito; motos de 2 y 4 tiempos por primer dígito numérico de la placa. Verifica rotación vigente.',
  },
  {
    key: 'cali',
    label: 'Cali',
    defaultHours: '06:00–19:00',
    startTime: '06:00',
    endTime: '19:00',
    motosApply: false,
    note: 'Particulares Lun–Vie según último dígito. Motos particulares exentas (sujeto a decreto semestral).',
  },
  {
    key: 'bucaramanga',
    label: 'Bucaramanga',
    defaultHours: '06:00–20:00',
    startTime: '06:00',
    endTime: '20:00',
    motosApply: true,
    note: 'Carros y motos Lun–Vie según último dígito numérico. Sábados puede rotar por decreto.',
  },
  {
    key: 'cartagena',
    label: 'Cartagena',
    defaultHours: '07:00–20:00',
    startTime: '07:00',
    endTime: '20:00',
    motosApply: true,
    note: 'Aplica Lun–Vie según último dígito numérico. Verifica restricciones por zona turística/centro.',
  },
  {
    key: 'pereira',
    label: 'Pereira / Dosquebradas',
    defaultHours: '06:00–20:00',
    startTime: '06:00',
    endTime: '20:00',
    motosApply: true,
    note: 'Carros por último dígito; motos por primer dígito numérico Lun–Vie.',
  },
  {
    key: 'barranquilla',
    label: 'Barranquilla',
    defaultHours: 'Sin restricción',
    startTime: '06:00',
    endTime: '21:00',
    motosApply: false,
    note: 'Particulares y motos suelen estar exentos. Usa modo Personalizado para taxis o decretos especiales.',
  },
  {
    key: 'custom',
    label: 'Personalizado (Otra ciudad / Decreto)',
    defaultHours: 'Según configuración',
    startTime: '06:00',
    endTime: '21:00',
    motosApply: true,
    note: 'Define exactamente los días de restricción y el horario según la Alcaldía de tu municipio.',
  },
];

export const CITY_MAP: Record<PicoPlacaCity, CityCatalogItem> = PICO_PLACA_CITY_CATALOG.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<PicoPlacaCity, CityCatalogItem>
);

const WEEKDAY_MAP: Record<string, DayOfWeek> = {
  Mon: 'MON',
  Tue: 'TUE',
  Wed: 'WED',
  Thu: 'THU',
  Fri: 'FRI',
  Sat: 'SAT',
  Sun: 'SUN',
};

const EXTERNAL_PP_SCHEMA = z.object({
  restricted: z.boolean(),
  hours: z.string().max(60).optional(),
  reason: z.string().max(240).optional(),
});

// Festivos fijos de Colombia (fallback garantizado si no hay internet)
const FIXED_CO_HOLIDAYS = ['01-01', '05-01', '07-20', '08-07', '12-08', '12-25'];

export interface ParsedPlateDigits {
  raw: string;
  digits: string;
  firstDigit: number | null;
  lastDigit: number | null;
  valid: boolean;
}

/**
 * Extrae dígitos numéricos de placas colombianas:
 *  - Carro: "KTR-901" -> digits="901", firstDigit=9, lastDigit=1
 *  - Moto:  "ABC-12F" -> digits="12",  firstDigit=1, lastDigit=2 (¡ignora la letra final!)
 */
export function extractColombianPlateDigits(plate?: string | null): ParsedPlateDigits {
  const raw = (plate || '').trim().toUpperCase();
  const digits = raw.replace(/\D/g, '');
  if (!digits) {
    return { raw, digits: '', firstDigit: null, lastDigit: null, valid: false };
  }
  return {
    raw,
    digits,
    firstDigit: Number(digits[0]),
    lastDigit: Number(digits[digits.length - 1]),
    valid: true,
  };
}

function getBogotaClock(date: Date): {
  year: number;
  month: number;
  dayNum: number;
  dateStr: string;
  timeStr: string;
  weekday: DayOfWeek;
} {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const year = Number(get('year'));
  const month = Number(get('month'));
  const dayNum = Number(get('day'));
  const hourRaw = get('hour');
  const hour = hourRaw === '24' ? '00' : hourRaw.padStart(2, '0');
  const minute = get('minute').padStart(2, '0');
  return {
    year,
    month,
    dayNum,
    dateStr: `${get('year')}-${get('month')}-${get('day')}`,
    timeStr: `${hour}:${minute}`,
    weekday: WEEKDAY_MAP[get('weekday')] || 'MON',
  };
}

function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

// Reglas de rotación referenciales (validadas por día de semana Lun–Vie)
const DIGIT_RULES: Record<string, Partial<Record<DayOfWeek, number[]>>> = {
  medellin: { MON: [6, 9], TUE: [5, 7], WED: [1, 8], THU: [0, 2], FRI: [3, 4] },
  cali: { MON: [3, 4], TUE: [5, 6], WED: [7, 8], THU: [9, 0], FRI: [1, 2] },
  bucaramanga: { MON: [1, 2], TUE: [3, 4], WED: [5, 6], THU: [7, 8], FRI: [9, 0] },
  cartagena: { MON: [1, 2], TUE: [3, 4], WED: [5, 6], THU: [7, 8], FRI: [9, 0] },
  pereira: { MON: [0, 1], TUE: [2, 3], WED: [4, 5], THU: [6, 7], FRI: [8, 9] },
};

export interface HolidayLookupResult {
  dates: Set<string>;
  source: 'api-colombia' | 'nager-date' | 'static-fallback';
}

export interface PicoPlacaEvaluation {
  status:
    | 'restricted_now'
    | 'restricted_today'
    | 'free'
    | 'holiday'
    | 'exempt'
    | 'disabled'
    | 'missing_plate';
  restrictedToday: boolean;
  restrictedNow: boolean;
  city: PicoPlacaCity;
  cityLabel: string;
  plate: string;
  digitChecked: number | null;
  digitRuleLabel: string | null;
  isHoliday: boolean;
  holidaySource: HolidayLookupResult['source'] | 'external-api';
  hoursLabel: string;
  reason: string;
  dateStr: string;
  timeStr: string;
  disclaimer: string;
}

export class PicoPlacaService {
  private holidayCache = new Map<number, HolidayLookupResult>();
  private fetchImpl: typeof fetch;
  private isMockFetch: boolean;
  private apiUrl: string;
  private apiKey: string;

  constructor(fetchImpl?: typeof fetch, apiUrl?: string, apiKey?: string) {
    this.fetchImpl = fetchImpl ?? globalThis.fetch;
    this.isMockFetch = Boolean(fetchImpl);
    this.apiUrl = (apiUrl !== undefined ? apiUrl : env.PICO_PLACA_API_URL).trim();
    this.apiKey = (apiKey !== undefined ? apiKey : env.PICO_PLACA_API_KEY).trim();
  }

  private getFetchOpts(): RequestInit {
    const opts: RequestInit = { headers: { Accept: 'application/json' } };
    if (!this.isMockFetch && typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal) {
      opts.signal = AbortSignal.timeout(4000);
    }
    return opts;
  }

  /**
   * Consulta festivos oficiales de Colombia (con caché anual en memoria):
   *  1. https://api-colombia.com/api/v1/Holiday/year/{year} (pública, sin API Key)
   *  2. https://date.nager.at/api/v3/PublicHolidays/{year}/CO (pública, sin API Key)
   *  3. Fallback estático de festivos fijos colombianos.
   */
  async getColombianHolidays(year: number): Promise<HolidayLookupResult> {
    const cached = this.holidayCache.get(year);
    if (cached) return cached;

    // 1. API-Colombia
    try {
      const res = await this.fetchImpl(
        `https://api-colombia.com/api/v1/Holiday/year/${year}`,
        this.getFetchOpts()
      );
      if (res.ok) {
        const data = (await res.json()) as Array<{ date?: unknown }>;
        if (Array.isArray(data) && data.length > 0) {
          const dates = new Set<string>();
          for (const item of data) {
            if (typeof item?.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.date)) {
              dates.add(item.date.slice(0, 10));
            }
          }
          if (dates.size > 0) {
            const result: HolidayLookupResult = { dates, source: 'api-colombia' };
            this.holidayCache.set(year, result);
            return result;
          }
        }
      }
    } catch {
      // Continuar al fallback secundario
    }

    // 2. Nager.Date
    try {
      const res = await this.fetchImpl(
        `https://date.nager.at/api/v3/PublicHolidays/${year}/CO`,
        this.getFetchOpts()
      );
      if (res.ok) {
        const data = (await res.json()) as Array<{ date?: unknown }>;
        if (Array.isArray(data) && data.length > 0) {
          const dates = new Set<string>();
          for (const item of data) {
            if (typeof item?.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(item.date)) {
              dates.add(item.date.slice(0, 10));
            }
          }
          if (dates.size > 0) {
            const result: HolidayLookupResult = { dates, source: 'nager-date' };
            this.holidayCache.set(year, result);
            return result;
          }
        }
      }
    } catch {
      // Continuar al fallback estático
    }

    // 3. Fallback estático de festivos fijos nacionales
    const dates = new Set<string>(FIXED_CO_HOLIDAYS.map((mmdd) => `${year}-${mmdd}`));
    return { dates, source: 'static-fallback' };
  }

  /**
   * Consulta opcional a una API externa de Pico y Placa (si PICO_PLACA_API_URL está definida).
   * Valida estrictamente la respuesta con Zod; cualquier fallo cae al motor local.
   */
  private async tryExternalPicoPlacaApi(params: {
    city: PicoPlacaCity;
    plate: string;
    vehicleType: VehicleType;
    dateStr: string;
  }): Promise<{ restricted: boolean; hours?: string; reason?: string } | null> {
    if (!this.apiUrl) return null;
    try {
      const url = new URL(this.apiUrl);
      url.searchParams.set('city', params.city);
      url.searchParams.set('plate', params.plate);
      url.searchParams.set('vehicleType', params.vehicleType);
      url.searchParams.set('date', params.dateStr);
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
      const opts: RequestInit = { headers };
      if (!this.isMockFetch && typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal) {
        opts.signal = AbortSignal.timeout(4000);
      }
      const res = await this.fetchImpl(url.toString(), opts);
      if (!res.ok) return null;
      const raw = await res.json();
      const parsed = EXTERNAL_PP_SCHEMA.safeParse(raw);
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  async evaluateForDevice(params: {
    plate: string | null | undefined;
    vehicleType: VehicleType;
    config: PicoPlacaConfigDTO | null;
    referenceDate?: Date;
  }): Promise<PicoPlacaEvaluation> {
    const refDate = params.referenceDate ?? new Date();
    const clock = getBogotaClock(refDate);
    const cfg = params.config;
    const city: PicoPlacaCity = cfg?.city ?? 'bogota';
    const cityMeta = CITY_MAP[city] || CITY_MAP.bogota;
    const startTime = cfg?.startTime || cityMeta.startTime;
    const endTime = cfg?.endTime || cityMeta.endTime;
    const hoursLabel = `${startTime}–${endTime}`;
    const parsed = extractColombianPlateDigits(params.plate);
    const disclaimer =
      'Reglas basadas en decretos municipales y festivos de Colombia (API-Colombia / Nager.Date). Verifica cambios cuatrimestrales de tu Alcaldía.';

    const base = {
      city,
      cityLabel: cityMeta.label,
      plate: parsed.raw,
      hoursLabel,
      dateStr: clock.dateStr,
      timeStr: clock.timeStr,
      disclaimer,
    };

    if (!cfg || !cfg.enabled) {
      return {
        ...base,
        status: 'disabled',
        restrictedToday: false,
        restrictedNow: false,
        digitChecked: null,
        digitRuleLabel: null,
        isHoliday: false,
        holidaySource: 'static-fallback',
        reason: 'Alerta de Pico y Placa desactivada para este vehículo.',
      };
    }

    if (cfg.exempt) {
      return {
        ...base,
        status: 'exempt',
        restrictedToday: false,
        restrictedNow: false,
        digitChecked: null,
        digitRuleLabel: null,
        isHoliday: false,
        holidaySource: 'static-fallback',
        reason: cfg.exemptReason
          ? `Vehículo exento: ${cfg.exemptReason}`
          : 'Vehículo marcado como exento (eléctrico, híbrido, permiso especial, etc.).',
      };
    }

    if (!parsed.valid) {
      return {
        ...base,
        status: 'missing_plate',
        restrictedToday: false,
        restrictedNow: false,
        digitChecked: null,
        digitRuleLabel: null,
        isHoliday: false,
        holidaySource: 'static-fallback',
        reason: 'Asigna una placa válida con números (ej. ABC-12F o KTR-901) para evaluar Pico y Placa.',
      };
    }

    const nowMins = timeToMinutes(clock.timeStr);
    const inSchedule = nowMins >= timeToMinutes(startTime) && nowMins <= timeToMinutes(endTime);

    // 1. Intentar API externa opcional si está configurada
    const ext = await this.tryExternalPicoPlacaApi({
      city,
      plate: parsed.raw,
      vehicleType: params.vehicleType,
      dateStr: clock.dateStr,
    });
    if (ext) {
      const restrictedToday = ext.restricted;
      const restrictedNow = restrictedToday && inSchedule;
      return {
        ...base,
        hoursLabel: ext.hours || hoursLabel,
        status: restrictedNow ? 'restricted_now' : restrictedToday ? 'restricted_today' : 'free',
        restrictedToday,
        restrictedNow,
        digitChecked: parsed.lastDigit,
        digitRuleLabel: 'API externa',
        isHoliday: false,
        holidaySource: 'external-api',
        reason:
          ext.reason ||
          (restrictedToday
            ? `Restricción reportada por API externa (${ext.hours || hoursLabel}).`
            : 'Sin restricción según API externa.'),
      };
    }

    // 2. Verificar festivos oficiales y fines de semana
    const holidays = await this.getColombianHolidays(clock.year);
    const isHoliday = holidays.dates.has(clock.dateStr);
    const isWeekend = clock.weekday === 'SAT' || clock.weekday === 'SUN';

    if (city === 'custom') {
      const customDays = cfg.customDays || [];
      const dayMatches = customDays.includes(clock.weekday);
      if (isHoliday) {
        return {
          ...base,
          status: 'holiday',
          restrictedToday: false,
          restrictedNow: false,
          digitChecked: parsed.lastDigit,
          digitRuleLabel: 'Regla personalizada',
          isHoliday: true,
          holidaySource: holidays.source,
          reason: `Hoy es festivo en Colombia (${clock.dateStr}). Sin Pico y Placa.`,
        };
      }
      const restrictedToday = dayMatches;
      const restrictedNow = restrictedToday && inSchedule;
      return {
        ...base,
        status: restrictedNow ? 'restricted_now' : restrictedToday ? 'restricted_today' : 'free',
        restrictedToday,
        restrictedNow,
        digitChecked: parsed.lastDigit,
        digitRuleLabel: 'Días personalizados',
        isHoliday: false,
        holidaySource: holidays.source,
        reason: restrictedToday
          ? `Aplica restricción personalizada hoy (${clock.weekday}) en horario ${hoursLabel}.`
          : 'Hoy no corresponde a tus días de restricción personalizados.',
      };
    }

    if (isWeekend) {
      return {
        ...base,
        status: 'free',
        restrictedToday: false,
        restrictedNow: false,
        digitChecked: parsed.lastDigit,
        digitRuleLabel: null,
        isHoliday: false,
        holidaySource: holidays.source,
        reason: 'Fin de semana: circula sin restricción habitual de Pico y Placa.',
      };
    }

    if (isHoliday) {
      return {
        ...base,
        status: 'holiday',
        restrictedToday: false,
        restrictedNow: false,
        digitChecked: parsed.lastDigit,
        digitRuleLabel: null,
        isHoliday: true,
        holidaySource: holidays.source,
        reason: `Hoy es día festivo en Colombia (${clock.dateStr}). Circula libre de Pico y Placa.`,
      };
    }

    // 3. Reglas locales por ciudad y tipo de vehículo
    const isMoto = params.vehicleType === 'moto';
    if (!cityMeta.motosApply && isMoto) {
      return {
        ...base,
        status: 'free',
        restrictedToday: false,
        restrictedNow: false,
        digitChecked: parsed.lastDigit,
        digitRuleLabel: 'Motos exentas',
        isHoliday: false,
        holidaySource: holidays.source,
        reason: `En ${cityMeta.label}, las motocicletas particulares están exentas habitualmente.`,
      };
    }

    if (city === 'barranquilla') {
      return {
        ...base,
        status: 'free',
        restrictedToday: false,
        restrictedNow: false,
        digitChecked: parsed.lastDigit,
        digitRuleLabel: 'Sin restricción general',
        isHoliday: false,
        holidaySource: holidays.source,
        reason: 'Barranquilla no tiene Pico y Placa general para particulares/motos. Usa modo Personalizado si aplica.',
      };
    }

    let restrictedToday = false;
    let digitChecked = parsed.lastDigit;
    let digitRuleLabel = 'Último dígito';
    let reason = 'Hoy circula libre de Pico y Placa.';

    if (city === 'bogota') {
      // Bogotá: días impares pueden circular 6,7,8,9,0 (restringe 1,2,3,4,5)
      //         días pares pueden circular 1,2,3,4,5 (restringe 6,7,8,9,0)
      const isOddDay = clock.dayNum % 2 === 1;
      const last = parsed.lastDigit!;
      const canCirculate = isOddDay ? [6, 7, 8, 9, 0].includes(last) : [1, 2, 3, 4, 5].includes(last);
      restrictedToday = !canCirculate;
      digitChecked = last;
      digitRuleLabel = `Último dígito (${last}) · día ${isOddDay ? 'impar' : 'par'}`;
      reason = restrictedToday
        ? `Hoy día ${isOddDay ? 'impar' : 'par'} (${clock.dateStr}) en Bogotá, placa terminada en ${last} TIENE Pico y Placa (${hoursLabel}).`
        : `Hoy día ${isOddDay ? 'impar' : 'par'} (${clock.dateStr}) en Bogotá, placa terminada en ${last} circula LIBRE.`;
    } else {
      const usesFirstDigit = isMoto && (city === 'medellin' || city === 'pereira');
      digitChecked = usesFirstDigit ? parsed.firstDigit : parsed.lastDigit;
      digitRuleLabel = usesFirstDigit
        ? `Primer dígito moto (${digitChecked})`
        : `Último dígito (${digitChecked})`;
      const cityRules = DIGIT_RULES[city] || {};
      const blockedDigits = cityRules[clock.weekday] || [];
      restrictedToday = digitChecked !== null && blockedDigits.includes(digitChecked);
      reason = restrictedToday
        ? `En ${cityMeta.label}, hoy (${clock.weekday}) tienen restricción dígitos [${blockedDigits.join(', ')}]. Tu vehículo (${digitChecked}) TIENE Pico y Placa (${hoursLabel}).`
        : `En ${cityMeta.label}, hoy (${clock.weekday}) tienen restricción dígitos [${blockedDigits.join(', ')}]. Tu vehículo (${digitChecked}) circula LIBRE.`;
    }

    const restrictedNow = restrictedToday && inSchedule;
    return {
      ...base,
      status: restrictedNow ? 'restricted_now' : restrictedToday ? 'restricted_today' : 'free',
      restrictedToday,
      restrictedNow,
      digitChecked,
      digitRuleLabel,
      isHoliday: false,
      holidaySource: holidays.source,
      reason,
    };
  }
}
