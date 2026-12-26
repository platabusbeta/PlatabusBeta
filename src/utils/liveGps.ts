import { getRouteColor, PLATABUS_NETWORK, ROUTE_BY_CODE } from '../data/platabusNetwork';
import { CorridaRecord, TripPlan } from '../types/transit';
import { getRouteColorName } from './accessibility';
import { findNearestStops, haversineMeters, planTrip } from './routing';
import { getRouteServiceStatus } from './schedule';

export type LiveGuidanceStage =
  | 'walk_to_stop'
  | 'board_now'
  | 'on_ride'
  | 'approaching_alight'
  | 'alight_now'
  | 'walk_transfer'
  | 'walk_to_dest'
  | 'arrived'
  | 'off_route';

export interface LiveTripGuidance {
  stage: LiveGuidanceStage;
  headline: string;
  detail: string;
  actionBadge: string;
  accentColor: string;
  routeCode: string | null;
  targetStopIdx: number;
  targetStopName: string;
  remainingMeters: number;
  remainingMin: number;
  segmentIndex: number;
  totalSegments: number;
  progressPct: number;
  offRoute: boolean;
  speechKey: string;
  speechText: string;
  frequencyMin: number | null;
  inService: boolean | null;
}

export interface NearbyRouteOption {
  code: string;
  name: string;
  color: string;
  colorName: string;
  frequencyMin: number;
  firstRun: string;
  lastRun: string;
  inService: boolean;
  statusLabel: string;
}

export interface NearbyBoardingStop {
  stopIdx: number;
  stopCode: string;
  stopName: string;
  distanceMeters: number;
  walkMin: number;
  routes: NearbyRouteOption[];
}

function minDistanceToPolyline(
  point: [number, number],
  line: [number, number][]
): { distMeters: number; closestIdx: number } {
  if (line.length === 0) return { distMeters: Infinity, closestIdx: 0 };
  if (line.length === 1) {
    return { distMeters: haversineMeters(point, line[0]), closestIdx: 0 };
  }

  const ky = 111320;
  const kx = ky * Math.cos((point[0] * Math.PI) / 180);
  let bestDist = Infinity;
  let bestIdx = 0;

  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i];
    const b = line[i + 1];
    const ax = (a[1] - point[1]) * kx;
    const ay = (a[0] - point[0]) * ky;
    const bx = (b[1] - point[1]) * kx;
    const by = (b[0] - point[0]) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = t >= 0.5 ? i + 1 : i;
    }
  }

  return { distMeters: bestDist, closestIdx: bestIdx };
}

function remainingPolylineMeters(
  line: [number, number][],
  fromIdx: number
): number {
  let sum = 0;
  for (let i = Math.max(0, fromIdx); i < line.length - 1; i++) {
    sum += haversineMeters(line[i], line[i + 1]);
  }
  return sum;
}

function getRouteLiveInfo(
  code: string,
  liveCorridas: Record<string, CorridaRecord>,
  nowMin: number
) {
  const meta = ROUTE_BY_CODE[code];
  const live = liveCorridas[code];
  const frequencyMin = live?.frequencyMinutes ?? meta?.defaultFrequencyMin ?? 15;
  const firstRun = live?.firstRun ?? meta?.firstRun ?? '06:00';
  const lastRun = live?.lastRun ?? meta?.lastRun ?? '22:00';
  const svc = getRouteServiceStatus(firstRun, lastRun, nowMin);
  const category = meta?.category ?? 'alimentadora';
  return {
    code,
    name: live?.routeName || meta?.name || code,
    color: getRouteColor(code, category),
    colorName: getRouteColorName(code, category),
    frequencyMin,
    firstRun,
    lastRun,
    inService: svc.inService,
    statusLabel: svc.statusLabel,
  };
}

function stopHasNonSuburbanRoute(stop: { traces: number[] }): boolean {
  return stop.traces.some((ti) => {
    const tr = PLATABUS_NETWORK.traces[ti];
    return Boolean(tr && tr.category !== 'suburbana');
  });
}

export function evaluateNearbyBoarding(
  lat: number,
  lng: number,
  liveCorridas: Record<string, CorridaRecord>,
  limitStops = 3,
  nowDate = new Date(),
  excludeSuburban = true
): NearbyBoardingStop[] {
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  const candidates = findNearestStops(lat, lng, excludeSuburban ? Math.max(limitStops * 6, 20) : limitStops);
  const out: NearbyBoardingStop[] = [];

  for (const item of candidates) {
    const seenCodes = new Set<string>();
    const routes: NearbyRouteOption[] = [];

    for (const ti of item.stop.traces) {
      const tr = PLATABUS_NETWORK.traces[ti];
      if (!tr || seenCodes.has(tr.code)) continue;
      if (excludeSuburban && tr.category === 'suburbana') continue;
      seenCodes.add(tr.code);
      routes.push(getRouteLiveInfo(tr.code, liveCorridas, nowMin));
    }

    if (routes.length === 0) continue;

    const walkMin = Math.max(1, Math.round(item.distanceMeters / 72));
    out.push({
      stopIdx: item.stopIdx,
      stopCode: item.stop.code,
      stopName: item.stop.name,
      distanceMeters: Math.round(item.distanceMeters),
      walkMin,
      routes,
    });
    if (out.length >= limitStops) break;
  }

  return out;
}

function fmtDist(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.max(0, Math.round(meters))} m`;
}

export function evaluateLiveTripGuidance(
  plan: TripPlan,
  lat: number,
  lng: number,
  liveCorridas: Record<string, CorridaRecord>,
  nowDate = new Date()
): LiveTripGuidance {
  const userPt: [number, number] = [lat, lng];
  const stops = PLATABUS_NETWORK.stops;
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  const walkSpeed =
    plan.walkSpeedMPerMin && plan.walkSpeedMPerMin > 0
      ? plan.walkSpeedMPerMin
      : 72;

  const destStopIdx = plan.destStopIdx;
  const destStop = stops[destStopIdx];
  const distToDest = haversineMeters(userPt, destStop.ll);

  if (distToDest <= 80) {
    return {
      stage: 'arrived',
      headline: `Llegaste a ${destStop.name}`,
      detail: 'Estás a pocos pasos de tu destino final.',
      actionBadge: 'Destino alcanzado',
      accentColor: '#16A34A',
      routeCode: null,
      targetStopIdx: destStopIdx,
      targetStopName: destStop.name,
      remainingMeters: Math.round(distToDest),
      remainingMin: 0,
      segmentIndex: plan.segments.length - 1,
      totalSegments: plan.segments.length,
      progressPct: 100,
      offRoute: false,
      speechKey: `arrived-${destStop.code}`,
      speechText: `Llegaste a tu destino, ${destStop.name}.`,
      frequencyMin: null,
      inService: null,
    };
  }

  // Check if user hasn't reached the first segment yet (walking from real GPS to origin stop)
  const firstSeg = plan.segments[0];
  const firstStopIdx = plan.originStopIdx;
  const firstStop = stops[firstStopIdx];
  const distToOrigin = haversineMeters(userPt, firstStop.ll);
  const firstRide = plan.segments.find((s) => s.type === 'ride');

  // Evaluate closest segment across the plan
  let bestSegIdx = 0;
  let bestDist = Infinity;
  let bestVertexIdx = 0;

  plan.segments.forEach((seg, idx) => {
    const line: [number, number][] =
      seg.type === 'walk'
        ? seg.path && seg.path.length >= 2
          ? seg.path
          : [stops[seg.fromStopIdx].ll, stops[seg.toStopIdx].ll]
        : seg.line;
    const hit = minDistanceToPolyline(userPt, line);
    if (hit.distMeters < bestDist) {
      bestDist = hit.distMeters;
      bestSegIdx = idx;
      bestVertexIdx = hit.closestIdx;
    }
  });

  // Allow generous walk-to-origin radius before flagging off-route
  const firstRideInfo =
    firstRide && firstRide.type === 'ride'
      ? getRouteLiveInfo(firstRide.routeCode, liveCorridas, nowMin)
      : null;

  if (bestDist > 260 && distToOrigin > 1200) {
    return {
      stage: 'off_route',
      headline: 'Te alejaste de la ruta',
      detail: `Estás a ${fmtDist(Math.min(bestDist, distToOrigin))} del trayecto. Recalcula para ver qué agarrar desde aquí.`,
      actionBadge: 'Fuera de ruta',
      accentColor: '#D97706',
      routeCode: firstRideInfo?.code ?? null,
      targetStopIdx: destStopIdx,
      targetStopName: destStop.name,
      remainingMeters: Math.round(distToDest),
      remainingMin: Math.max(1, Math.round(distToDest / 220)),
      segmentIndex: bestSegIdx,
      totalSegments: plan.segments.length,
      progressPct: Math.max(0, Math.min(95, Math.round((bestSegIdx / Math.max(1, plan.segments.length)) * 100))),
      offRoute: true,
      speechKey: `offroute-${bestSegIdx}`,
      speechText: `Te alejaste de la ruta planeada. Puedes presionar Recalcular desde aquí para obtener una nueva ruta.`,
      frequencyMin: null,
      inService: null,
    };
  }

  // If still approaching the initial stop (or right beside it) before the first ride
  if (
    firstSeg &&
    firstRideInfo &&
    bestSegIdx === 0 &&
    firstSeg.type === 'ride' &&
    distToOrigin > 45 &&
    (distToOrigin < bestDist + 80 || distToOrigin <= 1200)
  ) {
    const walkMin = Math.max(1, Math.round(distToOrigin / walkSpeed));
    return {
      stage: 'walk_to_stop',
      headline: `Camina ${fmtDist(distToOrigin)} a ${firstStop.name}`,
      detail: `Ahí aborda ${firstRideInfo.code} (${firstRideInfo.colorName}) · Cada ${firstRideInfo.frequencyMin} min`,
      actionBadge: `Ir a parada · ~${walkMin} min`,
      accentColor: '#00736B',
      routeCode: firstRideInfo.code,
      targetStopIdx: firstStopIdx,
      targetStopName: firstStop.name,
      remainingMeters: Math.round(distToOrigin),
      remainingMin: walkMin,
      segmentIndex: 0,
      totalSegments: plan.segments.length,
      progressPct: 5,
      offRoute: false,
      speechKey: `walk-origin-${firstStop.code}`,
      speechText: `Camina ${fmtDist(distToOrigin)} hacia la parada ${firstStop.name} para abordar la ruta ${firstRideInfo.code} de color ${firstRideInfo.colorName}.`,
      frequencyMin: firstRideInfo.frequencyMin,
      inService: firstRideInfo.inService,
    };
  }

  const seg = plan.segments[bestSegIdx];
  const baseProgress = (bestSegIdx / Math.max(1, plan.segments.length)) * 100;
  const segSpan = 100 / Math.max(1, plan.segments.length);

  if (seg.type === 'walk') {
    const targetStop = stops[seg.toStopIdx];
    const distToTarget = haversineMeters(userPt, targetStop.ll);
    const walkMin = Math.max(1, Math.round(distToTarget / walkSpeed));
    const nextRide = plan.segments.slice(bestSegIdx + 1).find((s) => s.type === 'ride');
    const nextRideInfo =
      nextRide && nextRide.type === 'ride'
        ? getRouteLiveInfo(nextRide.routeCode, liveCorridas, nowMin)
        : null;
    const isFinalWalk = !nextRideInfo;
    const fracDone = seg.distanceMeters > 0 ? 1 - Math.min(1, distToTarget / seg.distanceMeters) : 0.5;

    if (!isFinalWalk && nextRideInfo && distToTarget <= 45) {
      return {
        stage: 'board_now',
        headline: `Aborda ${nextRideInfo.code} (${nextRideInfo.colorName})`,
        detail: `En ${targetStop.name} · ${nextRideInfo.name} · Cada ${nextRideInfo.frequencyMin} min`,
        actionBadge: nextRideInfo.inService ? 'Aborda aquí' : 'Fuera de horario',
        accentColor: nextRideInfo.color,
        routeCode: nextRideInfo.code,
        targetStopIdx: seg.toStopIdx,
        targetStopName: targetStop.name,
        remainingMeters: Math.round(distToTarget),
        remainingMin: nextRideInfo.frequencyMin,
        segmentIndex: bestSegIdx,
        totalSegments: plan.segments.length,
        progressPct: Math.round(baseProgress + segSpan * 0.9),
        offRoute: false,
        speechKey: `board-${nextRideInfo.code}-${targetStop.code}`,
        speechText: `Ya estás en ${targetStop.name}. Aborda la ruta ${nextRideInfo.code} de color ${nextRideInfo.colorName}. Pasa cada ${nextRideInfo.frequencyMin} minutos.`,
        frequencyMin: nextRideInfo.frequencyMin,
        inService: nextRideInfo.inService,
      };
    }

    return {
      stage: isFinalWalk ? 'walk_to_dest' : bestSegIdx === 0 ? 'walk_to_stop' : 'walk_transfer',
      headline: isFinalWalk
        ? `Camina a tu destino (${fmtDist(distToTarget)})`
        : `Camina a ${targetStop.name} (${fmtDist(distToTarget)})`,
      detail: nextRideInfo
        ? `Para abordar ${nextRideInfo.code} (${nextRideInfo.colorName}) · Cada ${nextRideInfo.frequencyMin} min`
        : `Aprox. ${walkMin} min a pie`,
      actionBadge: isFinalWalk ? 'Tramo final a pie' : bestSegIdx === 0 ? 'Hacia la parada' : 'Transbordo a pie',
      accentColor: '#D97706',
      routeCode: nextRideInfo?.code ?? null,
      targetStopIdx: seg.toStopIdx,
      targetStopName: targetStop.name,
      remainingMeters: Math.round(distToTarget),
      remainingMin: walkMin,
      segmentIndex: bestSegIdx,
      totalSegments: plan.segments.length,
      progressPct: Math.round(baseProgress + segSpan * Math.max(0.05, fracDone)),
      offRoute: false,
      speechKey: `walk-seg-${bestSegIdx}-${targetStop.code}`,
      speechText: isFinalWalk
        ? `Camina ${fmtDist(distToTarget)} hasta tu destino ${targetStop.name}.`
        : `Camina ${fmtDist(distToTarget)} hacia ${targetStop.name} para abordar ${nextRideInfo?.code ?? 'el camión'}.`,
      frequencyMin: nextRideInfo?.frequencyMin ?? null,
      inService: nextRideInfo?.inService ?? null,
    };
  }

  // Ride segment
  const boardStop = stops[seg.fromStopIdx];
  const alightStop = stops[seg.toStopIdx];
  const distToBoard = haversineMeters(userPt, boardStop.ll);
  const distToAlight = haversineMeters(userPt, alightStop.ll);
  const rideInfo = getRouteLiveInfo(seg.routeCode, liveCorridas, nowMin);
  const remRideMeters = Math.max(distToAlight, remainingPolylineMeters(seg.line, bestVertexIdx));
  const remRideMin = Math.max(1, Math.round((remRideMeters / Math.max(1, seg.distanceMeters)) * seg.estimatedRideMin));
  const fracDone = seg.distanceMeters > 0 ? 1 - Math.min(1, remRideMeters / seg.distanceMeters) : 0;

  if (distToBoard <= 45 && fracDone <= 0.12) {
    return {
      stage: 'board_now',
      headline: `Aborda ${rideInfo.code} (${rideInfo.colorName})`,
      detail: `Hacia ${alightStop.name} · Cada ${rideInfo.frequencyMin} min (${rideInfo.statusLabel})`,
      actionBadge: rideInfo.inService ? 'En la parada' : 'Fuera de horario',
      accentColor: rideInfo.color,
      routeCode: rideInfo.code,
      targetStopIdx: seg.toStopIdx,
      targetStopName: alightStop.name,
      remainingMeters: Math.round(seg.distanceMeters),
      remainingMin: seg.estimatedRideMin,
      segmentIndex: bestSegIdx,
      totalSegments: plan.segments.length,
      progressPct: Math.round(baseProgress + 4),
      offRoute: false,
      speechKey: `board-${rideInfo.code}-${boardStop.code}`,
      speechText: `Aborda la ruta ${rideInfo.code} de color ${rideInfo.colorName} en ${boardStop.name} y baja en ${alightStop.name}.`,
      frequencyMin: rideInfo.frequencyMin,
      inService: rideInfo.inService,
    };
  }

  if (distToAlight <= 95) {
    return {
      stage: 'alight_now',
      headline: `¡Baja ahora en ${alightStop.name}!`,
      detail: `Fin del tramo en ${rideInfo.code} (${rideInfo.colorName})`,
      actionBadge: 'Bajar aquí',
      accentColor: '#DC2626',
      routeCode: rideInfo.code,
      targetStopIdx: seg.toStopIdx,
      targetStopName: alightStop.name,
      remainingMeters: Math.round(distToAlight),
      remainingMin: 0,
      segmentIndex: bestSegIdx,
      totalSegments: plan.segments.length,
      progressPct: Math.round(baseProgress + segSpan * 0.96),
      offRoute: false,
      speechKey: `alight-now-${rideInfo.code}-${alightStop.code}`,
      speechText: `Atención: baja ahora en ${alightStop.name}.`,
      frequencyMin: rideInfo.frequencyMin,
      inService: rideInfo.inService,
    };
  }

  if (distToAlight <= 380) {
    return {
      stage: 'approaching_alight',
      headline: `Prepárate para bajar en ${alightStop.name}`,
      detail: `Faltan ${fmtDist(distToAlight)} en ${rideInfo.code} (${rideInfo.colorName})`,
      actionBadge: 'Próxima bajada',
      accentColor: '#EA580C',
      routeCode: rideInfo.code,
      targetStopIdx: seg.toStopIdx,
      targetStopName: alightStop.name,
      remainingMeters: Math.round(distToAlight),
      remainingMin: Math.max(1, remRideMin),
      segmentIndex: bestSegIdx,
      totalSegments: plan.segments.length,
      progressPct: Math.round(baseProgress + segSpan * Math.max(0.75, fracDone)),
      offRoute: false,
      speechKey: `prep-alight-${rideInfo.code}-${alightStop.code}`,
      speechText: `Prepárate para bajar en ${alightStop.name}, estás a ${fmtDist(distToAlight)}.`,
      frequencyMin: rideInfo.frequencyMin,
      inService: rideInfo.inService,
    };
  }

  return {
    stage: 'on_ride',
    headline: `Sigue en ${rideInfo.code} (${rideInfo.colorName})`,
    detail: `Baja en ${alightStop.name} · Faltan ${fmtDist(remRideMeters)} (~${remRideMin} min)`,
    actionBadge: 'En camino',
    accentColor: rideInfo.color,
    routeCode: rideInfo.code,
    targetStopIdx: seg.toStopIdx,
    targetStopName: alightStop.name,
    remainingMeters: Math.round(remRideMeters),
    remainingMin: remRideMin,
    segmentIndex: bestSegIdx,
    totalSegments: plan.segments.length,
    progressPct: Math.round(baseProgress + segSpan * Math.max(0.1, fracDone)),
    offRoute: false,
    speechKey: `on-ride-${rideInfo.code}-${alightStop.code}`,
    speechText: `Continúa en la ruta ${rideInfo.code} de color ${rideInfo.colorName}. Bajarás en ${alightStop.name}, faltan ${fmtDist(remRideMeters)}.`,
    frequencyMin: rideInfo.frequencyMin,
    inService: rideInfo.inService,
  };
}

export interface GuidanceWaypoint {
  lat: number;
  lng: number;
  heading: number | null;
}

export function computeBearingDeg(
  a: [number, number],
  b: [number, number]
): number | null {
  if (a[0] === b[0] && a[1] === b[1]) return null;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLon = toRad(b[1] - a[1]);
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function turnAngleDeg(
  prev: [number, number],
  curr: [number, number],
  next: [number, number]
): number {
  const b1 = computeBearingDeg(prev, curr);
  const b2 = computeBearingDeg(curr, next);
  if (b1 === null || b2 === null) return 0;
  let diff = Math.abs(b2 - b1) % 360;
  if (diff > 180) diff = 360 - diff;
  return diff;
}

function appendPolylineVertices(
  dest: [number, number][],
  line: [number, number][],
  maxSpanMeters: number
): void {
  if (line.length === 0) return;
  for (let i = 0; i < line.length; i++) {
    const pt = line[i];
    if (i > 0) {
      const a = line[i - 1];
      const segLen = haversineMeters(a, pt);
      if (segLen > maxSpanMeters) {
        const steps = Math.ceil(segLen / maxSpanMeters);
        for (let k = 1; k < steps; k++) {
          const t = k / steps;
          const mid: [number, number] = [
            a[0] + (pt[0] - a[0]) * t,
            a[1] + (pt[1] - a[1]) * t,
          ];
          const prev = dest[dest.length - 1];
          if (!prev || haversineMeters(prev, mid) > 3) {
            dest.push(mid);
          }
        }
      }
    }
    const prev = dest[dest.length - 1];
    if (!prev || haversineMeters(prev, pt) > 3) {
      dest.push(pt);
    }
  }
}

function simplifyPreservingCorners(
  pts: [number, number][],
  maxPoints: number
): [number, number][] {
  if (pts.length <= maxPoints || maxPoints < 2) return pts;
  const keepIndices = new Set<number>([0, pts.length - 1]);

  // Preserve every meaningful curve/turn corner first so the dot never cuts diagonally
  for (let i = 1; i < pts.length - 1; i++) {
    if (turnAngleDeg(pts[i - 1], pts[i], pts[i + 1]) >= 22) {
      keepIndices.add(i);
    }
  }

  // If even corners exceed budget, pick evenly spaced corners preserving start/end
  if (keepIndices.size > maxPoints) {
    const sortedCorners = Array.from(keepIndices).sort((a, b) => a - b);
    const out: [number, number][] = [];
    for (let i = 0; i < maxPoints; i++) {
      const idx = Math.round((i / (maxPoints - 1)) * (sortedCorners.length - 1));
      out.push(pts[sortedCorners[idx]]);
    }
    return out;
  }

  // Fill remaining budget with evenly spaced intermediate vertices along straight spans
  const remaining = maxPoints - keepIndices.size;
  if (remaining > 0) {
    const candidates: number[] = [];
    for (let i = 1; i < pts.length - 1; i++) {
      if (!keepIndices.has(i)) candidates.push(i);
    }
    const step = candidates.length / remaining;
    for (let k = 0; k < remaining; k++) {
      const idx = candidates[Math.min(candidates.length - 1, Math.floor(k * step))];
      keepIndices.add(idx);
    }
  }

  return Array.from(keepIndices)
    .sort((a, b) => a - b)
    .map((idx) => pts[idx]);
}

export function sampleTripGuidanceWaypoints(
  plan: TripPlan,
  maxPoints = 260,
  liveWalkPath?: [number, number][] | null
): GuidanceWaypoint[] {
  const stops = PLATABUS_NETWORK.stops;
  const rawPts: [number, number][] = [];

  if (liveWalkPath && liveWalkPath.length >= 2) {
    appendPolylineVertices(rawPts, liveWalkPath, 35);
  }

  for (const seg of plan.segments) {
    const line: [number, number][] =
      seg.type === 'walk'
        ? seg.path && seg.path.length >= 2
          ? seg.path
          : [stops[seg.fromStopIdx].ll, stops[seg.toStopIdx].ll]
        : seg.line;
    if (line.length === 0) continue;

    // Follow every painted street/route vertex; subdivide only long straight spans
    appendPolylineVertices(rawPts, line, seg.type === 'walk' ? 35 : 65);
  }

  // Always include final destination stop exactly
  const destPt = stops[plan.destStopIdx].ll;
  if (rawPts.length === 0 || haversineMeters(rawPts[rawPts.length - 1], destPt) > 4) {
    rawPts.push(destPt);
  }

  const finalPts = simplifyPreservingCorners(rawPts, maxPoints);

  return finalPts.map((pt, i) => {
    const next = finalPts[i + 1] ?? null;
    const prev = finalPts[i - 1] ?? null;
    const heading = next
      ? computeBearingDeg(pt, next)
      : prev
        ? computeBearingDeg(prev, pt)
        : null;
    return { lat: pt[0], lng: pt[1], heading };
  });
}

export interface NearbyDestOption {
  stopIdx: number;
  stopCode: string;
  stopName: string;
  distanceMeters: number;
  walkMin: number;
  totalMin: number;
  transfers: number;
  route: NearbyRouteOption;
  nextStopName: string;
}

export function findNearbyOptionsTowardDest(
  lat: number,
  lng: number,
  destStopIdx: number,
  liveCorridas: Record<string, CorridaRecord>,
  maxResults = 3,
  nowDate = new Date(),
  excludeSuburban = true
): NearbyDestOption[] {
  const nowMin = nowDate.getHours() * 60 + nowDate.getMinutes();
  const baseCandidates = findNearestStops(lat, lng, excludeSuburban ? 24 : 10).filter(
    (c) =>
      c.stopIdx !== destStopIdx &&
      c.distanceMeters <= 1500 &&
      (!excludeSuburban || stopHasNonSuburbanRoute(c.stop))
  );
  const pool =
    baseCandidates.length > 0
      ? baseCandidates.slice(0, 10)
      : findNearestStops(lat, lng, excludeSuburban ? 16 : 5)
          .filter(
            (c) =>
              c.stopIdx !== destStopIdx &&
              (!excludeSuburban || stopHasNonSuburbanRoute(c.stop))
          )
          .slice(0, 5);

  const scored: NearbyDestOption[] = [];
  const seenFirstRouteAtStop = new Set<string>();

  for (const cand of pool) {
    const plan = planTrip(cand.stopIdx, destStopIdx, 'balanced', {}, { excludeSuburban });
    if (!plan) continue;
    const firstRide = plan.segments.find((s) => s.type === 'ride');
    if (!firstRide || firstRide.type !== 'ride') continue;

    const key = `${cand.stopIdx}:${firstRide.routeCode}`;
    if (seenFirstRouteAtStop.has(key)) continue;
    seenFirstRouteAtStop.add(key);

    const walkMin = Math.max(1, Math.round(cand.distanceMeters / 72));
    const route = getRouteLiveInfo(firstRide.routeCode, liveCorridas, nowMin);
    const alightStop = PLATABUS_NETWORK.stops[firstRide.toStopIdx];

    scored.push({
      stopIdx: cand.stopIdx,
      stopCode: cand.stop.code,
      stopName: cand.stop.name,
      distanceMeters: Math.round(cand.distanceMeters),
      walkMin,
      totalMin: walkMin + plan.totalEstimatedMin,
      transfers: plan.transfers,
      route,
      nextStopName: alightStop?.name ?? '',
    });
  }

  // Prefer closest stops that still get there fast
  scored.sort((a, b) => {
    const scoreA = a.totalMin + a.transfers * 5;
    const scoreB = b.totalMin + b.transfers * 5;
    if (Math.abs(scoreA - scoreB) <= 3) return a.distanceMeters - b.distanceMeters;
    return scoreA - scoreB;
  });

  // Deduplicate by route+stop and cap
  return scored.slice(0, maxResults);
}

export interface GpsAccuracyQuality {
  level: 'high' | 'medium' | 'low';
  label: string;
  shortLabel: string;
  needsManualTip: boolean;
}

export function getGpsAccuracyQuality(accuracyMeters: number): GpsAccuracyQuality {
  if (!Number.isFinite(accuracyMeters) || accuracyMeters <= 30) {
    return {
      level: 'high',
      label: 'Alta precisión',
      shortLabel: 'Precisa',
      needsManualTip: false,
    };
  }
  if (accuracyMeters <= 80) {
    return {
      level: 'medium',
      label: 'Buena señal',
      shortLabel: 'Buena',
      needsManualTip: false,
    };
  }
  return {
    level: 'low',
    label: 'Señal aproximada',
    shortLabel: 'Aprox.',
    needsManualTip: true,
  };
}

export interface GpsFixFilterInput {
  incomingAccuracy: number;
  bestAccuracy: number | null;
  elapsedSinceAcceptedMs: number;
  movedMeters: number;
}

/**
 * Rejects sudden coarse cell-tower/Wi-Fi jumps that would overwrite a sharp GPS lock,
 * while still allowing recovery if no sharper fix arrives for 15+ seconds.
 */
export function shouldAcceptGpsFix({
  incomingAccuracy,
  bestAccuracy,
  elapsedSinceAcceptedMs,
  movedMeters,
}: GpsFixFilterInput): { accept: boolean; nextBestAccuracy: number | null } {
  const validAcc = Number.isFinite(incomingAccuracy) && incomingAccuracy > 0;
  if (!validAcc) {
    return { accept: true, nextBestAccuracy: bestAccuracy };
  }
  if (bestAccuracy === null) {
    return { accept: true, nextBestAccuracy: incomingAccuracy };
  }
  if (incomingAccuracy <= bestAccuracy) {
    return { accept: true, nextBestAccuracy: incomingAccuracy };
  }
  if (incomingAccuracy <= 60) {
    // Allow gradual relaxation while moving with decent GPS quality so one lucky fix never locks out updates
    const nextBest =
      movedMeters >= 25
        ? Math.min(60, Math.round((bestAccuracy + incomingAccuracy) / 2))
        : bestAccuracy;
    return { accept: true, nextBestAccuracy: nextBest };
  }
  if (incomingAccuracy > bestAccuracy * 2.2 && elapsedSinceAcceptedMs < 15000) {
    return { accept: false, nextBestAccuracy: bestAccuracy };
  }
  if (elapsedSinceAcceptedMs >= 15000) {
    return { accept: true, nextBestAccuracy: incomingAccuracy };
  }
  return { accept: true, nextBestAccuracy: bestAccuracy };
}

// Service area covering Zacatecas–Guadalupe, Morelos, Calera/Aeropuerto (ZCL), Tacoaleche, and Trancoso
export const GPS_SERVICE_AREA_BOUNDS = {
  south: 22.62,
  north: 22.99,
  west: -102.79,
  east: -102.28,
} as const;

export function isInsideServiceArea(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return (
    lat >= GPS_SERVICE_AREA_BOUNDS.south &&
    lat <= GPS_SERVICE_AREA_BOUNDS.north &&
    lng >= GPS_SERVICE_AREA_BOUNDS.west &&
    lng <= GPS_SERVICE_AREA_BOUNDS.east
  );
}

export function isGpsTimestampFresh(
  timestampMs: number | undefined,
  nowMs: number,
  maxAgeMs = 30000
): boolean {
  if (typeof timestampMs !== 'number' || !Number.isFinite(timestampMs)) return true;
  return nowMs - timestampMs <= maxAgeMs;
}

/**
 * Only trust movement-derived compass bearing when GPS accuracy is tight enough
 * that stationary jitter cannot point the direction cone to a wrong street.
 */
export function shouldComputeDerivedHeading(
  movedMeters: number,
  accuracyMeters: number
): boolean {
  if (!Number.isFinite(movedMeters) || movedMeters < 10) return false;
  if (!Number.isFinite(accuracyMeters) || accuracyMeters <= 0) return movedMeters >= 12;
  if (accuracyMeters > 65) return false;
  return movedMeters >= Math.max(10, accuracyMeters * 0.55);
}

