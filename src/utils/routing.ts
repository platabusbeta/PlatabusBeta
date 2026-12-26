import { COLONIAS_DIRECTORY } from '../data/colonias';
import {
  getRouteColor,
  PLATABUS_NETWORK,
  ROUTE_BY_CODE,
} from '../data/platabusNetwork';
import {
  ColoniaEntry,
  CorridaRecord,
  RouteCategory,
  RoutingPreference,
  Stop,
  TripPlan,
  TripRideSegment,
  TripSegment,
  TripWalkSegment,
} from '../types/transit';
import { buildOrthogonalWalkFallback } from './walking';

export function haversineMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h = s1 * s1 + Math.cos(lat1) * Math.cos(lat2) * s2 * s2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
  return `${Math.round(meters)} m`;
}

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

const { stops, traces, nodes, edges } = PLATABUS_NETWORK;

const adjacency: [number, number, number, number][][] = (() => {
  const adj: [number, number, number, number][][] = nodes.map(() => []);
  edges.forEach((e) => {
    if (adj[e[0]]) adj[e[0]].push(e);
  });
  return adj;
})();

const nodesByStop: number[][] = (() => {
  const arr: number[][] = stops.map(() => []);
  nodes.forEach((n, idx) => {
    if (arr[n[0]]) arr[n[0]].push(idx);
  });
  return arr;
})();

function isNodeAllowed(nodeIdx: number, excludeSuburban: boolean): boolean {
  if (!excludeSuburban) return true;
  const trace = traces[nodes[nodeIdx]?.[1]];
  return Boolean(trace && trace.category !== 'suburbana');
}

function getAccessNodes(
  stopIdx: number,
  includeNearby = false,
  excludeSuburban = false
): Array<{ n: number; dist: number }> {
  const exact = (nodesByStop[stopIdx] ?? [])
    .filter((n) => isNodeAllowed(n, excludeSuburban))
    .map((n) => ({ n, dist: 0 }));
  if (exact.length > 0 && !includeNearby) {
    const crossStreet = stops
      .map((s, j) => ({
        j,
        d: haversineMeters(stops[stopIdx].ll, s.ll),
      }))
      .filter((x) => x.j !== stopIdx && (nodesByStop[x.j]?.length ?? 0) > 0 && x.d <= 360)
      .flatMap((x) =>
        nodesByStop[x.j]
          .filter((n) => isNodeAllowed(n, excludeSuburban))
          .map((n) => ({ n, dist: x.d }))
      );
    return exact.concat(crossStreet);
  }

  const nearby = stops
    .map((s, j) => ({
      j,
      d: haversineMeters(stops[stopIdx].ll, s.ll),
    }))
    .filter((x) => x.j !== stopIdx && (nodesByStop[x.j]?.length ?? 0) > 0 && x.d <= 550)
    .sort((a, b) => a.d - b.d)
    .slice(0, 10)
    .flatMap((x) =>
      nodesByStop[x.j]
        .filter((n) => isNodeAllowed(n, excludeSuburban))
        .map((n) => ({ n, dist: x.d }))
    );

  return exact.concat(nearby);
}

function projectNodeCoord(node: [number, number, number, number]): [number, number] {
  const line = traces[node[1]].line;
  const a = line[node[2]];
  const b = line[node[2] + 1] ?? a;
  return [a[0] + (b[0] - a[0]) * node[3], a[1] + (b[1] - a[1]) * node[3]];
}

function buildRideLine(
  fromNode: [number, number, number, number],
  toNode: [number, number, number, number]
): [number, number][] {
  const line = traces[fromNode[1]].line;
  const mid = line.slice(fromNode[2] + 1, toNode[2] + 1);
  return [projectNodeCoord(fromNode), ...mid, projectNodeCoord(toNode)];
}

interface RawPathResult {
  path: [number, number, number, number][];
  first: number;
  last: number;
  startWalk: number;
  endWalk: number;
}

function isStopAccessible(stopIdx: number): boolean {
  const s = stops[stopIdx];
  return Boolean(s?.accessible || s?.isTerminal);
}

function runDijkstra(
  originStopIdx: number,
  destStopIdx: number,
  preference: RoutingPreference,
  includeNearby: boolean,
  prioritizeAccessible = false,
  excludeSuburban = false
): RawPathResult | null {
  const starts = getAccessNodes(originStopIdx, includeNearby, excludeSuburban);
  const ends = getAccessNodes(destStopIdx, includeNearby, excludeSuburban);
  if (starts.length === 0 || ends.length === 0) return null;

  const walkWeight =
    preference === 'least_walking' ? 6.5 : preference === 'fastest' ? 2.2 : 3;
  const transferPenalty =
    preference === 'fewest_transfers'
      ? 3500
      : preference === 'least_walking'
        ? 1600
        : preference === 'fastest'
          ? 750
          : 1200;
  const nonAccessiblePenalty = prioritizeAccessible ? 1400 : 0;

  const N = nodes.length * 2;
  const dist = new Float64Array(N).fill(Infinity);
  const prev: Array<{ u: number; e: [number, number, number, number] } | null> = Array(N).fill(null);
  const seen = new Uint8Array(N);
  const startWalk = new Float64Array(N);

  const targets = new Map<number, number>();
  for (const x of ends) {
    const key = x.n * 2 + 1;
    const prevD = targets.get(key);
    if (prevD === undefined || x.dist < prevD) {
      targets.set(key, x.dist);
    }
  }

  for (const x of starts) {
    const v = x.n * 2;
    const stopIdx = nodes[x.n][0];
    const accessPenalty = isStopAccessible(stopIdx) ? 0 : nonAccessiblePenalty;
    const cost = walkWeight * x.dist + accessPenalty;
    if (cost < dist[v]) {
      dist[v] = cost;
      startWalk[v] = x.dist;
    }
  }

  const heap: Array<[number, number]> = [];
  const push = (idx: number, w: number) => {
    let k = heap.length;
    heap.push([idx, w]);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heap[p][1] <= w) break;
      heap[k] = heap[p];
      k = p;
    }
    heap[k] = [idx, w];
  };
  const pop = (): [number, number] => {
    const root = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      let k = 0;
      while (2 * k + 1 < heap.length) {
        let c = 2 * k + 1;
        if (c + 1 < heap.length && heap[c + 1][1] < heap[c][1]) c++;
        if (heap[c][1] >= last[1]) break;
        heap[k] = heap[c];
        k = c;
      }
      heap[k] = last;
    }
    return root;
  };

  for (let i = 0; i < N; i++) {
    if (Number.isFinite(dist[i])) push(i, dist[i]);
  }

  let goal = -1;
  let best = Infinity;

  while (heap.length > 0) {
    const [u, w] = pop();
    if (seen[u] || w !== dist[u]) continue;
    if (w >= best) break;
    seen[u] = 1;

    const endDist = targets.get(u);
    if (endDist !== undefined) {
      const endStopIdx = nodes[u >> 1][0];
      const endAccessPenalty = isStopAccessible(endStopIdx) ? 0 : nonAccessiblePenalty;
      const totalCost = dist[u] + walkWeight * endDist + endAccessPenalty;
      if (totalCost < best) {
        best = totalCost;
        goal = u;
      }
    }

    const n = u >> 1;
    const rode = u % 2 === 1;
    for (const e of adjacency[n]) {
      const isWalk = e[3] === 1;
      if (isWalk && !rode) continue;
      if (excludeSuburban && (!isNodeAllowed(e[0], true) || !isNodeAllowed(e[1], true))) {
        continue;
      }
      const v = e[1] * 2 + (isWalk ? 0 : 1);
      const edgeCategory = traces[nodes[e[0]][1]].category;
      const speedFactor =
        preference === 'fastest' && !isWalk
          ? edgeCategory === 'troncal'
            ? 0.85
            : edgeCategory === 'aeropuerto' || edgeCategory === 'suburbana'
              ? 0.82
              : 1
          : 1;
      const transferAccessPenalty =
        isWalk && nonAccessiblePenalty > 0
          ? (isStopAccessible(nodes[e[0]][0]) ? 0 : nonAccessiblePenalty * 0.5) +
            (isStopAccessible(nodes[e[1]][0]) ? 0 : nonAccessiblePenalty * 0.5)
          : 0;
      const edgeCost = isWalk
        ? transferPenalty + walkWeight * e[2] + transferAccessPenalty
        : Math.max(0.1, e[2] * speedFactor);
      const nextCost = dist[u] + edgeCost;
      if (nextCost < dist[v]) {
        dist[v] = nextCost;
        prev[v] = { u, e };
        push(v, nextCost);
      }
    }
  }

  if (goal < 0) {
    return includeNearby
      ? null
      : runDijkstra(
          originStopIdx,
          destStopIdx,
          preference,
          true,
          prioritizeAccessible,
          excludeSuburban
        );
  }

  const path: [number, number, number, number][] = [];
  let cursor = goal;
  while (prev[cursor]) {
    path.unshift(prev[cursor]!.e);
    cursor = prev[cursor]!.u;
  }

  return {
    path,
    first: cursor >> 1,
    last: goal >> 1,
    startWalk: startWalk[cursor],
    endWalk: targets.get(goal) ?? 0,
  };
}

export interface PlanTripOptions {
  prioritizeAccessible?: boolean;
  excludeSuburban?: boolean;
}

export function planTrip(
  originStopIdx: number,
  destStopIdx: number,
  preference: RoutingPreference = 'balanced',
  liveCorridas: Record<string, CorridaRecord> = {},
  options: PlanTripOptions = {}
): TripPlan | null {
  if (
    originStopIdx < 0 ||
    originStopIdx >= stops.length ||
    destStopIdx < 0 ||
    destStopIdx >= stops.length ||
    originStopIdx === destStopIdx
  ) {
    return null;
  }

  const prioritizeAccessible = Boolean(options.prioritizeAccessible);
  const excludeSuburban = Boolean(options.excludeSuburban);
  const raw = runDijkstra(
    originStopIdx,
    destStopIdx,
    preference,
    false,
    prioritizeAccessible,
    excludeSuburban
  );
  if (!raw) return null;

  const segments: TripSegment[] = [];
  // Comfortable pace (~3 km/h) when least_walking is selected, otherwise ~4.5 km/h
  const walkSpeedMPerMin = preference === 'least_walking' ? 50 : 75;

  if (nodes[raw.first][0] !== originStopIdx) {
    const firstStopIdx = nodes[raw.first][0];
    const fallbackWalk = buildOrthogonalWalkFallback(
      stops[originStopIdx].ll,
      stops[firstStopIdx].ll,
      stops[firstStopIdx].name
    );
    const d = Math.max(10, Math.round(fallbackWalk.distanceMeters));
    segments.push({
      type: 'walk',
      label: 'Acceso peatonal a parada de abordaje',
      fromStopIdx: originStopIdx,
      toStopIdx: firstStopIdx,
      distanceMeters: d,
      estimatedWalkMin: Math.max(1, Math.round(d / walkSpeedMPerMin)),
      path: fallbackWalk.path,
      steps: fallbackWalk.steps,
      streetSource: fallbackWalk.streetSource,
    });
  }

  let rideRun: [number, number, number, number][] = [];

  const flushRide = (run: [number, number, number, number][]) => {
    if (run.length === 0) return;
    const firstNode = nodes[run[0][0]];
    const lastNode = nodes[run[run.length - 1][1]];
    const traceIndex = firstNode[1];
    const trace = traces[traceIndex];
    const meta = ROUTE_BY_CODE[trace.code];
    const corrida = liveCorridas[trace.code];

    const distanceMeters = Math.round(run.reduce((sum, e) => sum + e[2], 0));
    const intermediateStopIndices = run.slice(0, -1).map((e) => nodes[e[1]][0]);

    const speedKmh = meta?.avgSpeedKmh ?? 20;
    const speedMPerMin = (speedKmh * 1000) / 60;
    const estimatedRideMin = Math.max(
      2,
      Math.round(distanceMeters / speedMPerMin + intermediateStopIndices.length * 0.35)
    );
    const freqMin = corrida?.frequencyMinutes ?? meta?.defaultFrequencyMin ?? 15;
    const estimatedWaitMin = Math.max(2, Math.round(freqMin / 2));

    const line: [number, number][] = [];
    for (const e of run) {
      line.push(...buildRideLine(nodes[e[0]], nodes[e[1]]));
    }

    const seg: TripRideSegment = {
      type: 'ride',
      traceIndex,
      routeCode: trace.code,
      routeName: trace.name,
      category: trace.category,
      color: getRouteColor(trace.code, trace.category),
      variant: trace.variant,
      fromStopIdx: firstNode[0],
      toStopIdx: lastNode[0],
      intermediateStopIndices,
      distanceMeters,
      estimatedRideMin,
      estimatedWaitMin,
      line,
    };
    segments.push(seg);
  };

  for (const e of raw.path) {
    if (e[3] === 1) {
      flushRide(rideRun);
      rideRun = [];
      const fromIdx = nodes[e[0]][0];
      const toIdx = nodes[e[1]][0];
      const fallbackWalk = buildOrthogonalWalkFallback(
        stops[fromIdx].ll,
        stops[toIdx].ll,
        stops[toIdx].name
      );
      const d = Math.max(10, Math.round(Math.max(e[2], fallbackWalk.distanceMeters)));
      const seg: TripWalkSegment = {
        type: 'walk',
        label: 'Transbordo entre rutas',
        fromStopIdx: fromIdx,
        toStopIdx: toIdx,
        distanceMeters: d,
        estimatedWalkMin: Math.max(1, Math.round(d / walkSpeedMPerMin)),
        path: fallbackWalk.path,
        steps: fallbackWalk.steps,
        streetSource: fallbackWalk.streetSource,
      };
      segments.push(seg);
    } else {
      rideRun.push(e);
    }
  }
  flushRide(rideRun);

  if (nodes[raw.last][0] !== destStopIdx) {
    const lastStopIdx = nodes[raw.last][0];
    const fallbackWalk = buildOrthogonalWalkFallback(
      stops[lastStopIdx].ll,
      stops[destStopIdx].ll,
      stops[destStopIdx].name
    );
    const d = Math.max(10, Math.round(fallbackWalk.distanceMeters));
    segments.push({
      type: 'walk',
      label: 'Acceso peatonal al destino',
      fromStopIdx: lastStopIdx,
      toStopIdx: destStopIdx,
      distanceMeters: d,
      estimatedWalkMin: Math.max(1, Math.round(d / walkSpeedMPerMin)),
      path: fallbackWalk.path,
      steps: fallbackWalk.steps,
      streetSource: fallbackWalk.streetSource,
    });
  }

  const rides = segments.filter((s): s is TripRideSegment => s.type === 'ride');
  const walks = segments.filter((s): s is TripWalkSegment => s.type === 'walk');

  const totalBusMeters = rides.reduce((sum, r) => sum + r.distanceMeters, 0);
  const totalWalkMeters = walks.reduce((sum, w) => sum + w.distanceMeters, 0);
  const estimatedRideMin = rides.reduce((sum, r) => sum + r.estimatedRideMin, 0);
  const estimatedWaitMin = rides.reduce((sum, r) => sum + r.estimatedWaitMin, 0);
  const estimatedWalkMin = walks.reduce((sum, w) => sum + w.estimatedWalkMin, 0);

  const usedNonAccessibleFallback =
    prioritizeAccessible &&
    rides.some(
      (r) => !isStopAccessible(r.fromStopIdx) || !isStopAccessible(r.toStopIdx)
    );

  return {
    originStopIdx,
    destStopIdx,
    segments,
    totalBusMeters,
    totalWalkMeters,
    transfers: Math.max(0, rides.length - 1),
    estimatedRideMin,
    estimatedWaitMin,
    estimatedWalkMin,
    totalEstimatedMin: estimatedRideMin + estimatedWaitMin + estimatedWalkMin,
    walkSpeedMPerMin,
    usedNonAccessibleFallback,
  };
}

export function findNearestStops(
  lat: number,
  lng: number,
  limitCount = 5
): Array<{ stopIdx: number; stop: Stop; distanceMeters: number }> {
  return stops
    .map((stop, stopIdx) => ({
      stopIdx,
      stop,
      distanceMeters: haversineMeters([lat, lng], stop.ll),
    }))
    .filter((x) => x.stop.traces.length > 0)
    .sort((a, b) => a.distanceMeters - b.distanceMeters)
    .slice(0, limitCount);
}

export function searchStops(
  queryText: string,
  limitCount = 12
): Array<{ stopIdx: number; stop: Stop }> {
  const q = normalizeText(queryText);
  if (!q) {
    return stops
      .map((stop, stopIdx) => ({ stop, stopIdx }))
      .filter((x) => x.stop.official)
      .sort((a, b) => Number(Boolean(b.stop.isTerminal)) - Number(Boolean(a.stop.isTerminal)))
      .slice(0, limitCount);
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const matches: Array<{ stopIdx: number; stop: Stop; score: number }> = [];
  stops.forEach((stop, stopIdx) => {
    if (stop.traces.length === 0) return;
    const nameN = normalizeText(stop.name);
    const codeN = normalizeText(stop.code);
    const hintN = normalizeText(stop.coloniaHint ?? '');
    const addrN = normalizeText(stop.terminalAddress ?? '');
    const routeCodes = stop.traces.map((ti) => normalizeText(traces[ti].code)).join(' ');
    const fullText = `${nameN} ${codeN} ${hintN} ${addrN} ${routeCodes}`;

    const matchesAll = tokens.every((tok) => fullText.includes(tok));
    if (matchesAll) {
      let score = 0;
      if (stop.isTerminal) score += 200;
      if (stop.official) score += 100;
      if (nameN.startsWith(q) || codeN.startsWith(q)) score += 60;
      if (nameN.includes(q)) score += 40;
      if (hintN.includes(q)) score += 25;
      matches.push({ stopIdx, stop, score });
    }
  });

  return matches
    .sort((a, b) => b.score - a.score)
    .slice(0, limitCount)
    .map(({ stopIdx, stop }) => ({ stopIdx, stop }));
}

export function searchColonias(queryText: string): ColoniaEntry[] {
  const q = normalizeText(queryText);
  if (!q) return COLONIAS_DIRECTORY;
  const tokens = q.split(/\s+/).filter(Boolean);

  return COLONIAS_DIRECTORY.filter((col) => {
    const haystack = [
      col.name,
      col.municipality,
      col.notes,
      col.routes.join(' '),
      ...(col.aliases ?? []),
    ]
      .map(normalizeText)
      .join(' ');
    return tokens.every((tok) => haystack.includes(tok));
  });
}

export function getNearestStopForColonia(
  col: ColoniaEntry
): { stopIdx: number; stop: Stop; distanceMeters: number } | null {
  return findNearestStops(col.center[0], col.center[1], 1)[0] ?? null;
}

export function getStopsForRoute(routeCode: string, variant?: number): Array<{ stopIdx: number; stop: Stop }> {
  const traceOrder = new Map<number, number>();
  traces.forEach((t, i) => {
    if (t.code === routeCode && (variant === undefined || t.variant === variant)) {
      traceOrder.set(i, traceOrder.size);
    }
  });

  const matchedNodes = nodes
    .filter((n) => traceOrder.has(n[1]))
    .sort((a, b) => {
      const orderDiff = (traceOrder.get(a[1]) ?? 0) - (traceOrder.get(b[1]) ?? 0);
      if (orderDiff !== 0) return orderDiff;
      if (a[2] !== b[2]) return a[2] - b[2];
      if (a[3] !== b[3]) return a[3] - b[3];
      const aTerm = stops[a[0]]?.isTerminal ? 1 : 0;
      const bTerm = stops[b[0]]?.isTerminal ? 1 : 0;
      if (aTerm !== bTerm) return a[3] === 1 ? aTerm - bTerm : bTerm - aTerm;
      return 0;
    });

  const seen = new Set<number>();
  const ordered: Array<{ stopIdx: number; stop: Stop }> = [];

  for (const n of matchedNodes) {
    if (!seen.has(n[0])) {
      seen.add(n[0]);
      ordered.push({ stopIdx: n[0], stop: stops[n[0]] });
    }
  }
  return ordered;
}

export function getRouteCategoryCounts(): Record<RouteCategory, number> {
  const counts: Record<RouteCategory, number> = {
    alimentadora: 0,
    troncal: 0,
    aeropuerto: 0,
    suburbana: 0,
  };
  const seenCodes = new Set<string>();
  for (const t of traces) {
    if (!seenCodes.has(t.code)) {
      seenCodes.add(t.code);
      counts[t.category]++;
    }
  }
  return counts;
}

export function buildGoogleMapsTripUrl(origin: [number, number], dest: [number, number]): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${origin[0]},${origin[1]}&destination=${dest[0]},${dest[1]}&travelmode=transit`;
}

export function buildGoogleMapsStopUrl(ll: [number, number]): string {
  return `https://www.google.com/maps/search/?api=1&query=${ll[0]},${ll[1]}`;
}

export function buildShareableTripSummary(plan: TripPlan): string {
  const origin = stops[plan.originStopIdx];
  const dest = stops[plan.destStopIdx];
  const lines = [
    `Ruta PlataBús Line`,
    `Origen: ${origin.name} (${origin.code})`,
    `Destino: ${dest.name} (${dest.code})`,
    `Duración estimada: ${plan.totalEstimatedMin} min | Transbordos: ${plan.transfers}`,
    `Distancia en bus: ${formatDistance(plan.totalBusMeters)}`,
    '',
    'Pasos:',
  ];
  plan.segments.forEach((seg, idx) => {
    if (seg.type === 'walk') {
      lines.push(
        `${idx + 1}. Caminar ${formatDistance(seg.distanceMeters)} (${seg.estimatedWalkMin} min): ${stops[seg.fromStopIdx].name} -> ${stops[seg.toStopIdx].name}`
      );
      if (seg.steps && seg.steps.length > 0) {
        seg.steps.forEach((st) => {
          const distTag = st.distanceMeters > 0 ? ` (${formatDistance(st.distanceMeters)})` : '';
          lines.push(`   - ${st.instruction}${distTag}`);
        });
      }
    } else {
      lines.push(
        `${idx + 1}. Abordar ${seg.routeCode} (${seg.routeName}) en ${stops[seg.fromStopIdx].name} hasta ${stops[seg.toStopIdx].name} (~${seg.estimatedRideMin} min)`
      );
    }
  });
  return lines.join('\n');
}
