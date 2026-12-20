import { Stop, TripPlan, TripRideSegment, TripWalkSegment } from '../types/transit';
import { haversineMeters } from './routing';

export interface DirectionalArrowPoint {
  lat: number;
  lng: number;
  bearingDeg: number;
}

export interface NumberedStopMarker {
  number: number;
  stopIdx: number;
  stop: Stop;
  role: 'origin' | 'transfer' | 'waypoint' | 'dest';
  routeCode?: string;
  color: string;
}

/**
 * Returns compass bearing in degrees [0, 360) from coordinate a -> b,
 * where 0 = North, 90 = East, 180 = South, 270 = West.
 */
export function bearingDegrees(a: [number, number], b: [number, number]): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const dLng = toRad(b[1] - a[1]);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

/**
 * Places directional arrows along a polyline spaced cleanly by distance
 * so routes read dynamically without overlapping arrowheads on curves.
 */
export function sampleDirectionalArrows(
  points: [number, number][],
  minSpacingMeters = 320,
  maxArrows = 16,
  edgeMarginMeters = 0
): DirectionalArrowPoint[] {
  if (points.length < 2) return [];

  // Calculate total polyline length so short routes still receive 1-2 centered arrows
  let totalMeters = 0;
  const segLengths: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const d = haversineMeters(points[i], points[i + 1]);
    segLengths.push(d);
    totalMeters += d;
  }

  if (totalMeters < 45) return [];

  const effectiveSpacing = Math.max(
    minSpacingMeters,
    totalMeters / Math.max(1, maxArrows)
  );
  const clampedEdgeMargin =
    edgeMarginMeters > 0 && totalMeters > edgeMarginMeters * 2.5
      ? edgeMarginMeters
      : 0;
  const firstThreshold =
    totalMeters < effectiveSpacing * 1.4
      ? totalMeters * 0.5
      : Math.max(clampedEdgeMargin, effectiveSpacing * 0.45);
  const lastAllowedAt = totalMeters - clampedEdgeMargin;

  const arrows: DirectionalArrowPoint[] = [];
  let accumulated = 0;
  let nextArrowAt = firstThreshold;

  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const segDist = segLengths[i];
    if (segDist < 1) continue;

    while (
      accumulated + segDist >= nextArrowAt &&
      nextArrowAt <= lastAllowedAt &&
      arrows.length < maxArrows
    ) {
      const t = (nextArrowAt - accumulated) / segDist;
      const lat = a[0] + (b[0] - a[0]) * t;
      const lng = a[1] + (b[1] - a[1]) * t;
      arrows.push({
        lat,
        lng,
        bearingDeg: Math.round(bearingDegrees(a, b)),
      });
      nextArrowAt += effectiveSpacing;
    }

    accumulated += segDist;
  }

  if (arrows.length === 0 && totalMeters >= 45) {
    const midIdx = Math.floor((points.length - 1) / 2);
    const a = points[midIdx];
    const b = points[midIdx + 1] ?? a;
    if (a !== b) {
      arrows.push({
        lat: (a[0] + b[0]) / 2,
        lng: (a[1] + b[1]) / 2,
        bearingDeg: Math.round(bearingDegrees(a, b)),
      });
    }
  }

  return arrows;
}

/**
 * Generates ordered sequential stop numbers (1, 2, 3...) for a planned TripPlan
 * marking origin boarding, walk/ride transfers, optional midpoint guide, and destination.
 */
export function selectKeyNumberedStopsForTrip(
  plan: TripPlan,
  stops: Stop[]
): NumberedStopMarker[] {
  const markers: NumberedStopMarker[] = [];
  const pushMarker = (
    stopIdx: number,
    role: NumberedStopMarker['role'],
    color: string,
    routeCode?: string
  ) => {
    const stop = stops[stopIdx];
    if (!stop) return;
    const prev = markers[markers.length - 1];
    if (prev && (prev.stopIdx === stopIdx || (role !== 'dest' && haversineMeters(prev.stop.ll, stop.ll) < 65))) {
      if (role === 'dest') {
        prev.role = 'dest';
        prev.color = '#DC2626';
      }
      return;
    }
    markers.push({
      number: markers.length + 1,
      stopIdx,
      stop,
      role,
      routeCode,
      color,
    });
  };

  pushMarker(plan.originStopIdx, 'origin', '#16A34A');

  plan.segments.forEach((seg) => {
    if (seg.type === 'walk') {
      const wSeg = seg as TripWalkSegment;
      pushMarker(wSeg.fromStopIdx, 'transfer', '#D97706');
      pushMarker(wSeg.toStopIdx, 'transfer', '#D97706');
    } else {
      const rSeg = seg as TripRideSegment;
      pushMarker(rSeg.fromStopIdx, 'transfer', rSeg.color, rSeg.routeCode);
      // For SU01/SU02/SU03 highlight Parque Industrial, Tacoaleche, or 5 de Mayo (Gorditas Doña Julia) / 11ª Zona Militar
      const keySuburbanIdx = rSeg.intermediateStopIndices.find(
        (idx) =>
          stops[idx]?.code === 'SU-PIN' ||
          stops[idx]?.code === 'SU-TAC-TAC' ||
          stops[idx]?.code === 'SU-TR-5MY' ||
          stops[idx]?.code === 'SU-TAC-5MY' ||
          stops[idx]?.code === 'SU-TR-Z11'
      );
      if (keySuburbanIdx !== undefined) {
        pushMarker(keySuburbanIdx, 'waypoint', rSeg.color, rSeg.routeCode);
      } else if (rSeg.intermediateStopIndices.length >= 8) {
        const midStopIdx =
          rSeg.intermediateStopIndices[Math.floor(rSeg.intermediateStopIndices.length / 2)];
        pushMarker(midStopIdx, 'waypoint', rSeg.color, rSeg.routeCode);
      }
      pushMarker(rSeg.toStopIdx, 'transfer', rSeg.color, rSeg.routeCode);
    }
  });

  pushMarker(plan.destStopIdx, 'dest', '#DC2626');

  // Re-number strictly 1..N and guarantee origin=1, dest=N
  markers.forEach((m, idx) => {
    m.number = idx + 1;
    if (idx === 0) {
      m.role = 'origin';
      m.color = '#16A34A';
    } else if (idx === markers.length - 1) {
      m.role = 'dest';
      m.color = '#DC2626';
    }
  });

  return markers;
}

/**
 * Selects evenly spaced numbered markers (1..N) along an isolated route trace
 * so users can visually follow route direction without label overlap.
 */
export function selectKeyNumberedStopsForRoute(
  stopsList: Array<{ stopIdx: number; stop: Stop }>,
  color: string,
  maxBadges = 8
): NumberedStopMarker[] {
  if (stopsList.length === 0) return [];
  if (stopsList.length <= maxBadges) {
    return stopsList.map((entry, idx) => ({
      number: idx + 1,
      stopIdx: entry.stopIdx,
      stop: entry.stop,
      role: idx === 0 ? 'origin' : idx === stopsList.length - 1 ? 'dest' : 'waypoint',
      color: idx === 0 ? '#16A34A' : idx === stopsList.length - 1 ? '#DC2626' : color,
    }));
  }

  const pickedIndices = new Set<number>([0, stopsList.length - 1]);
  const slots = maxBadges - 2;
  for (let i = 1; i <= slots; i++) {
    const idx = Math.round((i * (stopsList.length - 1)) / (slots + 1));
    pickedIndices.add(idx);
  }

  return Array.from(pickedIndices)
    .sort((a, b) => a - b)
    .map((origIdx, badgeIdx, arr) => {
      const entry = stopsList[origIdx];
      return {
        number: badgeIdx + 1,
        stopIdx: entry.stopIdx,
        stop: entry.stop,
        role: badgeIdx === 0 ? 'origin' : badgeIdx === arr.length - 1 ? 'dest' : 'waypoint',
        color:
          badgeIdx === 0
            ? '#16A34A'
            : badgeIdx === arr.length - 1
              ? '#DC2626'
              : color,
      };
    });
}
