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
  alimentadora: '#DB2777', // Rosa
  troncal: '#16A34A', // Verde
};

export const CATEGORY_LABELS: Record<
  RouteCategory,
  { title: string; subtitle: string; badgeText: string }
> = {
  alimentadora: {
    title: 'Alimentadoras y Auxiliares',
    subtitle: 'Recorren colonias y fraccionamientos hacia el boulevard o el centro.',
    badgeText: 'Rosa · Colonias',
  },
  troncal: {
    title: 'Troncales',
    subtitle: 'Circulan por el corredor principal del Boulevard Zacatecas–Guadalupe.',
    badgeText: 'Verde · Boulevard',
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
      'Terminal Poniente de Zacatecas (junto al Hospital General "Luz González Cosío"), enlace de Troncal TR1 y alimentadoras AL03 y AL20 hacia Ciudad Administrativa.',
    routes: ['TR1', 'AL03', 'AL20'],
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
    wireTerminalNodeOnTrace(termGpeStopIdx, tr2V1Idx, 'start'),
    wireTerminalNodeOnTrace(termGpeStopIdx, tr2V1Idx, 'end'),
    wireTerminalNodeOnTrace(termGpeStopIdx, al13V1Idx, 'end'),
    wireTerminalNodeOnTrace(termGpeStopIdx, al13V2Idx, 'start'),
  ].forEach((n) => {
    if (n !== null) createdTerminalNodes.push(n);
  });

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
      'Eje principal sobre Boulevard Adolfo López Mateos y Héroes de Chapultepec conectando Terminal Zacatecas (Hospital General), Zacatecas Centro y Terminal Guadalupe (Vialidad Siglo XXI).',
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
      'Terminal Guadalupe · Vialidad Siglo XXI',
    ],
  },
  TR2: {
    defaultFrequencyMin: 12,
    firstRun: '05:45',
    lastRun: '22:15',
    corridorSummary:
      'Corredor troncal extendido desde Terminal Guadalupe (Vialidad Siglo XXI) y Boulevard hasta el poniente en Cieneguillas.',
    colonias: [
      'Terminal Guadalupe · Vialidad Siglo XXI',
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
      color: CATEGORY_COLORS[t.category],
      traceIndices: [idx],
      defaultFrequencyMin: detail.defaultFrequencyMin,
      firstRun: detail.firstRun,
      lastRun: detail.lastRun,
      corridorSummary: detail.corridorSummary,
      colonias: detail.colonias,
      avgSpeedKmh: t.category === 'troncal' ? 28 : 21,
    });
  });

  const order: Record<RouteCategory, number> = {
    troncal: 0,
    alimentadora: 1,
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
