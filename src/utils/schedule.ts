import { ROUTE_BY_CODE } from '../data/platabusNetwork';
import { CorridaRecord, ScheduleMode, TripPlan } from '../types/transit';

export interface RouteServiceStatus {
  inService: boolean;
  statusLabel: 'En servicio' | 'Fuera de horario';
  firstRun: string;
  lastRun: string;
  firstMinutes: number;
  lastMinutes: number;
}

export interface OutOfServiceRouteNotice {
  routeCode: string;
  routeName: string;
  firstRun: string;
  lastRun: string;
  reason: 'antes' | 'despues';
}

export interface TripScheduleResult {
  mode: ScheduleMode;
  departureMinutes: number;
  arrivalMinutes: number;
  departureLabel: string;
  arrivalLabel: string;
  isOutOfService: boolean;
  outOfServiceRoutes: OutOfServiceRouteNotice[];
  dayShiftNotice: string | null;
}

export function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null;
  }
  return h * 60 + m;
}

export function formatMinutesToHHMM(rawMinutes: number): string {
  const normalized = ((Math.round(rawMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getCurrentHHMM(nowDate = new Date()): string {
  return formatMinutesToHHMM(nowDate.getHours() * 60 + nowDate.getMinutes());
}

/**
 * Checks whether a route is operating at the given minute-of-day (handles overnight wrap gracefully).
 */
export function getRouteServiceStatus(
  firstRun: string,
  lastRun: string,
  atMinutes: number
): RouteServiceStatus {
  const firstMinutes = parseTimeToMinutes(firstRun) ?? 360;
  const lastMinutes = parseTimeToMinutes(lastRun) ?? 1320;
  const minMod = ((Math.round(atMinutes) % 1440) + 1440) % 1440;

  const inService =
    lastMinutes >= firstMinutes
      ? minMod >= firstMinutes && minMod <= lastMinutes
      : minMod >= firstMinutes || minMod <= lastMinutes;

  return {
    inService,
    statusLabel: inService ? 'En servicio' : 'Fuera de horario',
    firstRun,
    lastRun,
    firstMinutes,
    lastMinutes,
  };
}

/**
 * Computes estimated departure and arrival clock times for a calculated trip
 * and flags any route whose operating hours exclude the scheduled boarding window.
 */
export function computeTripSchedule(
  plan: TripPlan,
  mode: ScheduleMode,
  timeValue: string,
  liveCorridas: Record<string, CorridaRecord> = {},
  nowDate = new Date()
): TripScheduleResult {
  const nowMinutes = nowDate.getHours() * 60 + nowDate.getMinutes();
  const parsedInput = parseTimeToMinutes(timeValue);
  const totalMin = Math.max(1, Math.round(plan.totalEstimatedMin));

  let departureMinutes = nowMinutes;
  let arrivalMinutes = nowMinutes + totalMin;

  if (mode === 'depart_at' && parsedInput !== null) {
    departureMinutes = parsedInput;
    arrivalMinutes = parsedInput + totalMin;
  } else if (mode === 'arrive_by' && parsedInput !== null) {
    arrivalMinutes = parsedInput;
    departureMinutes = parsedInput - totalMin;
  }

  let dayShiftNotice: string | null = null;
  if (mode === 'arrive_by' && departureMinutes < 0) {
    dayShiftNotice = 'Para llegar a esa hora, el viaje iniciaría el día anterior.';
  } else if (arrivalMinutes >= 1440) {
    dayShiftNotice = 'La llegada estimada cruza la medianoche (día siguiente).';
  }

  const outOfServiceRoutes: OutOfServiceRouteNotice[] = [];
  const seenCodes = new Set<string>();
  let cursorMinutes = departureMinutes;

  for (const seg of plan.segments) {
    if (seg.type === 'walk') {
      cursorMinutes += Math.max(1, seg.estimatedWalkMin);
      continue;
    }

    const boardMinMod = ((Math.round(cursorMinutes) % 1440) + 1440) % 1440;
    const meta = ROUTE_BY_CODE[seg.routeCode];
    const corrida = liveCorridas[seg.routeCode];
    const firstRun = corrida?.firstRun ?? meta?.firstRun ?? '06:00';
    const lastRun = corrida?.lastRun ?? meta?.lastRun ?? '22:00';
    const routeName = corrida?.routeName || seg.routeName;
    const svc = getRouteServiceStatus(firstRun, lastRun, boardMinMod);

    if (!svc.inService && !seenCodes.has(seg.routeCode)) {
      seenCodes.add(seg.routeCode);
      const reason: 'antes' | 'despues' =
        boardMinMod < svc.firstMinutes ? 'antes' : 'despues';
      outOfServiceRoutes.push({
        routeCode: seg.routeCode,
        routeName,
        firstRun,
        lastRun,
        reason,
      });
    }

    cursorMinutes += Math.max(0, seg.estimatedWaitMin) + Math.max(1, seg.estimatedRideMin);
  }

  return {
    mode,
    departureMinutes,
    arrivalMinutes,
    departureLabel: formatMinutesToHHMM(departureMinutes),
    arrivalLabel: formatMinutesToHHMM(arrivalMinutes),
    isOutOfService: outOfServiceRoutes.length > 0,
    outOfServiceRoutes,
    dayShiftNotice,
  };
}
