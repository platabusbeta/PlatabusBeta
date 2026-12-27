import {
  AccessibilitySettings,
  CorridaRecord,
  RouteCategory,
  RoutingPreference,
  ScheduleMode,
  SpeechRateOption,
  Stop,
  TextScaleMode,
  TripPlan,
} from '../types/transit';

export const ACCESSIBILITY_STORAGE_KEY = 'platabus_accessibility_v1';

export const SUPPORT_PHONE_DISPLAY = '492 491 5000';
export const SUPPORT_PHONE_HREF = 'tel:4924915000';

export const DEFAULT_ACCESSIBILITY_SETTINGS: AccessibilitySettings = {
  textScale: 'normal',
  simpleMode: false,
  speechRate: 0.95,
  autoRead: false,
};

export const TEXT_SCALE_OPTIONS: Array<{
  value: TextScaleMode;
  shortLabel: string;
  label: string;
  description: string;
}> = [
  {
    value: 'normal',
    shortLabel: 'A',
    label: 'Normal',
    description: 'Tamaño estándar (100%)',
  },
  {
    value: 'grande',
    shortLabel: 'A+',
    label: 'Grande',
    description: 'Lectura cómoda (115%)',
  },
  {
    value: 'extra',
    shortLabel: 'A++',
    label: 'Extra grande',
    description: 'Máxima legibilidad (130%)',
  },
];

export const SPEECH_RATE_OPTIONS: Array<{
  value: SpeechRateOption;
  label: string;
  description: string;
}> = [
  { value: 0.75, label: 'Lenta', description: 'Más pausada (0.75x)' },
  { value: 0.95, label: 'Normal', description: 'Ritmo natural (0.95x)' },
  { value: 1.15, label: 'Rápida', description: 'Ágil (1.15x)' },
];

export function isValidTextScale(val: unknown): val is TextScaleMode {
  return val === 'normal' || val === 'grande' || val === 'extra';
}

export function isValidSpeechRate(val: unknown): val is SpeechRateOption {
  return val === 0.75 || val === 0.95 || val === 1.15;
}

export function loadAccessibilitySettings(): AccessibilitySettings {
  try {
    const raw = localStorage.getItem(ACCESSIBILITY_STORAGE_KEY);
    if (!raw) return DEFAULT_ACCESSIBILITY_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AccessibilitySettings>;
    return {
      textScale: isValidTextScale(parsed.textScale)
        ? parsed.textScale
        : DEFAULT_ACCESSIBILITY_SETTINGS.textScale,
      simpleMode:
        typeof parsed.simpleMode === 'boolean'
          ? parsed.simpleMode
          : DEFAULT_ACCESSIBILITY_SETTINGS.simpleMode,
      speechRate: isValidSpeechRate(parsed.speechRate)
        ? parsed.speechRate
        : DEFAULT_ACCESSIBILITY_SETTINGS.speechRate,
      autoRead:
        typeof parsed.autoRead === 'boolean'
          ? parsed.autoRead
          : DEFAULT_ACCESSIBILITY_SETTINGS.autoRead,
    };
  } catch {
    return DEFAULT_ACCESSIBILITY_SETTINGS;
  }
}

export function saveAccessibilitySettings(settings: AccessibilitySettings): void {
  try {
    localStorage.setItem(ACCESSIBILITY_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

const ALIMENTADORA_COLOR_LABEL_MAP: Record<string, string> = {
  AL01: 'Turquesa',
  AL02: 'Cian',
  AL03: 'Violeta',
  AL04: 'Rosa fuerte',
  AL05: 'Carmesí',
  AL06: 'Morado',
  AL07: 'Aguamarina oscuro',
  AL08: 'Fucsia',
  AL09: 'Frambuesa',
  AL10: 'Púrpura',
  AL11: 'Magenta oscuro',
  AL12: 'Vino',
  AL13: 'Petróleo',
  AL14: 'Lavanda intenso',
  AL15: 'Rosa mexicano',
  AL16: 'Rubí',
  AL17: 'Uva',
  AL18: 'Aqua',
  AL19: 'Orquídea',
  AL20: 'Bugambilia',
  AL21: 'Jade oscuro',
  AL22: 'Amatista',
  AL23: 'Cereza',
  AL24: 'Ciruela',
  AL25: 'Dorado mostaza',
};

/**
 * Returns an explicit Spanish color label so route identity never relies on hue alone.
 */
export function getRouteColorName(routeCode: string, category: RouteCategory): string {
  if (category === 'troncal') return 'Verde turquesa';
  if (category === 'aeropuerto') return 'Negro aeropuerto';
  if (category === 'suburbana') {
    return routeCode === 'TACO01' ? 'Naranja suburbano' : 'Azul suburbano';
  }
  return ALIMENTADORA_COLOR_LABEL_MAP[routeCode] ?? 'Multicolor';
}

/**
 * Formats a plain-Spanish stop accessibility tag when available.
 */
export function getStopAccessibilityLabel(stop: Stop): string | null {
  if (stop.isTerminal) return 'Terminal oficial con rampa';
  if (stop.accessible) return 'Parada oficial con rampa';
  return null;
}

function formatDistancePlain(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

export interface ShareTripOptions {
  departureLabel?: string;
  arrivalLabel?: string;
  shareUrl?: string;
}

/**
 * Builds a plain-Spanish WhatsApp message summarizing the trip for family members.
 */
export function buildWhatsAppTripMessage(
  plan: TripPlan,
  stops: Stop[],
  liveCorridas: Record<string, CorridaRecord> = {},
  options: ShareTripOptions = {}
): string {
  const origin = stops[plan.originStopIdx];
  const dest = stops[plan.destStopIdx];
  const lines: string[] = [
    'Mi viaje en PlataBús (Gratis $0.00 MXN)',
    `De: ${origin?.name ?? 'Origen'}`,
    `A: ${dest?.name ?? 'Destino'}`,
    `Tiempo aproximado: ${plan.totalEstimatedMin} min`,
  ];

  if (options.departureLabel && options.arrivalLabel) {
    lines.push(`Salida: ${options.departureLabel} · Llegada: ${options.arrivalLabel}`);
  }

  lines.push(
    plan.transfers === 0
      ? 'Viaje directo (sin transbordos)'
      : `Transbordos: ${plan.transfers}`,
    '',
    'Pasos:'
  );

  plan.segments.forEach((seg, idx) => {
    const step = idx + 1;
    if (seg.type === 'walk') {
      const fromName = stops[seg.fromStopIdx]?.name ?? 'origen';
      const toName = stops[seg.toStopIdx]?.name ?? 'parada';
      lines.push(
        `${step}. Caminar ${formatDistancePlain(seg.distanceMeters)} (${seg.estimatedWalkMin} min): de ${fromName} a ${toName}.`
      );
    } else {
      const colorName = getRouteColorName(seg.routeCode, seg.category);
      const fromName = stops[seg.fromStopIdx]?.name ?? 'parada de subida';
      const toName = stops[seg.toStopIdx]?.name ?? 'parada de bajada';
      const routeName = liveCorridas[seg.routeCode]?.routeName || seg.routeName;
      lines.push(
        `${step}. Tomar camión ${colorName} (${seg.routeCode} - ${routeName}). Subir en: ${fromName}. Bajar en: ${toName} (~${seg.estimatedRideMin} min).`
      );
    }
  });

  if (options.shareUrl) {
    lines.push('');
    lines.push(`Ver ruta en el mapa: ${options.shareUrl}`);
  }

  lines.push('');
  lines.push(`Atención ciudadana PlataBús: ${SUPPORT_PHONE_DISPLAY}`);
  return lines.join('\n');
}

export function buildWhatsAppTripUrl(
  plan: TripPlan,
  stops: Stop[],
  liveCorridas: Record<string, CorridaRecord> = {},
  options: ShareTripOptions = {}
): string {
  const text = buildWhatsAppTripMessage(plan, stops, liveCorridas, options);
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function buildDirectTripShareUrl(
  originUrl: string,
  originCode: string,
  destCode: string,
  preference: RoutingPreference,
  scheduleMode: ScheduleMode = 'now',
  scheduleTime = ''
): string {
  const url = new URL(originUrl);
  url.search = '';
  url.hash = '';
  url.searchParams.set('origen', originCode);
  url.searchParams.set('destino', destCode);
  url.searchParams.set('pref', preference);
  if (scheduleMode !== 'now' && scheduleTime) {
    url.searchParams.set('modo', scheduleMode);
    url.searchParams.set('hora', scheduleTime);
  }
  return url.toString();
}

export function parseDirectTripParams(search: string): {
  originCode: string;
  destCode: string;
  preference: RoutingPreference;
  scheduleMode: ScheduleMode;
  scheduleTime: string;
} | null {
  const params = new URLSearchParams(search);
  const originCode = params.get('origen')?.trim() ?? '';
  const destCode = params.get('destino')?.trim() ?? '';
  if (!originCode || !destCode) return null;

  const rawPref = params.get('pref');
  const preference: RoutingPreference =
    rawPref === 'balanced' ||
    rawPref === 'fewest_transfers' ||
    rawPref === 'fastest' ||
    rawPref === 'least_walking'
      ? rawPref
      : 'balanced';

  const rawMode = params.get('modo');
  const scheduleMode: ScheduleMode =
    rawMode === 'depart_at' || rawMode === 'arrive_by' ? rawMode : 'now';

  const scheduleTime = params.get('hora')?.trim() ?? '';

  return {
    originCode,
    destCode,
    preference,
    scheduleMode,
    scheduleTime,
  };
}
