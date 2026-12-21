import {
  AnnouncementSeverity,
  CorridaRecord,
  CorridaStatus,
  RouteMeta,
  SuggestionCategory,
  SuggestionRecord,
  SuggestionStatus,
} from '../types/transit';
import { normalizeRouteFilterText } from './routeSelection';

export type FrequencyPresetMode = 'pico' | 'valle' | 'normal_base';

export interface AnnouncementTemplate {
  id: string;
  label: string;
  title: string;
  message: string;
  severity: AnnouncementSeverity;
  waitMinutes: number;
  colonia: string;
  routes: string[];
}

export const ANNOUNCEMENT_TEMPLATES: AnnouncementTemplate[] = [
  {
    id: 'boulevard_lluvia',
    label: 'Tráfico / Lluvia Boulevard',
    title: 'Circulación lenta en Boulevard Metropolitano',
    message:
      'Por carga vehicular y lluvia en el corredor principal, las unidades presentan demoras aproximadas de 10 a 15 minutos. Toma precauciones.',
    severity: 'demora',
    waitMinutes: 15,
    colonia: 'Boulevard · Tres Cruces · Centro',
    routes: ['TR1', 'TR2', 'AL01', 'AL02'],
  },
  {
    id: 'centro_evento',
    label: 'Cierre en Centro Histórico',
    title: 'Desvío temporal en primer cuadro del Centro',
    message:
      'Cierre vial temporal en Avenida Hidalgo y calles aledañas. Las unidades utilizan vías alternas alrededor de Plaza de Armas y González Ortega.',
    severity: 'critico',
    waitMinutes: 20,
    colonia: 'Centro Histórico Zacatecas',
    routes: ['AL01', 'AL02', 'AL03', 'AL04', 'AL05', 'AL07', 'AL08', 'AL09'],
  },
  {
    id: 'guadalupe_siglo21',
    label: 'Demora en Zona Guadalupe',
    title: 'Carga vial en Calzada Siglo XXI y Guadalupe',
    message:
      'Tráfico moderado rumbo a Terminal Guadalupe y fraccionamientos de oriente. Algunas alimentadoras ajustan su tiempo de retorno.',
    severity: 'demora',
    waitMinutes: 18,
    colonia: 'Siglo XXI · Guadalupe Oriente',
    routes: ['TR1', 'TR2', 'AL11', 'AL12', 'AL13', 'AL15', 'AL16', 'AL17', 'AL18'],
  },
  {
    id: 'red_completa_info',
    label: 'Aviso General (30 rutas)',
    title: 'Operación especial en toda la red PlataBús',
    message:
      'Servicio gratuito activo en las 30 rutas Troncales, Alimentadoras, Auxiliares, Aeropuerto y Suburbanas. Revisa los horarios de última corrida antes de abordar.',
    severity: 'info',
    waitMinutes: 0,
    colonia: 'Zacatecas, Guadalupe, Aeropuerto, Trancoso y Tacoaleche',
    routes: [
      'TR1', 'TR2',
      'AL01', 'AL02', 'AL03', 'AL04', 'AL05', 'AL06', 'AL07', 'AL08', 'AL09', 'AL10',
      'AL11', 'AL12', 'AL13', 'AL14', 'AL15', 'AL16', 'AL17', 'AL18', 'AL19', 'AL20',
      'AL21', 'AL22', 'AL23', 'AL24', 'AL25',
      'SU01', 'TRAN01', 'TACO01',
    ],
  },
];

export interface BulkPresetEntry {
  routeCode: string;
  routeName: string;
  category: 'troncal' | 'alimentadora' | 'aeropuerto' | 'suburbana';
  frequencyMinutes: number;
  firstRun: string;
  lastRun: string;
  status: CorridaStatus;
  note: string;
}

export function buildBulkPresetEntries(
  mode: FrequencyPresetMode,
  catalog: RouteMeta[],
  liveCorridas: Record<string, CorridaRecord>
): BulkPresetEntry[] {
  return catalog.map((route) => {
    const live = liveCorridas[route.code];
    const baseName = (live?.routeName || route.name).slice(0, 120);
    const firstRun = live?.firstRun ?? route.firstRun;
    const lastRun = live?.lastRun ?? route.lastRun;

    if (mode === 'pico') {
      return {
        routeCode: route.code,
        routeName: baseName,
        category: route.category,
        frequencyMinutes:
          route.category === 'troncal'
            ? 6
            : route.category === 'aeropuerto' || route.category === 'suburbana'
              ? 30
              : 10,
        firstRun,
        lastRun,
        status: 'normal',
        note: 'Refuerzo de hora pico: mayor frecuencia de unidades en circulación.',
      };
    }

    if (mode === 'valle') {
      return {
        routeCode: route.code,
        routeName: baseName,
        category: route.category,
        frequencyMinutes:
          route.category === 'troncal'
            ? 12
            : route.category === 'aeropuerto' || route.category === 'suburbana'
              ? 45
              : 20,
        firstRun,
        lastRun,
        status: 'normal',
        note: 'Horario valle / fin de semana con paso espaciado.',
      };
    }

    return {
      routeCode: route.code,
      routeName: route.name.slice(0, 120),
      category: route.category,
      frequencyMinutes: route.defaultFrequencyMin,
      firstRun: route.firstRun,
      lastRun: route.lastRun,
      status: 'normal',
      note: 'Operación regular conforme a horario programado.',
    };
  });
}

export function filterAdminSuggestions(
  suggestions: SuggestionRecord[],
  statusFilter: SuggestionStatus | 'todas',
  categoryFilter: SuggestionCategory | 'todas',
  query: string
): SuggestionRecord[] {
  const q = normalizeRouteFilterText(query);
  return suggestions.filter((s) => {
    if (statusFilter !== 'todas' && s.status !== statusFilter) return false;
    if (categoryFilter !== 'todas' && s.category !== categoryFilter) return false;
    if (!q) return true;
    return (
      normalizeRouteFilterText(s.title).includes(q) ||
      normalizeRouteFilterText(s.message).includes(q) ||
      normalizeRouteFilterText(s.authorName).includes(q) ||
      normalizeRouteFilterText(s.adminNote).includes(q)
    );
  });
}

export function suggestionToAnnouncementDraft(suggestion: SuggestionRecord): {
  title: string;
  message: string;
  severity: AnnouncementSeverity;
  colonia: string;
} {
  return {
    title: suggestion.title.trim().slice(0, 120),
    message: suggestion.message.trim().slice(0, 600),
    severity: suggestion.category === 'rutas' ? 'demora' : 'info',
    colonia: suggestion.authorName.trim().slice(0, 100),
  };
}

export function formatLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

