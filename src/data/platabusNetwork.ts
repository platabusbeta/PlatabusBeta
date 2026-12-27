import {
  SU01_IDA_LINE,
  SU01_STOPS_CONFIG,
  SU01_VUELTA_LINE,
} from './airportRoute';
import {
  SU02_IDA_LINE,
  SU02_STOPS_CONFIG,
  SU02_VUELTA_LINE,
} from './trancosoRoute';
import {
  SU03_IDA_LINE,
  SU03_STOPS_CONFIG,
  SU03_VUELTA_LINE,
} from './tacoalecheRoute';
import { COLONIAS_DIRECTORY } from './colonias';
import rawNetworkJson from './networkRaw.json';
import {
  NetworkData,
  RouteCategory,
  RouteMeta,
  Stop,
  TerminalMeta,
  Trace,
} from '../types/transit';

export const CATEGORY_COLORS: Record<RouteCategory, string> = {
  alimentadora: '#C026D3', // Base multicolor (cada ruta AL01–AL25 tiene su propio color)
  troncal: '#16A34A', // Verde
  aeropuerto: '#111827', // Negro
  suburbana: '#2563EB', // Azul (Trancoso TRAN01; Tacoaleche TACO01 usa #EA580C naranja)
};

// Colores únicos para cada Alimentadora / Auxiliar (AL01–AL25),
// estrictamente separados de Troncales (#16A34A verde), Aeropuerto (#111827 negro)
// y Suburbanas (TRAN01 #2563EB azul, TACO01 #EA580C naranja).
export const ROUTE_COLOR_OVERRIDES: Record<string, string> = {
  // Suburbanas (reservados y fijos)
  TRAN01: '#2563EB', // Azul · Trancoso
  TACO01: '#EA580C', // Naranja · Tacoaleche
  // Auxiliares
  AL01: '#0D9488', // Turquesa
  AL02: '#0891B2', // Cian
  // Alimentadoras (paleta metro multicolor de alto contraste)
  AL03: '#7C3AED', // Violeta
  AL04: '#DB2777', // Rosa fuerte
  AL05: '#BE123C', // Carmesí
  AL06: '#9333EA', // Morado
  AL07: '#0E7490', // Aguamarina oscuro
  AL08: '#C026D3', // Fucsia
  AL09: '#E11D48', // Frambuesa
  AL10: '#6D28D9', // Púrpura
  AL11: '#A21CAF', // Magenta oscuro
  AL12: '#9F1239', // Vino
  AL13: '#0F766E', // Petróleo
  AL14: '#8B5CF6', // Lavanda intenso
  AL15: '#EC4899', // Rosa mexicano
  AL16: '#B91C1C', // Rubí
  AL17: '#5B21B6', // Uva
  AL18: '#06B6D4', // Aqua
  AL19: '#D946EF', // Orquídea
  AL20: '#BE185D', // Bugambilia
  AL21: '#115E59', // Jade oscuro
  AL22: '#7E22CE', // Amatista
  AL23: '#9D174D', // Cereza
  AL24: '#86198F', // Ciruela
  AL25: '#CA8A04', // Dorado mostaza
};

export const ALIMENTADORA_COLOR_NAMES: Record<string, string> = {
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

export const ALIMENTADORA_SWATCHES = [
  '#0D9488',
  '#7C3AED',
  '#C026D3',
  '#DB2777',
  '#BE123C',
  '#CA8A04',
];

export function getRouteColor(code: string, category: RouteCategory): string {
  return ROUTE_COLOR_OVERRIDES[code] ?? CATEGORY_COLORS[category];
}

export const CATEGORY_LABELS: Record<
  RouteCategory,
  { title: string; subtitle: string; badgeText: string }
> = {
  alimentadora: {
    title: 'Alimentadoras y Auxiliares',
    subtitle: 'Recorren colonias y fraccionamientos con un color único por ruta en el mapa.',
    badgeText: 'Multicolor · Colonias',
  },
  troncal: {
    title: 'Troncales',
    subtitle: 'Circulan por el corredor principal del Boulevard Zacatecas–Guadalupe.',
    badgeText: 'Verde · Boulevard',
  },
  aeropuerto: {
    title: 'Aeropuerto (SU01)',
    subtitle: 'Trayecto ejecutivo entre Terminal Zacatecas, Parque Industrial y Aeropuerto.',
    badgeText: 'Negro · Aeropuerto',
  },
  suburbana: {
    title: 'Suburbanas (TRAN01 · TACO01)',
    subtitle: 'Rutas intermunicipales de ida y vuelta: Trancoso (azul) y Tacoaleche (naranja).',
    badgeText: 'Azul / Naranja · Suburbanas',
  },
};

export const TRANSIT_TERMINALS: TerminalMeta[] = [
  {
    code: 'TERM-HG',
    name: 'Terminal Zacatecas',
    shortName: 'Terminal Zacatecas',
    address: 'Junto al Hospital General "Luz González Cosío", Circuito Ciudad Gobierno, Zacatecas, Zac.',
    ll: [22.77748, -102.61898],
    description:
      'Terminal Poniente de Zacatecas (junto al Hospital General "Luz González Cosío"), enlace de Troncal TR1, alimentadoras AL03 y AL20 y servicio ejecutivo SU01 al Parque Industrial y Aeropuerto.',
    routes: ['TR1', 'AL03', 'AL20', 'SU01'],
  },
  {
    code: 'TERM-GPE',
    name: 'Terminal Guadalupe · Avenida (Vialidad) Siglo XXI',
    shortName: 'Terminal Guadalupe',
    address: 'Avenida (Vialidad) Siglo XXI, C.P. 98615, Guadalupe, Zac.',
    ll: [22.77114, -102.47642],
    description:
      'Terminal Oriente de transferencia en Vialidad Siglo XXI (C.P. 98615) con salida de Troncales TR1, TR2 y enlace AL13 hacia San Agustín.',
    routes: ['TR1', 'TR2', 'AL13'],
  },
];

function haversineMeters(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const lat1 = toRad(a[0]);
  const lat2 = toRad(b[0]);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function polylineDistMeters(line: [number, number][], startIdx: number, endIdx: number): number {
  const from = Math.max(0, Math.min(startIdx, endIdx));
  const to = Math.min(line.length - 1, Math.max(startIdx, endIdx));
  let sum = 0;
  for (let i = from; i < to; i++) {
    sum += haversineMeters(line[i], line[i + 1]);
  }
  return Math.max(25, Math.round(sum));
}

interface RawNetwork {
  stops: Array<{
    code: string;
    name: string;
    ll: [number, number];
    official: boolean;
    route?: number;
    traces: number[];
  }>;
  traces: Array<{
    code: string;
    name: string;
    variant: number;
    line: [number, number][];
    group: string;
  }>;
  nodes: [number, number, number, number][];
  edges: [number, number, number, number][];
}

function classifyHtmlGroup(group: string): RouteCategory {
  if (group === 'Troncal') return 'troncal';
  return 'alimentadora';
}

// Official Calzada / Vialidad Siglo XXI road geometry (OSM Ways 359694598 & 359694606)
// connecting Carretera 45 (Martínez Domínguez) directly north/south to Terminal Guadalupe
const SIGLO_XXI_NB_LINE: [number, number][] = [
  [22.7507, -102.47702], // Junction Carretera 45 / Calzada Siglo XXI
  [22.75099, -102.47699],
  [22.75127, -102.47689],
  [22.7514, -102.47682],
  [22.75165, -102.47661], // EX-29 siglo XXI (NB)
  [22.75193, -102.47648],
  [22.75212, -102.47639],
  [22.75227, -102.47635],
  [22.75382, -102.47613],
  [22.75494, -102.47598],
  [22.75558, -102.47588],
  [22.7566, -102.47573],
  [22.75711, -102.47562], // EX-30 Ámericas (Preparatoria CM) (NB)
  [22.75833, -102.47574],
  [22.75886, -102.47574],
  [22.75988, -102.47559],
  [22.76058, -102.47549],
  [22.76265, -102.47519],
  [22.76319, -102.47517],
  [22.76417, -102.4752],
  [22.76524, -102.47525],
  [22.76622, -102.47529],
  [22.7669, -102.47532],
  [22.76808, -102.47537],
  [22.76889, -102.4754],
  [22.76972, -102.47543],
  [22.77062, -102.47548],
  [22.77075, -102.47551],
  [22.7709, -102.47561],
  [22.77101, -102.47577],
  [22.77108, -102.4761],
  [22.77114, -102.47642], // Terminal Guadalupe (TERM-GPE)
];

const SIGLO_XXI_SB_LINE: [number, number][] = [
  [22.77114, -102.47642], // Terminal Guadalupe (TERM-GPE)
  [22.77099, -102.47634],
  [22.77086, -102.47593],
  [22.77072, -102.47572],
  [22.7705, -102.47567],
  [22.7697, -102.47564],
  [22.76808, -102.47556],
  [22.76685, -102.47551],
  [22.76616, -102.47549],
  [22.76512, -102.47545],
  [22.76336, -102.47537],
  [22.76243, -102.47542],
  [22.76063, -102.4757],
  [22.75991, -102.4758],
  [22.75887, -102.47595],
  [22.75835, -102.47594],
  [22.75705, -102.47589], // EX-38 ÁMERICAS (O-P) (SB)
  [22.75647, -102.47595],
  [22.75504, -102.47615],
  [22.75247, -102.47653],
  [22.75206, -102.47664],
  [22.75162, -102.47698], // EX-39 SIGLO XXI (O-P) (SB)
  [22.7512, -102.47716],
  [22.75099, -102.47721],
  [22.75099, -102.47758],
  [22.75099, -102.47824],
  [22.75098, -102.47951],
  [22.75098, -102.48087], // EX-42 MARTINEZ DOMINGUEZ (O-P) (WB)
];

function applySigloXxiTroncalFix(
  stops: Stop[],
  traces: Trace[],
  nodes: [number, number, number, number][],
  edges: [number, number, number, number][]
) {
  const findTraceIdx = (code: string, variant: number) =>
    traces.findIndex((t) => t.code === code && t.variant === variant);
  const tr1V1Idx = findTraceIdx('TR1', 1);
  const tr1V2Idx = findTraceIdx('TR1', 2);
  const tr2V1Idx = findTraceIdx('TR2', 1);
  if (tr1V1Idx < 0 || tr1V2Idx < 0 || tr2V1Idx < 0) return;

  const stopIdxByCode = new Map<string, number>();
  stops.forEach((s, idx) => stopIdxByCode.set(s.code, idx));
  const ex29Idx = stopIdxByCode.get('EX-29');
  const ex30Idx = stopIdxByCode.get('EX-30');
  const ex38Idx = stopIdxByCode.get('EX-38');
  const ex39Idx = stopIdxByCode.get('EX-39');
  const ex42Idx = stopIdxByCode.get('EX-42');
  if (
    ex29Idx === undefined ||
    ex30Idx === undefined ||
    ex38Idx === undefined ||
    ex39Idx === undefined ||
    ex42Idx === undefined
  ) {
    return;
  }

  // Segment indices inside SIGLO_XXI_NB_LINE & SIGLO_XXI_SB_LINE
  const NB_EX29_OFFSET = 4; // [22.75165, -102.47661]
  const NB_EX30_OFFSET = 12; // [22.75711, -102.47562]
  const SB_EX38_SEG = 16; // [22.75705, -102.47589]
  const SB_EX39_SEG = 21; // [22.75162, -102.47698]
  const SB_EX42_SEG = 27; // [22.75098, -102.48087]

  // 1. Update polylines along Calzada Siglo XXI:
  // - TR1 v1 (Zacatecas -> Terminal Guadalupe): keep 0..488, then go north via Calzada Siglo XXI
  // - TR1 v2 (Terminal Guadalupe -> Zacatecas): keep original Avenida Villa de Guadalupe trace intact
  // - TR2 v1: keep only the northbound return into Terminal Guadalupe via Calzada Siglo XXI
  //   (starts at EX-42 Martínez Domínguez westbound to Cieneguillas and returns via Calzada Siglo XXI NB)
  const tr1V1KeepLen = 489;
  traces[tr1V1Idx].line = [
    ...traces[tr1V1Idx].line.slice(0, tr1V1KeepLen),
    ...SIGLO_XXI_NB_LINE.map((p) => [p[0], p[1]] as [number, number]),
  ];

  const tr2V1StartAnchor: [number, number] = [22.75098, -102.48087]; // EX-42 MARTINEZ DOMINGUEZ (O-P)
  const tr2V1StartJoinIdx = 49; // [22.75098, -102.48166]
  const tr2V1EndKeepLen = 1196; // up to [1195] = [22.75071, -102.47718]
  const tr2V1Shift = 1 - tr2V1StartJoinIdx;
  const tr2V1NbBase = 1 + (tr2V1EndKeepLen - tr2V1StartJoinIdx);
  traces[tr2V1Idx].line = [
    [tr2V1StartAnchor[0], tr2V1StartAnchor[1]],
    ...traces[tr2V1Idx].line.slice(tr2V1StartJoinIdx, tr2V1EndKeepLen),
    ...SIGLO_XXI_NB_LINE.map((p) => [p[0], p[1]] as [number, number]),
  ];

  // 2. Retire misplaced nodes on TR1 v1 (>488) and TR2 v1 (replaced ends) and adjust shifted indices.
  // TR1 v2 keeps all of its Avenida Villa de Guadalupe nodes untouched.
  const retiredNodeIndices = new Set<number>();

  nodes.forEach((n, ni) => {
    if (n[1] === tr1V1Idx && n[2] > 488) {
      retiredNodeIndices.add(ni);
    } else if (n[1] === tr2V1Idx) {
      if (n[2] < tr2V1StartJoinIdx || n[2] >= tr2V1EndKeepLen) {
        retiredNodeIndices.add(ni);
      } else {
        n[2] += tr2V1Shift;
      }
    }
  });

  // 3. Insert corrected Siglo XXI stop nodes in exact travel order
  const addNode = (stopIdx: number, traceIdx: number, segIdx: number): number => {
    const ni = nodes.length;
    nodes.push([stopIdx, traceIdx, segIdx, 0]);
    if (!stops[stopIdx].traces.includes(traceIdx)) {
      stops[stopIdx].traces.push(traceIdx);
    }
    return ni;
  };

  // TR1 v1 northbound Siglo XXI: EX-29 -> EX-30 (before TERM-GPE)
  const tr1V1Ex29Node = addNode(ex29Idx, tr1V1Idx, tr1V1KeepLen + NB_EX29_OFFSET);
  const tr1V1Ex30Node = addNode(ex30Idx, tr1V1Idx, tr1V1KeepLen + NB_EX30_OFFSET);

  // TR2 v1 starts at EX-42 (Martínez Domínguez westbound) and returns northbound via EX-29 -> EX-30
  const tr2V1Ex42Node = addNode(ex42Idx, tr2V1Idx, 0);
  const tr2V1Ex29Node = addNode(ex29Idx, tr2V1Idx, tr2V1NbBase + NB_EX29_OFFSET);
  const tr2V1Ex30Node = addNode(ex30Idx, tr2V1Idx, tr2V1NbBase + NB_EX30_OFFSET);

  // 4. Clean stop.traces for Siglo XXI stops
  stops[ex29Idx].traces = [tr1V1Idx, tr2V1Idx];
  stops[ex30Idx].traces = [tr1V1Idx, tr2V1Idx];
  stops[ex38Idx].traces = [];
  stops[ex39Idx].traces = [];
  stops[ex42Idx].traces = [tr2V1Idx];

  // 5. Filter out retired nodes' edges & stale ride edges on patched TR1 v1 / TR2 v1, then compact nodes & remap edge indices
  const patchedTraceSet = new Set([tr1V1Idx, tr2V1Idx]);
  const retainedEdges = edges.filter((e) => {
    if (retiredNodeIndices.has(e[0]) || retiredNodeIndices.has(e[1])) return false;
    if (e[3] === 0 && patchedTraceSet.has(nodes[e[0]][1])) return false;
    return true;
  });

  const oldToNew = new Map<number, number>();
  const compactedNodes: [number, number, number, number][] = [];
  nodes.forEach((n, oldIdx) => {
    if (retiredNodeIndices.has(oldIdx)) return;
    oldToNew.set(oldIdx, compactedNodes.length);
    compactedNodes.push(n);
  });

  nodes.length = 0;
  nodes.push(...compactedNodes);

  edges.length = 0;
  for (const e of retainedEdges) {
    const u = oldToNew.get(e[0]);
    const v = oldToNew.get(e[1]);
    if (u !== undefined && v !== undefined) {
      edges.push([u, v, e[2], e[3]]);
    }
  }

  for (const ti of [tr1V1Idx, tr2V1Idx]) {
    const activeNodes = nodes
      .map((n, ni) => ({ n, ni }))
      .filter((x) => x.n[1] === ti)
      .sort((a, b) => a.n[2] - b.n[2] || a.n[3] - b.n[3]);
    for (let i = 0; i < activeNodes.length - 1; i++) {
      const a = activeNodes[i];
      const b = activeNodes[i + 1];
      const rideDist = polylineDistMeters(traces[ti].line, a.n[2], b.n[2]);
      edges.push([a.ni, b.ni, rideDist, 0]);
    }
  }

  // 6. Wire walking transfer edges across Calzada Siglo XXI & Martínez Domínguez
  const activeNodesForStop = (stopIdx: number) =>
    nodes
      .map((n, ni) => ({ n, ni }))
      .filter((x) => x.n[0] === stopIdx)
      .map((x) => x.ni);

  const linkBidirectional = (aNodes: number[], bNodes: number[], distMeters: number) => {
    for (const a of aNodes) {
      for (const b of bNodes) {
        if (a !== b && nodes[a][1] !== nodes[b][1]) {
          edges.push([a, b, distMeters, 1]);
          edges.push([b, a, distMeters, 1]);
        }
      }
    }
  };

  const remapped = (oldNi: number) => oldToNew.get(oldNi)!;
  const ex15Idx = stopIdxByCode.get('EX-15');
  const inv006Idx = stopIdxByCode.get('INV-006');
  // Martínez Domínguez westbound transfers (EX-15 <-> EX-42 and INV-006 <-> EX-42)
  if (ex15Idx !== undefined) {
    linkBidirectional(
      activeNodesForStop(ex15Idx),
      [remapped(tr2V1Ex42Node)],
      89
    );
  }
  if (inv006Idx !== undefined) {
    linkBidirectional(
      activeNodesForStop(inv006Idx),
      [remapped(tr2V1Ex42Node)],
      42
    );
  }

  // Connect AL11 eastern terminus (P-667 / PP-0518 / PP-0587 on Av. Villa de Guadalupe) to Martínez Domínguez (EX-42 / EX-15)
  for (const al11StopCode of ['P-667', 'PP-0518', 'PP-0587']) {
    const sIdx = stopIdxByCode.get(al11StopCode);
    if (sIdx === undefined) continue;
    const alNodes = activeNodesForStop(sIdx);
    linkBidirectional(
      alNodes,
      [remapped(tr2V1Ex42Node)],
      262
    );
    if (ex15Idx !== undefined) {
      linkBidirectional(alNodes, activeNodesForStop(ex15Idx), 337);
    }
  }

  // 7. Prune stale TR1/TR2 trace references from stops left behind on the retired
  // Av. Villas de Guadalupe detour (and northern approach) that have no active node
  // on those traces and lie more than 50 m from the corrected polyline.
  const minDistToPolyline = (ll: [number, number], line: [number, number][]): number => {
    const ky = 111320;
    const kx = ky * Math.cos((ll[0] * Math.PI) / 180);
    let best = Infinity;
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i];
      const b = line[i + 1];
      const ax = (a[1] - ll[1]) * kx;
      const ay = (a[0] - ll[0]) * ky;
      const bx = (b[1] - ll[1]) * kx;
      const by = (b[0] - ll[0]) * ky;
      const dx = bx - ax;
      const dy = by - ay;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
      const d = Math.hypot(ax + t * dx, ay + t * dy);
      if (d < best) best = d;
    }
    return best;
  };

  const activeTracesByStop = new Map<number, Set<number>>();
  nodes.forEach((n) => {
    let set = activeTracesByStop.get(n[0]);
    if (!set) {
      set = new Set<number>();
      activeTracesByStop.set(n[0], set);
    }
    set.add(n[1]);
  });

  const retiredTr2SbStopCodes = new Set([
    'EX-38',
    'EX-39',
    'P-387',
    'INV-007',
    'PR-0066',
    'PR-0068',
    'PR-0069',
    'PR-0070',
    'PR-0071',
    'PR-0072',
    'PR-0073',
  ]);

  stops.forEach((stop, stopIdx) => {
    if (stop.isTerminal) return;
    const activeSet = activeTracesByStop.get(stopIdx);
    stop.traces = stop.traces.filter((ti) => {
      if (ti === tr2V1Idx && retiredTr2SbStopCodes.has(stop.code)) return false;
      if (!patchedTraceSet.has(ti)) return true;
      if (activeSet?.has(ti)) return true;
      return minDistToPolyline(stop.ll, traces[ti].line) <= 50;
    });
  });
}

function buildNetwork(): NetworkData {
  const raw = rawNetworkJson as unknown as RawNetwork;

  const stops: Stop[] = raw.stops.map((s) => ({
    ...s,
    traces: [...s.traces],
    accessible: s.official,
  }));

  const traces: Trace[] = raw.traces.map((t) => ({
    ...t,
    line: t.line.map((p) => [p[0], p[1]] as [number, number]),
    category: classifyHtmlGroup(t.group),
  }));

  const nodes: [number, number, number, number][] = raw.nodes.map(
    (n) => [n[0], n[1], n[2], n[3]]
  );
  const edges: [number, number, number, number][] = raw.edges.map(
    (e) => [e[0], e[1], e[2], e[3]]
  );

  // Correct Troncal TR1 / TR2 routing along Calzada Siglo XXI before wiring terminals
  applySigloXxiTroncalFix(stops, traces, nodes, edges);

  // Build trace index helpers to attach the two main Terminals into the routing graph
  const findTraceIdx = (code: string, variant: number) =>
    traces.findIndex((t) => t.code === code && t.variant === variant);

  const traceNodesSorted = (traceIdx: number) =>
    nodes
      .map((n, idx) => ({ n, idx }))
      .filter((x) => x.n[1] === traceIdx)
      .sort((a, b) => a.n[2] - b.n[2]);

  const nodesByStop = new Map<number, number[]>();
  nodes.forEach((n, nodeIdx) => {
    const arr = nodesByStop.get(n[0]) ?? [];
    arr.push(nodeIdx);
    nodesByStop.set(n[0], arr);
  });

  const wireTerminalNodeOnTrace = (
    stopIdx: number,
    traceIdx: number,
    atEnd: 'start' | 'end'
  ): number | null => {
    if (traceIdx < 0) return null;
    const tr = traces[traceIdx];
    const sorted = traceNodesSorted(traceIdx);
    if (sorted.length === 0) return null;

    if (!stops[stopIdx].traces.includes(traceIdx)) {
      stops[stopIdx].traces.push(traceIdx);
    }

    const segIdx = atEnd === 'start' ? 0 : Math.max(0, tr.line.length - 2);
    const tRatio = atEnd === 'start' ? 0 : 1;
    const nodeIdx = nodes.length;
    nodes.push([stopIdx, traceIdx, segIdx, tRatio]);

    const arr = nodesByStop.get(stopIdx) ?? [];
    for (const other of arr) {
      edges.push([nodeIdx, other, 20, 1]);
      edges.push([other, nodeIdx, 20, 1]);
    }
    nodesByStop.set(stopIdx, [...arr, nodeIdx]);

    if (atEnd === 'start') {
      const firstExisting = sorted[0];
      const rideDist = polylineDistMeters(tr.line, 0, firstExisting.n[2]);
      edges.push([nodeIdx, firstExisting.idx, rideDist, 0]);
    } else {
      const lastExisting = sorted[sorted.length - 1];
      const rideDist = polylineDistMeters(
        tr.line,
        lastExisting.n[2],
        tr.line.length - 1
      );
      edges.push([lastExisting.idx, nodeIdx, rideDist, 0]);
    }

    return nodeIdx;
  };

  // Add both official Terminals cleanly into stops + graph
  const tr1V1Idx = findTraceIdx('TR1', 1);
  const tr1V2Idx = findTraceIdx('TR1', 2);
  const tr2V1Idx = findTraceIdx('TR2', 1);
  const al03V1Idx = findTraceIdx('AL03', 1);
  const al13V1Idx = findTraceIdx('AL13', 1);
  const al13V2Idx = findTraceIdx('AL13', 2);
  const al20V1Idx = findTraceIdx('AL20', 1);

  const createdTerminalNodes: number[] = [];

  const termHgStopIdx = stops.length;
  stops.push({
    code: TRANSIT_TERMINALS[0].code,
    name: TRANSIT_TERMINALS[0].name,
    ll: TRANSIT_TERMINALS[0].ll,
    official: true,
    traces: [],
    accessible: true,
    isTerminal: true,
    terminalShortName: TRANSIT_TERMINALS[0].shortName,
    terminalAddress: TRANSIT_TERMINALS[0].address,
  });
  [
    wireTerminalNodeOnTrace(termHgStopIdx, tr1V1Idx, 'start'),
    wireTerminalNodeOnTrace(termHgStopIdx, tr1V2Idx, 'end'),
    wireTerminalNodeOnTrace(termHgStopIdx, al03V1Idx, 'start'),
    wireTerminalNodeOnTrace(termHgStopIdx, al20V1Idx, 'start'),
  ].forEach((n) => {
    if (n !== null) createdTerminalNodes.push(n);
  });

  const termGpeStopIdx = stops.length;
  stops.push({
    code: TRANSIT_TERMINALS[1].code,
    name: TRANSIT_TERMINALS[1].name,
    ll: TRANSIT_TERMINALS[1].ll,
    official: true,
    traces: [],
    accessible: true,
    isTerminal: true,
    terminalShortName: TRANSIT_TERMINALS[1].shortName,
    terminalAddress: TRANSIT_TERMINALS[1].address,
  });
  [
    wireTerminalNodeOnTrace(termGpeStopIdx, tr1V1Idx, 'end'),
    wireTerminalNodeOnTrace(termGpeStopIdx, tr1V2Idx, 'start'),
    wireTerminalNodeOnTrace(termGpeStopIdx, tr2V1Idx, 'end'),
    wireTerminalNodeOnTrace(termGpeStopIdx, al13V1Idx, 'end'),
    wireTerminalNodeOnTrace(termGpeStopIdx, al13V2Idx, 'start'),
  ].forEach((n) => {
    if (n !== null) createdTerminalNodes.push(n);
  });

  // Add SU01 (Terminal Zacatecas <-> Parque Industrial Calera/Sumar I <-> Aeropuerto Intl. Zacatecas)
  const su01V1Idx = traces.length;
  traces.push({
    code: 'SU01',
    name: 'SU01 · Terminal Zacatecas – Parque Industrial – Aeropuerto',
    variant: 1,
    line: SU01_IDA_LINE.map((p) => [p[0], p[1]] as [number, number]),
    group: 'Aeropuerto',
    category: 'aeropuerto',
  });

  const su01V2Idx = traces.length;
  traces.push({
    code: 'SU01',
    name: 'SU01 · Terminal Zacatecas – Parque Industrial – Aeropuerto',
    variant: 2,
    line: SU01_VUELTA_LINE.map((p) => [p[0], p[1]] as [number, number]),
    group: 'Aeropuerto',
    category: 'aeropuerto',
  });

  const addSuStop = (
    code: string,
    name: string,
    ll: [number, number],
    traceList: number[],
    coloniaHint?: string
  ): number => {
    const idx = stops.length;
    stops.push({
      code,
      name,
      ll: [ll[0], ll[1]],
      official: true,
      traces: traceList,
      accessible: true,
      coloniaHint,
    });
    return idx;
  };

  const addSuNode = (
    stopIdx: number,
    traceIdx: number,
    segIdx: number,
    tRatio = 0
  ): number => {
    const ni = nodes.length;
    nodes.push([stopIdx, traceIdx, segIdx, tRatio]);
    const arr = nodesByStop.get(stopIdx) ?? [];
    arr.push(ni);
    nodesByStop.set(stopIdx, arr);
    return ni;
  };

  const idaCfg = SU01_STOPS_CONFIG.idaIndices;
  const vueltaCfg = SU01_STOPS_CONFIG.vueltaIndices;

  const suPimNIdx = addSuStop(
    'SU-PIM-N',
    'Entronque La Pimienta / Mex-45 (Ida)',
    SU01_IDA_LINE[idaCfg.pimienta],
    [su01V1Idx],
    'La Pimienta · Carretera Zacatecas–Fresnillo'
  );
  const suMorNIdx = addSuStop(
    'SU-MOR-N',
    'Morelos / Carretera Zacatecas–Fresnillo (Ida)',
    SU01_IDA_LINE[idaCfg.morelos],
    [su01V1Idx],
    'Morelos · Carretera Federal 45'
  );
  const suPinIdx = addSuStop(
    'SU-PIN',
    'Parque Industrial de Calera / Sumar I (Av. Producción)',
    SU01_IDA_LINE[idaCfg.parqueIndustrial],
    [su01V1Idx, su01V2Idx],
    'Parque Industrial Sumar I · Calera · Av. Producción'
  );
  const suRamNIdx = addSuStop(
    'SU-RAM-N',
    'Entronque Ramal al Aeropuerto (Ida)',
    SU01_IDA_LINE[idaCfg.ramalAeropuerto],
    [su01V1Idx],
    'Ramal a Aeropuerto · Calera'
  );
  const suAeroIdx = addSuStop(
    'SU-AERO',
    'Aeropuerto Intl. General Leobardo C. Ruiz (Zacatecas)',
    SU01_IDA_LINE[SU01_IDA_LINE.length - 1],
    [su01V1Idx, su01V2Idx],
    'Aeropuerto Internacional de Zacatecas · ZCL · Calera'
  );
  const suRamSIdx = addSuStop(
    'SU-RAM-S',
    'Entronque Ramal al Aeropuerto (Vuelta)',
    SU01_VUELTA_LINE[vueltaCfg.ramalAeropuerto],
    [su01V2Idx],
    'Ramal a Aeropuerto · Calera'
  );
  const suMorSIdx = addSuStop(
    'SU-MOR-S',
    'Morelos / Libramiento Fresnillo–Zacatecas (Vuelta)',
    SU01_VUELTA_LINE[vueltaCfg.morelos],
    [su01V2Idx],
    'Morelos · Libramiento Mex-45'
  );
  const suPimSIdx = addSuStop(
    'SU-PIM-S',
    'Entronque La Pimienta / Mex-45 (Vuelta)',
    SU01_VUELTA_LINE[vueltaCfg.pimienta],
    [su01V2Idx],
    'La Pimienta · Carretera Fresnillo–Zacatecas'
  );

  // Ida ride nodes & edges: TERM-HG -> La Pimienta -> Morelos -> Parque Industrial -> Ramal -> Aeropuerto
  const idaNodeSequence = [
    addSuNode(suPimNIdx, su01V1Idx, idaCfg.pimienta, 0),
    addSuNode(suMorNIdx, su01V1Idx, idaCfg.morelos, 0),
    addSuNode(suPinIdx, su01V1Idx, idaCfg.parqueIndustrial, 0),
    addSuNode(suRamNIdx, su01V1Idx, idaCfg.ramalAeropuerto, 0),
    addSuNode(suAeroIdx, su01V1Idx, SU01_IDA_LINE.length - 2, 1),
  ];
  for (let i = 0; i < idaNodeSequence.length - 1; i++) {
    const a = idaNodeSequence[i];
    const b = idaNodeSequence[i + 1];
    const endSeg =
      nodes[b][3] === 1 ? nodes[b][2] + 1 : nodes[b][2];
    const dist = polylineDistMeters(traces[su01V1Idx].line, nodes[a][2], endSeg);
    edges.push([a, b, dist, 0]);
  }

  // Vuelta ride nodes & edges: Aeropuerto -> Ramal -> Parque Industrial -> Morelos -> La Pimienta -> TERM-HG
  const vueltaNodeSequence = [
    addSuNode(suAeroIdx, su01V2Idx, 0, 0),
    addSuNode(suRamSIdx, su01V2Idx, vueltaCfg.ramalAeropuerto, 0),
    addSuNode(suPinIdx, su01V2Idx, vueltaCfg.parqueIndustrial, 0),
    addSuNode(suMorSIdx, su01V2Idx, vueltaCfg.morelos, 0),
    addSuNode(suPimSIdx, su01V2Idx, vueltaCfg.pimienta, 0),
  ];
  for (let i = 0; i < vueltaNodeSequence.length - 1; i++) {
    const a = vueltaNodeSequence[i];
    const b = vueltaNodeSequence[i + 1];
    const dist = polylineDistMeters(traces[su01V2Idx].line, nodes[a][2], nodes[b][2]);
    edges.push([a, b, dist, 0]);
  }

  // Allow transferring at shared SU01 stops (Aeropuerto & Parque Industrial) between Ida and Vuelta
  const suPinIdaNode = idaNodeSequence[2];
  const suPinVueltaNode = vueltaNodeSequence[2];
  edges.push([suPinIdaNode, suPinVueltaNode, 15, 1]);
  edges.push([suPinVueltaNode, suPinIdaNode, 15, 1]);

  const suAeroIdaNode = idaNodeSequence[4];
  const suAeroVueltaNode = vueltaNodeSequence[0];
  edges.push([suAeroIdaNode, suAeroVueltaNode, 10, 1]);
  edges.push([suAeroVueltaNode, suAeroIdaNode, 10, 1]);

  // Wire Terminal Zacatecas (TERM-HG) onto SU01 Ida start and SU01 Vuelta end
  [
    wireTerminalNodeOnTrace(termHgStopIdx, su01V1Idx, 'start'),
    wireTerminalNodeOnTrace(termHgStopIdx, su01V2Idx, 'end'),
  ].forEach((n) => {
    if (n !== null) createdTerminalNodes.push(n);
  });

  // Add TRAN01 (Suburbana: Rotonda de Trancoso <-> Mex-45 <-> 11ª Zona Militar <-> Calle Telégrafos, Guadalupe)
  const su02V1Idx = traces.length;
  traces.push({
    code: 'TRAN01',
    name: 'TRAN01 · Trancoso – 11ª Zona Militar – Telégrafos',
    variant: 1,
    line: SU02_IDA_LINE.map((p) => [p[0], p[1]] as [number, number]),
    group: 'Suburbana',
    category: 'suburbana',
  });

  const su02V2Idx = traces.length;
  traces.push({
    code: 'TRAN01',
    name: 'TRAN01 · Trancoso – 11ª Zona Militar – Telégrafos',
    variant: 2,
    line: SU02_VUELTA_LINE.map((p) => [p[0], p[1]] as [number, number]),
    group: 'Suburbana',
    category: 'suburbana',
  });

  const trIda = SU02_STOPS_CONFIG.idaIndices;
  const trVuelta = SU02_STOPS_CONFIG.vueltaIndices;

  const suTrRotIdx = addSuStop(
    'SU-TR-ROT',
    'Rotonda de Trancoso (Retorno en glorieta)',
    [SU02_IDA_LINE[trIda.rotondaTrancoso][0], SU02_IDA_LINE[trIda.rotondaTrancoso][1]],
    [su02V1Idx, su02V2Idx],
    'Trancoso · Glorieta · 2da. de Insurgentes'
  );
  const suTrAccIdx = addSuStop(
    'SU-TR-ACC',
    'Acceso a Trancoso / 2da. de Insurgentes',
    [SU02_IDA_LINE[trIda.accesoTrancoso][0], SU02_IDA_LINE[trIda.accesoTrancoso][1]],
    [su02V1Idx, su02V2Idx],
    'Trancoso · Acceso Carretera 45'
  );
  const suTrC45Idx = addSuStop(
    'SU-TR-C45',
    'Carretera Federal 45 (Trancoso – Guadalupe)',
    [SU02_IDA_LINE[trIda.carretera45][0], SU02_IDA_LINE[trIda.carretera45][1]],
    [su02V1Idx, su02V2Idx],
    'Carretera Federal 45 · Trancoso – Guadalupe'
  );
  const suTrZ11Idx = addSuStop(
    'SU-TR-Z11',
    'Av. Secretaría de la Defensa Nacional (11ª Zona Militar)',
    [SU02_IDA_LINE[trIda.zonaMilitar][0], SU02_IDA_LINE[trIda.zonaMilitar][1]],
    [su02V1Idx, su02V2Idx],
    '11ª Zona Militar · Av. SDN · Guadalupe'
  );
  const suTrFanIdx = addSuStop(
    'SU-TR-FAN',
    'Calle Felipe Ángeles / Telégrafos (Guadalupe)',
    [SU02_IDA_LINE[trIda.felipeAngeles][0], SU02_IDA_LINE[trIda.felipeAngeles][1]],
    [su02V1Idx, su02V2Idx],
    'Calle Felipe Ángeles · Calle Telégrafos · Guadalupe'
  );
  const suTr5myIdx = addSuStop(
    'SU-TR-5MY',
    'Calle 5 de Mayo esq. del Consuelo (Gorditas Doña Julia)',
    [SU02_IDA_LINE[trIda.cincoMayoConsuelo][0], SU02_IDA_LINE[trIda.cincoMayoConsuelo][1]],
    [su02V1Idx],
    'Gorditas Doña Julia · 5 de Mayo · Calle del Consuelo · Guadalupe'
  );
  const suTrTelIdx = addSuStop(
    'SU-TR-TEL',
    'Calle Telégrafos (Fin de recorrido en Guadalupe)',
    [SU02_IDA_LINE[trIda.telegrafos][0], SU02_IDA_LINE[trIda.telegrafos][1]],
    [su02V1Idx, su02V2Idx],
    'Calle Telégrafos · Calle del Consuelo · Guadalupe'
  );

  // Ida ride nodes & edges: Rotonda de Trancoso -> Acceso -> Mex-45 -> 11ª Zona Militar -> Felipe Ángeles -> 5 de Mayo / Consuelo -> Telégrafos
  const trIdaNodeSeq = [
    addSuNode(suTrRotIdx, su02V1Idx, trIda.rotondaTrancoso, 0),
    addSuNode(suTrAccIdx, su02V1Idx, trIda.accesoTrancoso, 0),
    addSuNode(suTrC45Idx, su02V1Idx, trIda.carretera45, 0),
    addSuNode(suTrZ11Idx, su02V1Idx, trIda.zonaMilitar, 0),
    addSuNode(suTrFanIdx, su02V1Idx, trIda.felipeAngeles, 0),
    addSuNode(suTr5myIdx, su02V1Idx, trIda.cincoMayoConsuelo, 0),
    addSuNode(suTrTelIdx, su02V1Idx, SU02_IDA_LINE.length - 2, 1),
  ];
  for (let i = 0; i < trIdaNodeSeq.length - 1; i++) {
    const a = trIdaNodeSeq[i];
    const b = trIdaNodeSeq[i + 1];
    const endSeg = nodes[b][3] === 1 ? nodes[b][2] + 1 : nodes[b][2];
    const dist = polylineDistMeters(traces[su02V1Idx].line, nodes[a][2], endSeg);
    edges.push([a, b, dist, 0]);
  }

  // Vuelta ride nodes & edges: Telégrafos -> Felipe Ángeles -> 11ª Zona Militar -> Mex-45 -> Acceso -> Rotonda de Trancoso
  const trVueltaNodeSeq = [
    addSuNode(suTrTelIdx, su02V2Idx, trVuelta.telegrafos, 0),
    addSuNode(suTrFanIdx, su02V2Idx, trVuelta.felipeAngeles, 0),
    addSuNode(suTrZ11Idx, su02V2Idx, trVuelta.zonaMilitar, 0),
    addSuNode(suTrC45Idx, su02V2Idx, trVuelta.carretera45, 0),
    addSuNode(suTrAccIdx, su02V2Idx, trVuelta.accesoTrancoso, 0),
    addSuNode(suTrRotIdx, su02V2Idx, SU02_VUELTA_LINE.length - 2, 1),
  ];
  for (let i = 0; i < trVueltaNodeSeq.length - 1; i++) {
    const a = trVueltaNodeSeq[i];
    const b = trVueltaNodeSeq[i + 1];
    const endSeg = nodes[b][3] === 1 ? nodes[b][2] + 1 : nodes[b][2];
    const dist = polylineDistMeters(traces[su02V2Idx].line, nodes[a][2], endSeg);
    edges.push([a, b, dist, 0]);
  }

  // Allow transferring between SU02 Ida and Vuelta at Rotonda de Trancoso, Calle Telégrafos, and 11ª Zona Militar
  const su02TransferPairs: Array<[number, number, number]> = [
    [trIdaNodeSeq[0], trVueltaNodeSeq[5], 10], // Rotonda de Trancoso
    [trIdaNodeSeq[6], trVueltaNodeSeq[0], 10], // Calle Telégrafos
    [trIdaNodeSeq[3], trVueltaNodeSeq[2], 15], // 11ª Zona Militar
    [trIdaNodeSeq[4], trVueltaNodeSeq[1], 15], // Calle Felipe Ángeles
  ];
  for (const [na, nb, d] of su02TransferPairs) {
    edges.push([na, nb, d, 1]);
    edges.push([nb, na, d, 1]);
  }

  // Wire nearby walking transfer connections (<= 300m) from SU02 Guadalupe stops to existing urban stops
  const su02GuadalupeNodes = [
    trIdaNodeSeq[3],
    trIdaNodeSeq[4],
    trIdaNodeSeq[5],
    trIdaNodeSeq[6],
    trVueltaNodeSeq[0],
    trVueltaNodeSeq[1],
    trVueltaNodeSeq[2],
  ];
  for (const gNodeIdx of su02GuadalupeNodes) {
    const sIdx = nodes[gNodeIdx][0];
    const sPos = stops[sIdx].ll;
    stops.forEach((otherStop, otherIdx) => {
      if (otherIdx === sIdx) return;
      const d = haversineMeters(sPos, otherStop.ll);
      if (d <= 300) {
        const otherNodes = nodesByStop.get(otherIdx) ?? [];
        for (const on of otherNodes) {
          const otherTraceCode = traces[nodes[on][1]]?.code;
          if (otherTraceCode !== 'TRAN01') {
            edges.push([gNodeIdx, on, Math.max(15, Math.round(d)), 1]);
            edges.push([on, gNodeIdx, Math.max(15, Math.round(d)), 1]);
          }
        }
      }
    });
  }

  // Add TACO01 (Suburbana: El Bordo / Santa Rita – El Lampotal – San José de la Era – Tacoaleche – Zóquite – Santa Mónica – 11ª Zona Militar – Telégrafos)
  const su03V1Idx = traces.length;
  traces.push({
    code: 'TACO01',
    name: 'TACO01 · Tacoaleche – Zóquite – Santa Mónica – Telégrafos',
    variant: 1,
    line: SU03_IDA_LINE.map((p) => [p[0], p[1]] as [number, number]),
    group: 'Suburbana',
    category: 'suburbana',
  });

  const su03V2Idx = traces.length;
  traces.push({
    code: 'TACO01',
    name: 'TACO01 · Tacoaleche – Zóquite – Santa Mónica – Telégrafos',
    variant: 2,
    line: SU03_VUELTA_LINE.map((p) => [p[0], p[1]] as [number, number]),
    group: 'Suburbana',
    category: 'suburbana',
  });

  const tacIda = SU03_STOPS_CONFIG.idaIndices;
  const tacVuelta = SU03_STOPS_CONFIG.vueltaIndices;

  const suTacBorIdx = addSuStop(
    'SU-TAC-BOR',
    'El Bordo de Buenavista / Santa Rita (Enlace Pozo de Gamboa)',
    [SU03_IDA_LINE[tacIda.elBordo][0], SU03_IDA_LINE[tacIda.elBordo][1]],
    [su03V1Idx, su03V2Idx],
    'El Bordo de Buenavista · Santa Rita · Pozo de Gamboa'
  );
  const suTacLamIdx = addSuStop(
    'SU-TAC-LAM',
    'El Lampotal (Corredor Tacoaleche)',
    [SU03_IDA_LINE[tacIda.elLampotal][0], SU03_IDA_LINE[tacIda.elLampotal][1]],
    [su03V1Idx, su03V2Idx],
    'El Lampotal · Vetagrande · Corredor Estatal 175'
  );
  const suTacSjeIdx = addSuStop(
    'SU-TAC-SJE',
    'San José de la Era (Corredor Tacoaleche)',
    [SU03_IDA_LINE[tacIda.sanJoseEra][0], SU03_IDA_LINE[tacIda.sanJoseEra][1]],
    [su03V1Idx, su03V2Idx],
    'San José de la Era · Vetagrande'
  );
  const suTacTacIdx = addSuStop(
    'SU-TAC-TAC',
    'Tacoaleche (Carretera Estatal 175)',
    [SU03_IDA_LINE[tacIda.tacoaleche][0], SU03_IDA_LINE[tacIda.tacoaleche][1]],
    [su03V1Idx, su03V2Idx],
    'Tacoaleche · Guadalupe · Carretera Estatal 175'
  );
  const suTacZoqIdx = addSuStop(
    'SU-TAC-ZOQ',
    'Zóquite (Carretera Estatal 175)',
    [SU03_IDA_LINE[tacIda.zoquite][0], SU03_IDA_LINE[tacIda.zoquite][1]],
    [su03V1Idx, su03V2Idx],
    'Zóquite · Guadalupe · Carretera Estatal 175'
  );
  const suTacStmIdx = addSuStop(
    'SU-TAC-STM',
    'Santa Mónica (Carretera Estatal 175)',
    [SU03_IDA_LINE[tacIda.santaMonica][0], SU03_IDA_LINE[tacIda.santaMonica][1]],
    [su03V1Idx, su03V2Idx],
    'Santa Mónica · Guadalupe · Carretera Estatal 175'
  );
  const suTacZ11Idx = addSuStop(
    'SU-TAC-Z11',
    'Av. Secretaría de la Defensa Nacional (11ª Zona Militar · Tacoaleche)',
    [SU03_IDA_LINE[tacIda.zonaMilitar][0], SU03_IDA_LINE[tacIda.zonaMilitar][1]],
    [su03V1Idx, su03V2Idx],
    '11ª Zona Militar · Av. SDN · Guadalupe'
  );
  const suTacFanIdx = addSuStop(
    'SU-TAC-FAN',
    'Calle Felipe Ángeles (Guadalupe · Tacoaleche)',
    [SU03_IDA_LINE[tacIda.felipeAngeles][0], SU03_IDA_LINE[tacIda.felipeAngeles][1]],
    [su03V1Idx, su03V2Idx],
    'Calle Felipe Ángeles · Guadalupe'
  );
  const suTac5myIdx = addSuStop(
    'SU-TAC-5MY',
    'Calle 5 de Mayo esq. del Consuelo (Gorditas Doña Julia · Tacoaleche)',
    [SU03_IDA_LINE[tacIda.cincoMayoConsuelo][0], SU03_IDA_LINE[tacIda.cincoMayoConsuelo][1]],
    [su03V1Idx],
    'Gorditas Doña Julia · 5 de Mayo · Calle del Consuelo · Guadalupe'
  );
  const suTacTelIdx = addSuStop(
    'SU-TAC-TEL',
    'Calle Telégrafos (Fin de recorrido · Tacoaleche)',
    [SU03_IDA_LINE[tacIda.telegrafos][0], SU03_IDA_LINE[tacIda.telegrafos][1]],
    [su03V1Idx, su03V2Idx],
    'Calle Telégrafos · Guadalupe'
  );

  const tacIdaNodeSeq = [
    addSuNode(suTacBorIdx, su03V1Idx, tacIda.elBordo, 0),
    addSuNode(suTacLamIdx, su03V1Idx, tacIda.elLampotal, 0),
    addSuNode(suTacSjeIdx, su03V1Idx, tacIda.sanJoseEra, 0),
    addSuNode(suTacTacIdx, su03V1Idx, tacIda.tacoaleche, 0),
    addSuNode(suTacZoqIdx, su03V1Idx, tacIda.zoquite, 0),
    addSuNode(suTacStmIdx, su03V1Idx, tacIda.santaMonica, 0),
    addSuNode(suTacZ11Idx, su03V1Idx, tacIda.zonaMilitar, 0),
    addSuNode(suTacFanIdx, su03V1Idx, tacIda.felipeAngeles, 0),
    addSuNode(suTac5myIdx, su03V1Idx, tacIda.cincoMayoConsuelo, 0),
    addSuNode(suTacTelIdx, su03V1Idx, SU03_IDA_LINE.length - 2, 1),
  ];
  for (let i = 0; i < tacIdaNodeSeq.length - 1; i++) {
    const a = tacIdaNodeSeq[i];
    const b = tacIdaNodeSeq[i + 1];
    const endSeg = nodes[b][3] === 1 ? nodes[b][2] + 1 : nodes[b][2];
    const dist = polylineDistMeters(traces[su03V1Idx].line, nodes[a][2], endSeg);
    edges.push([a, b, dist, 0]);
  }

  const tacVueltaNodeSeq = [
    addSuNode(suTacTelIdx, su03V2Idx, tacVuelta.telegrafos, 0),
    addSuNode(suTacFanIdx, su03V2Idx, tacVuelta.felipeAngeles, 0),
    addSuNode(suTacZ11Idx, su03V2Idx, tacVuelta.zonaMilitar, 0),
    addSuNode(suTacStmIdx, su03V2Idx, tacVuelta.santaMonica, 0),
    addSuNode(suTacZoqIdx, su03V2Idx, tacVuelta.zoquite, 0),
    addSuNode(suTacTacIdx, su03V2Idx, tacVuelta.tacoaleche, 0),
    addSuNode(suTacSjeIdx, su03V2Idx, tacVuelta.sanJoseEra, 0),
    addSuNode(suTacLamIdx, su03V2Idx, tacVuelta.elLampotal, 0),
    addSuNode(suTacBorIdx, su03V2Idx, SU03_VUELTA_LINE.length - 2, 1),
  ];
  for (let i = 0; i < tacVueltaNodeSeq.length - 1; i++) {
    const a = tacVueltaNodeSeq[i];
    const b = tacVueltaNodeSeq[i + 1];
    const endSeg = nodes[b][3] === 1 ? nodes[b][2] + 1 : nodes[b][2];
    const dist = polylineDistMeters(traces[su03V2Idx].line, nodes[a][2], endSeg);
    edges.push([a, b, dist, 0]);
  }

  const su03TransferPairs: Array<[number, number, number]> = [
    [tacIdaNodeSeq[0], tacVueltaNodeSeq[8], 10], // El Bordo
    [tacIdaNodeSeq[3], tacVueltaNodeSeq[5], 15], // Tacoaleche
    [tacIdaNodeSeq[4], tacVueltaNodeSeq[4], 15], // Zóquite
    [tacIdaNodeSeq[5], tacVueltaNodeSeq[3], 15], // Santa Mónica
    [tacIdaNodeSeq[6], tacVueltaNodeSeq[2], 15], // 11ª Zona Militar
    [tacIdaNodeSeq[7], tacVueltaNodeSeq[1], 15], // Felipe Ángeles
    [tacIdaNodeSeq[9], tacVueltaNodeSeq[0], 10], // Telégrafos
  ];
  for (const [na, nb, d] of su03TransferPairs) {
    edges.push([na, nb, d, 1]);
    edges.push([nb, na, d, 1]);
  }

  const su03GuadalupeNodes = [
    tacIdaNodeSeq[6],
    tacIdaNodeSeq[7],
    tacIdaNodeSeq[8],
    tacIdaNodeSeq[9],
    tacVueltaNodeSeq[0],
    tacVueltaNodeSeq[1],
    tacVueltaNodeSeq[2],
  ];
  for (const gNodeIdx of su03GuadalupeNodes) {
    const sIdx = nodes[gNodeIdx][0];
    const sPos = stops[sIdx].ll;
    stops.forEach((otherStop, otherIdx) => {
      if (otherIdx === sIdx) return;
      const d = haversineMeters(sPos, otherStop.ll);
      if (d <= 300) {
        const otherNodes = nodesByStop.get(otherIdx) ?? [];
        for (const on of otherNodes) {
          const otherTraceCode = traces[nodes[on][1]]?.code;
          if (otherTraceCode !== 'TACO01') {
            edges.push([gNodeIdx, on, Math.max(15, Math.round(d)), 1]);
            edges.push([on, gNodeIdx, Math.max(15, Math.round(d)), 1]);
          }
        }
      }
    });
  }

  // Wire nearby walking transfer connections (<= 260m) between terminal nodes and adjacent route stops
  for (const tNodeIdx of createdTerminalNodes) {
    const sIdx = nodes[tNodeIdx][0];
    const sPos = stops[sIdx].ll;
    stops.forEach((otherStop, otherIdx) => {
      if (otherIdx === sIdx) return;
      const d = haversineMeters(sPos, otherStop.ll);
      if (d <= 260) {
        const otherNodes = nodesByStop.get(otherIdx) ?? [];
        for (const on of otherNodes) {
          if (nodes[on][1] !== nodes[tNodeIdx][1]) {
            edges.push([tNodeIdx, on, Math.max(15, Math.round(d)), 1]);
            edges.push([on, tNodeIdx, Math.max(15, Math.round(d)), 1]);
          }
        }
      }
    });
  }

  // Enrich every stop with nearby colonia names so stop search also resolves colonias
  for (const stop of stops) {
    const matchingColonias: string[] = [];
    for (const col of COLONIAS_DIRECTORY) {
      if (haversineMeters(stop.ll, col.center) <= 750) {
        matchingColonias.push(col.name);
        if (col.aliases) matchingColonias.push(...col.aliases);
      }
    }
    if (matchingColonias.length > 0) {
      stop.coloniaHint = Array.from(new Set(matchingColonias)).join(' · ');
    }
  }

  return { stops, traces, nodes, edges };
}

export const PLATABUS_NETWORK: NetworkData = buildNetwork();

const ROUTE_DETAILS: Record<
  string,
  {
    defaultFrequencyMin: number;
    firstRun: string;
    lastRun: string;
    corridorSummary: string;
    colonias: string[];
  }
> = {
  TR1: {
    defaultFrequencyMin: 8,
    firstRun: '05:30',
    lastRun: '22:45',
    corridorSummary:
      'Eje principal sobre Boulevard Adolfo López Mateos, Héroes de Chapultepec y Martínez Domínguez. De ida desde Terminal Guadalupe hacia Zacatecas baja por Avenida Villa de Guadalupe; de regreso hacia Terminal Guadalupe sube por Calzada Siglo XXI (paradas Siglo XXI y Américas / Preparatoria CM).',
    colonias: [
      'Terminal Zacatecas',
      'Hospital General "Luz González Cosío"',
      'Paseos del Valle',
      'Palacio de Justicia',
      'San Marcos / La Minera',
      'Centro Histórico',
      'Tres Cruces',
      'Gavilanes',
      'Bernárdez',
      'Rincón Colonial',
      'Sauceda de la Borda',
      'Bonito Pueblo',
      'Martínez Domínguez',
      'Calzada Siglo XXI / Américas',
      'Terminal Guadalupe · Vialidad Siglo XXI',
    ],
  },
  TR2: {
    defaultFrequencyMin: 12,
    firstRun: '05:45',
    lastRun: '22:15',
    corridorSummary:
      'Corredor troncal desde Martínez Domínguez y Boulevard hasta el poniente en Cieneguillas, con regreso hacia Terminal Guadalupe únicamente en sentido hacia la terminal sobre Calzada Siglo XXI (paradas Siglo XXI y Américas / Preparatoria CM).',
    colonias: [
      'Terminal Guadalupe · Vialidad Siglo XXI',
      'Calzada Siglo XXI / Américas',
      'Martínez Domínguez',
      'Bonito Pueblo',
      'Sauceda de la Borda',
      'Rincón Colonial',
      'Tres Cruces',
      'Buenos Aires',
      'Palacio de Justicia',
      'Cieneguillas',
    ],
  },
  AL01: {
    defaultFrequencyMin: 15,
    firstRun: '06:00',
    lastRun: '21:30',
    corridorSummary:
      'Ruta Auxiliar en plano oficial: conecta Cieneguillas / Campus UAZ Siglo XXI y zona Picones con Colinas del Padre, González Ortega y el centro de Zacatecas.',
    colonias: ['Picones', 'UAZ Siglo XXI', 'Colinas del Padre', 'González Ortega', 'Centro Histórico'],
  },
  AL02: {
    defaultFrequencyMin: 14,
    firstRun: '06:00',
    lastRun: '21:30',
    corridorSummary:
      'Ruta Auxiliar en plano oficial: une La Comarca y Las Huertas con Tres Cruces, Centro Histórico (Bufa / González Ortega) y El Orito.',
    colonias: ['La Comarca', 'Las Huertas', 'Tres Cruces', 'Centro Histórico', 'El Orito'],
  },
  AL03: {
    defaultFrequencyMin: 18,
    firstRun: '06:00',
    lastRun: '21:00',
    corridorSummary:
      'Circuito de enlace entre Terminal Zacatecas (Hospital General), Paseos del Valle y Palacio de Justicia hacia Ciudad Administrativa.',
    colonias: ['Terminal Zacatecas', 'Hospital General "Luz González Cosío"', 'Paseos del Valle', 'Palacio de Justicia'],
  },
  AL04: {
    defaultFrequencyMin: 12,
    firstRun: '06:00',
    lastRun: '21:45',
    corridorSummary:
      'Recorrido estudiantil y urbano entre Campus II / La Feria, Lomas de Bracho y Centro Histórico.',
    colonias: ['Campus II UAZ', 'La Feria / Fenaza', 'Lomas de Bracho', 'Centro Histórico'],
  },
  AL05: {
    defaultFrequencyMin: 14,
    firstRun: '06:00',
    lastRun: '21:30',
    corridorSummary:
      'Conecta Villas del Padre y Colinas del Padre con Av. González Ortega y Centro Histórico.',
    colonias: ['Villas del Padre', 'Colinas del Padre', 'González Ortega', 'Centro Histórico'],
  },
  AL06: {
    defaultFrequencyMin: 15,
    firstRun: '06:00',
    lastRun: '21:15',
    corridorSummary:
      'Atiende Lomas de Bracho y zona norte hacia González Ortega, Colinas del Padre y Centro Histórico.',
    colonias: ['Lomas de Bracho', 'Centro Histórico', 'Colinas del Padre'],
  },
  AL07: {
    defaultFrequencyMin: 12,
    firstRun: '05:50',
    lastRun: '21:45',
    corridorSummary:
      'Ruta de alta demanda por Colinas del Padre y Arroyo de las Sirenas hacia González Ortega, Centro y zona Depósito.',
    colonias: ['Colinas del Padre', 'Arroyo de las Sirenas', 'Centro Histórico'],
  },
  AL08: {
    defaultFrequencyMin: 15,
    firstRun: '06:00',
    lastRun: '21:30',
    corridorSummary:
      'Conecta Av. Pedro Coronel y Gavilanes en Guadalupe con San Francisco de Herrera, Tres Cruces y Campus II UAZ.',
    colonias: ['Gavilanes / Pedro Coronel', 'San Francisco de Herrera', 'Tres Cruces', 'Campus II UAZ'],
  },
  AL09: {
    defaultFrequencyMin: 15,
    firstRun: '06:00',
    lastRun: '21:30',
    corridorSummary:
      'Cobertura entre Tierra y Libertad, Jardines de Sauceda, El Mezquital y Conventos hacia el Centro de Guadalupe.',
    colonias: ['Tierra y Libertad', 'Jardines de Sauceda', 'El Mezquital', 'Centro de Guadalupe'],
  },
  AL10: {
    defaultFrequencyMin: 16,
    firstRun: '06:00',
    lastRun: '21:15',
    corridorSummary:
      'Enlace directo entre Tierra y Libertad, Jardines de Sauceda, El Mezquital y el Centro de Guadalupe.',
    colonias: ['Tierra y Libertad', 'Jardines de Sauceda', 'El Mezquital', 'Centro de Guadalupe'],
  },
  AL11: {
    defaultFrequencyMin: 15,
    firstRun: '05:50',
    lastRun: '21:30',
    corridorSummary:
      'Recorre Martínez Domínguez, Bonito Pueblo, El Mezquital, Centro de Guadalupe, San Gabriel y Villas de Guadalupe / San Ramón.',
    colonias: ['Villas de Guadalupe / San Ramón', 'Centro de Guadalupe', 'Bonito Pueblo', 'El Mezquital', 'Martínez Domínguez'],
  },
  AL12: {
    defaultFrequencyMin: 16,
    firstRun: '06:00',
    lastRun: '21:15',
    corridorSummary:
      'Conecta San Agustín, Tierra y Libertad y Jardines de Sauceda con Sauceda de la Borda y Rincón Colonial.',
    colonias: ['San Agustín', 'Tierra y Libertad', 'Jardines de Sauceda', 'Sauceda de la Borda', 'Rincón Colonial'],
  },
  AL13: {
    defaultFrequencyMin: 18,
    firstRun: '06:00',
    lastRun: '21:00',
    corridorSummary:
      'Enlace directo en el sector nororiente entre San Agustín y la Terminal Guadalupe · Vialidad Siglo XXI (C.P. 98615).',
    colonias: ['San Agustín', 'Terminal Guadalupe · Vialidad Siglo XXI'],
  },
  AL14: {
    defaultFrequencyMin: 14,
    firstRun: '05:50',
    lastRun: '21:40',
    corridorSummary:
      'Ruta extensa que une La Zacatecana, Las Colinas, Lázaro Cárdenas, Centro de Guadalupe, Gavilanes, Tres Cruces y Centro Histórico.',
    colonias: ['La Zacatecana', 'Centro de Guadalupe', 'Bonito Pueblo', 'Bernárdez', 'Gavilanes', 'Tres Cruces', 'Centro Histórico'],
  },
  AL15: {
    defaultFrequencyMin: 16,
    firstRun: '06:00',
    lastRun: '21:15',
    corridorSummary:
      'Cobertura en San Gabriel, Las Quintas, Villas de Guadalupe, Centro de Guadalupe y Bonito Pueblo hacia Villas de Bugambilias.',
    colonias: ['San Gabriel y Las Quintas', 'Villas de Guadalupe', 'Centro de Guadalupe', 'El Mezquital', 'Villas de Bugambilias'],
  },
  AL16: {
    defaultFrequencyMin: 15,
    firstRun: '06:00',
    lastRun: '21:15',
    corridorSummary:
      'Conecta Villas de Bugambilias, Bonito Pueblo y El Mezquital con el Centro de Guadalupe.',
    colonias: ['Villas de Bugambilias', 'Bonito Pueblo', 'El Mezquital', 'Centro de Guadalupe'],
  },
  AL17: {
    defaultFrequencyMin: 16,
    firstRun: '06:00',
    lastRun: '21:00',
    corridorSummary:
      'Servicio entre San Francisco de Herrera, Tres Cruces y zona La Feria / Campus II.',
    colonias: ['San Francisco de Herrera', 'Tres Cruces', 'Campus II UAZ'],
  },
  AL18: {
    defaultFrequencyMin: 14,
    firstRun: '06:00',
    lastRun: '21:30',
    corridorSummary:
      'Enlaza Colinas del Padre y Arroyo de las Sirenas con San Marcos y zona Depósito.',
    colonias: ['Colinas del Padre', 'Arroyo de las Sirenas', 'San Marcos / La Minera'],
  },
  AL19: {
    defaultFrequencyMin: 16,
    firstRun: '06:00',
    lastRun: '21:00',
    corridorSummary:
      'Atiende colonia San Fernando hacia Centro de Salud, Buenos Aires y Boulevard.',
    colonias: ['San Fernando', 'Buenos Aires / Centro de Salud', 'Arroyo de las Sirenas'],
  },
  AL20: {
    defaultFrequencyMin: 15,
    firstRun: '06:00',
    lastRun: '21:00',
    corridorSummary:
      'Conexión laboral directa al interior de Ciudad Administrativa desde Terminal Hospital General, Paseos del Valle y Palacio de Justicia.',
    colonias: ['Hospital General "Luz González Cosío"', 'Ciudad Administrativa', 'Paseos del Valle', 'Palacio de Justicia'],
  },
  AL21: {
    defaultFrequencyMin: 15,
    firstRun: '06:00',
    lastRun: '21:15',
    corridorSummary:
      'Enlace urbano en Guadalupe entre Alberca Olímpica, zona Nissan, Tierra y Libertad y el Boulevard Troncal.',
    colonias: ['Alberca Olímpica', 'Tierra y Libertad', 'Jardines de Sauceda', 'Sauceda de la Borda'],
  },
  AL22: {
    defaultFrequencyMin: 16,
    firstRun: '06:00',
    lastRun: '21:15',
    corridorSummary:
      'Recorrido suroriente en Guadalupe por El Volantín, Villas de Guadalupe, San Gabriel y el Centro de Guadalupe.',
    colonias: ['El Volantín', 'Villas de Guadalupe / San Ramón', 'San Gabriel y Las Quintas', 'Centro de Guadalupe'],
  },
  AL23: {
    defaultFrequencyMin: 15,
    firstRun: '06:00',
    lastRun: '21:15',
    corridorSummary:
      'Conexión entre colonias CTM, Nueva Celaya, Las Mercedes y Villas del Padre hacia el corredor central de Zacatecas.',
    colonias: ['CTM / Nueva Celaya', 'Las Mercedes', 'Villas del Padre', 'Las Huertas'],
  },
  AL24: {
    defaultFrequencyMin: 18,
    firstRun: '06:00',
    lastRun: '21:00',
    corridorSummary:
      'Circuito local Huerta Vieja con conexión hacia Las Huertas y el sector poniente de Zacatecas.',
    colonias: ['Huerta Vieja', 'Las Huertas', 'Colonia Ejidal'],
  },
  AL25: {
    defaultFrequencyMin: 16,
    firstRun: '06:00',
    lastRun: '21:30',
    corridorSummary:
      'Conecta Osiris, Martínez Domínguez, Bonito Pueblo y Villas de Guadalupe con el Centro de Guadalupe.',
    colonias: ['Osiris', 'Martínez Domínguez', 'Bonito Pueblo', 'Centro de Guadalupe', 'Villas de Guadalupe'],
  },
  SU01: {
    defaultFrequencyMin: 40,
    firstRun: '05:30',
    lastRun: '22:00',
    corridorSummary:
      'Trayecto carretero por Carretera Federal 45 (Zacatecas–Fresnillo) desde Terminal Zacatecas con parada oficial en Parque Industrial de Calera / Sumar I (Av. Producción) y llegada al Aeropuerto Internacional General Leobardo C. Ruiz.',
    colonias: [
      'Terminal Zacatecas',
      'La Pimienta (Mex-45)',
      'Morelos (Mex-45)',
      'Parque Industrial de Calera / Sumar I',
      'Aeropuerto Internacional de Zacatecas (ZCL)',
    ],
  },
  TRAN01: {
    defaultFrequencyMin: 30,
    firstRun: '05:30',
    lastRun: '21:30',
    corridorSummary:
      'Camión suburbano de ida y vuelta desde Trancoso (con retorno en rotonda). Trayecto de ida (ingreso a Guadalupe): entrando por la Av. Secretaría de la Defensa Nacional (11ª Zona Militar), continuando calle Felipe Ángeles, calle 5 de Mayo intersección con calle del Consuelo (Gorditas Doña Julia), continuando hasta llegar a la calle Telégrafos, punto donde concluye el recorrido. Trayecto de regreso: retornando directamente por calle Telégrafos, calle Felipe Ángeles, Av. Secretaría de la Defensa Nacional (11ª Zona Militar), retomando ruta habitual por Carretera 45 hasta el municipio de Trancoso.',
    colonias: [
      'Trancoso (Rotonda / Acceso)',
      'Carretera Federal 45 (Trancoso – Guadalupe)',
      'Av. Secretaría de la Defensa Nacional (11ª Zona Militar)',
      'Calle Felipe Ángeles',
      'Calle 5 de Mayo / Calle del Consuelo (Gorditas Doña Julia)',
      'Calle Telégrafos (Guadalupe)',
    ],
  },
  TACO01: {
    defaultFrequencyMin: 35,
    firstRun: '05:30',
    lastRun: '21:15',
    corridorSummary:
      'Camión suburbano de ida y vuelta por la Carretera Estatal 175. Trayecto de ida: enlaza con el corredor de Pozo de Gamboa, Santa Rita, El Bordo de Buenavista, El Lampotal y San José de la Era; sale de Tacoaleche, pasa por Zóquite y Santa Mónica, ingresa a Guadalupe por av. Secretaría de la Defensa Nacional (11.ª Zona Militar), calle Felipe Ángeles, calle 5 de Mayo intersección con calle Del Consuelo (Gorditas Doña Julia) y finaliza en calle Telégrafos. Trayecto de regreso: sale de calle Telégrafos, sigue por calle Felipe Ángeles y la 11.ª Zona Militar (av. Secretaría de la Defensa Nacional), retoma salida hacia Santa Mónica, Zóquite y Tacoaleche hasta las comunidades del mismo corredor.',
    colonias: [
      'El Bordo de Buenavista / Santa Rita (enlace Pozo de Gamboa)',
      'El Lampotal',
      'San José de la Era',
      'Tacoaleche',
      'Zóquite',
      'Santa Mónica',
      'Av. Secretaría de la Defensa Nacional (11ª Zona Militar)',
      'Calle Felipe Ángeles',
      'Calle 5 de Mayo / Calle del Consuelo (Gorditas Doña Julia)',
      'Calle Telégrafos (Guadalupe)',
    ],
  },
};

export const ROUTE_CATALOG: RouteMeta[] = (() => {
  const map = new Map<string, RouteMeta>();
  PLATABUS_NETWORK.traces.forEach((t, idx) => {
    const existing = map.get(t.code);
    if (existing) {
      existing.traceIndices.push(idx);
      return;
    }
    const detail = ROUTE_DETAILS[t.code] ?? {
      defaultFrequencyMin: 15,
      firstRun: '06:00',
      lastRun: '21:30',
      corridorSummary: t.name,
      colonias: [],
    };
    map.set(t.code, {
      code: t.code,
      name: t.name,
      category: t.category,
      htmlGroup: t.group,
      color: getRouteColor(t.code, t.category),
      traceIndices: [idx],
      defaultFrequencyMin: detail.defaultFrequencyMin,
      firstRun: detail.firstRun,
      lastRun: detail.lastRun,
      corridorSummary: detail.corridorSummary,
      colonias: detail.colonias,
      avgSpeedKmh:
        t.category === 'aeropuerto'
          ? 48
          : t.category === 'suburbana'
            ? 44
            : t.category === 'troncal'
              ? 28
              : 21,
    });
  });

  const order: Record<RouteCategory, number> = {
    troncal: 0,
    alimentadora: 1,
    aeropuerto: 2,
    suburbana: 3,
  };
  return Array.from(map.values()).sort((a, b) => {
    const diff = order[a.category] - order[b.category];
    if (diff !== 0) return diff;
    return a.code.localeCompare(b.code, 'es');
  });
})();

export const ROUTE_BY_CODE: Record<string, RouteMeta> = Object.fromEntries(
  ROUTE_CATALOG.map((r) => [r.code, r])
);
