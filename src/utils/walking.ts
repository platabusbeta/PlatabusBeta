import { WalkStreetStep } from '../types/transit';
import { formatDistance, haversineMeters } from './routing';

export interface WalkingRouteResult {
  path: [number, number][];
  distanceMeters: number;
  estimatedWalkMin: number;
  steps: WalkStreetStep[];
  streetSource: 'osm' | 'grid';
}

interface OsrmManeuver {
  type?: string;
  modifier?: string;
  bearing_after?: number;
}

export interface OsrmStep {
  distance: number;
  name?: string;
  maneuver: OsrmManeuver;
}

const WALK_CACHE = new Map<string, WalkingRouteResult>();
const WALK_SPEED_M_PER_MIN = 75; // ~4.5 km/h

function cardinalDirection(bearingDeg?: number): string {
  if (bearingDeg === undefined || Number.isNaN(bearingDeg)) return '';
  const dirs = [
    'el norte',
    'el noreste',
    'el este',
    'el sureste',
    'el sur',
    'el suroeste',
    'el oeste',
    'el noroeste',
  ];
  const idx = Math.round((((bearingDeg % 360) + 360) % 360) / 45) % 8;
  return dirs[idx];
}

function bearingBetween(a: [number, number], b: [number, number]): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const toDeg = (r: number) => (r * 180) / Math.PI;
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLng = toRad(b[1] - a[1]);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

function modifierToSpanish(modifier?: string): string {
  switch (modifier) {
    case 'left':
      return 'a la izquierda';
    case 'right':
      return 'a la derecha';
    case 'slight left':
      return 'ligeramente a la izquierda';
    case 'slight right':
      return 'ligeramente a la derecha';
    case 'sharp left':
      return 'fuerte a la izquierda';
    case 'sharp right':
      return 'fuerte a la derecha';
    case 'uturn':
      return 'en U';
    default:
      return 'recto';
  }
}

export function translateOsrmSteps(
  rawSteps: OsrmStep[],
  destName?: string
): WalkStreetStep[] {
  const steps: WalkStreetStep[] = [];

  for (const s of rawSteps) {
    const dist = Math.round(s.distance);
    const street = (s.name ?? '').trim();
    const type = s.maneuver?.type ?? 'continue';
    const mod = s.maneuver?.modifier;

    if (type === 'arrive') {
      steps.push({
        instruction: destName
          ? `Llega a ${destName}`
          : 'Llega a tu parada de conexión',
        streetName: street,
        distanceMeters: 0,
      });
      continue;
    }

    if (dist < 4 && type !== 'depart') continue;

    const dir = cardinalDirection(s.maneuver?.bearing_after);
    const roadLabel = street || (dir ? `paso peatonal hacia ${dir}` : 'acera / paso peatonal');
    let instruction = '';

    if (type === 'depart') {
      instruction = street
        ? `Camina por ${street}${dir ? ` hacia ${dir}` : ''}`
        : `Inicia la caminata${dir ? ` hacia ${dir}` : ''} por la banqueta`;
    } else if (type === 'new name' || type === 'continue') {
      instruction = street
        ? `Continúa por ${street}`
        : `Continúa por el paso peatonal${dir ? ` hacia ${dir}` : ''}`;
    } else if (type === 'roundabout' || type === 'rotary') {
      instruction = street
        ? `Rodea la glorieta y toma ${street}`
        : 'Rodea la glorieta por el paso peatonal';
    } else if (mod === 'straight') {
      instruction = street
        ? `Sigue de frente por ${street}`
        : `Sigue de frente por ${roadLabel}`;
    } else {
      const turnText = modifierToSpanish(mod);
      instruction = street
        ? `Gira ${turnText} hacia ${street}`
        : `Gira ${turnText} por ${roadLabel}`;
    }

    // Merge consecutive duplicate street names so the list stays concise
    const prev = steps[steps.length - 1];
    if (
      prev &&
      prev.distanceMeters > 0 &&
      prev.streetName &&
      street &&
      prev.streetName === street
    ) {
      prev.distanceMeters += dist;
    } else {
      steps.push({
        instruction,
        streetName: street || roadLabel,
        distanceMeters: Math.max(5, dist),
      });
    }
  }

  return steps;
}

export function buildOrthogonalWalkFallback(
  from: [number, number],
  to: [number, number],
  toName?: string
): WalkingRouteResult {
  const straightMeters = Math.round(haversineMeters(from, to));
  if (straightMeters <= 35) {
    const dir = cardinalDirection(bearingBetween(from, to));
    const d = Math.max(10, straightMeters);
    return {
      path: [from, to],
      distanceMeters: d,
      estimatedWalkMin: Math.max(1, Math.round(d / WALK_SPEED_M_PER_MIN)),
      steps: [
        {
          instruction: `Camina ${formatDistance(d)} por la acera${dir ? ` hacia ${dir}` : ''} hasta ${toName ?? 'la parada'}`,
          streetName: 'Banqueta / cruce cercano',
          distanceMeters: d,
        },
      ],
      streetSource: 'grid',
    };
  }

  // Build street-aligned orthogonal corner (never diagonal across city blocks)
  const corner: [number, number] = [to[0], from[1]];
  const leg1Meters = Math.round(haversineMeters(from, corner));
  const leg2Meters = Math.round(haversineMeters(corner, to));
  const totalMeters = Math.max(15, leg1Meters + leg2Meters);

  const path: [number, number][] = [];
  const steps: WalkStreetStep[] = [];

  path.push(from);
  if (leg1Meters >= 12 && leg2Meters >= 12) {
    path.push(corner);
    const dir1 = cardinalDirection(bearingBetween(from, corner));
    const dir2 = cardinalDirection(bearingBetween(corner, to));
    steps.push({
      instruction: `Camina por la banqueta hacia ${dir1}`,
      streetName: `Tramo hacia ${dir1}`,
      distanceMeters: leg1Meters,
    });
    steps.push({
      instruction: `Gira en la esquina hacia ${dir2} rumbo a ${toName ?? 'la parada'}`,
      streetName: `Tramo hacia ${dir2}`,
      distanceMeters: leg2Meters,
    });
  } else {
    const dir = cardinalDirection(bearingBetween(from, to));
    steps.push({
      instruction: `Camina por la acera hacia ${dir} hasta ${toName ?? 'la parada'}`,
      streetName: `Tramo hacia ${dir}`,
      distanceMeters: totalMeters,
    });
  }
  path.push(to);

  return {
    path,
    distanceMeters: totalMeters,
    estimatedWalkMin: Math.max(1, Math.round(totalMeters / WALK_SPEED_M_PER_MIN)),
    steps,
    streetSource: 'grid',
  };
}

function cacheKey(from: [number, number], to: [number, number]): string {
  return `${from[0].toFixed(5)},${from[1].toFixed(5)}->${to[0].toFixed(5)},${to[1].toFixed(5)}`;
}

export async function fetchStreetWalkingRoute(
  from: [number, number],
  to: [number, number],
  toName?: string
): Promise<WalkingRouteResult> {
  const key = cacheKey(from, to);
  const cached = WALK_CACHE.get(key);
  if (cached) return cached;

  const fallback = buildOrthogonalWalkFallback(from, to, toName);

  const straightMeters = Math.max(10, haversineMeters(from, to));

  // For ultra-short hops (<25m, e.g. same terminal bay), no external request needed
  if (straightMeters < 25) {
    WALK_CACHE.set(key, fallback);
    return fallback;
  }

  const maxReasonableWalk = Math.max(straightMeters * 3.5, straightMeters + 750);
  const endpoints = [
    `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson&steps=true`,
    `https://router.project-osrm.org/route/v1/foot/${from[1]},${from[0]};${to[1]},${to[0]}?overview=full&geometries=geojson&steps=true`,
  ];

  for (const url of endpoints) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) continue;

      const data = (await res.json()) as {
        code?: string;
        routes?: Array<{
          distance: number;
          geometry?: { coordinates?: [number, number][] };
          legs?: Array<{ steps?: OsrmStep[] }>;
        }>;
      };

      const route = data.routes?.[0];
      const coords = route?.geometry?.coordinates;
      if (data.code !== 'Ok' || !route || !coords || coords.length < 2) {
        continue;
      }

      // Guard against vehicle U-turn detours along divided highways (e.g. Carretera 45)
      if (route.distance > maxReasonableWalk) {
        continue;
      }

      const path: [number, number][] = coords.map(([lng, lat]) => [lat, lng]);
      const rawSteps = route.legs?.[0]?.steps ?? [];
      const steps = translateOsrmSteps(rawSteps, toName);
      const distanceMeters = Math.max(10, Math.round(route.distance));

      const result: WalkingRouteResult = {
        path,
        distanceMeters,
        estimatedWalkMin: Math.max(1, Math.round(distanceMeters / WALK_SPEED_M_PER_MIN)),
        steps: steps.length > 0 ? steps : fallback.steps,
        streetSource: 'osm',
      };

      WALK_CACHE.set(key, result);
      return result;
    } catch {
      // Try next endpoint or orthogonal grid fallback
    } finally {
      clearTimeout(timer);
    }
  }

  return fallback;
}
