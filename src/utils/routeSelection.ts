import { RouteMeta } from '../types/transit';

export const MAX_AFFECTED_ROUTES = 30;

export type RouteFilterGroup = 'all' | 'troncal' | 'alimentadora' | 'auxiliares' | 'aeropuerto' | 'suburbana';
export type RouteBatchPreset = 'all' | 'troncal' | 'alimentadora' | 'auxiliares' | 'aeropuerto' | 'suburbana' | 'clear';

export interface FleetUnitGuide {
  id: 'troncal' | 'alimentadora' | 'centro' | 'aeropuerto' | 'trancoso' | 'tacoaleche';
  title: string;
  badge: string;
  colorHex: string;
  imageUrl: string;
  imageAlt: string;
  visualCues: string[];
  serviceScope: string;
  routeCodesHint: string;
}

export const FLEET_UNIT_GUIDE: FleetUnitGuide[] = [
  {
    id: 'troncal',
    title: 'Camión Verde · Troncales',
    badge: 'TR1 · TR2',
    colorHex: '#16A34A',
    imageUrl: '/assets/aistudio/image_00cd6f95.png',
    imageAlt: 'Autobús PlataBús negro con franja inferior verde turquesa y portabicicletas delantero',
    visualCues: [
      'Carrocería negra con franja inferior verde turquesa y logotipo PlataBús.',
      'Tiene portabicicletas metálico visible en la parte frontal.',
      'Letrero luminoso superior y mayor frecuencia de paso (cada 8–12 min).',
    ],
    serviceScope:
      'Circulan sobre el eje principal del Boulevard, Calzada Siglo XXI y conectan las 2 Terminales Oficiales (Hospital General y Guadalupe).',
    routeCodesHint: 'Rutas verdes en el mapa: TR1 y TR2.',
  },
  {
    id: 'alimentadora',
    title: 'Camión Rosa · Alimentadoras',
    badge: 'AL01 – AL25',
    colorHex: '#DB2777',
    imageUrl: '/assets/aistudio/image__1__851021c0.png',
    imageAlt: 'Camión PlataBús 100% eléctrico negro con parte inferior color rosa y código AL28',
    visualCues: [
      'Se distingue rápido por su carrocería inferior y defensas color rosa.',
      'Lleva rótulo "100% Eléctrico" y clave AL al costado.',
      'En el mapa cada ruta AL tiene un color propio (distinto a las suburbanas azul y naranja) para ubicarlas fácil.',
    ],
    serviceScope:
      'Entran a colonias, barrios y fraccionamientos de Zacatecas y Guadalupe para acercarte al Boulevard, el Centro o las Terminales.',
    routeCodesHint: 'Rutas multicolores en el mapa: AL01 a AL25 (incluye Auxiliares AL01–AL02).',
  },
  {
    id: 'centro',
    title: 'Camión Negro Chiquito · Puro Centro',
    badge: 'Centro (CH)',
    colorHex: '#1E293B',
    imageUrl: '/assets/aistudio/image__2__c9342bd5.png',
    imageAlt: 'Minibús compacto PlataBús totalmente negro con franja blanca y código CH09',
    visualCues: [
      'Unidad más corta y angosta, totalmente negra con línea blanca delgada.',
      'Lleva clave CH (ej. CH09) en un costado y asientos verdes visibles.',
      'Diseñada para maniobrar en calles estrechas y pendientes.',
    ],
    serviceScope:
      'Presta servicio urbano local exclusivo dentro del primer cuadro y calles del Centro Histórico.',
    routeCodesHint: 'Reconócelo en paradas céntricas si solo te mueves dentro del Centro.',
  },
  {
    id: 'aeropuerto',
    title: 'Camión Negro Grande · Aeropuerto',
    badge: 'SU01 · Trazado Negro',
    colorHex: '#111827',
    imageUrl: '/assets/aistudio/image__3__71bb6646.png',
    imageAlt: 'Autobús largo PlataBús negro con franja dorada e ícono de avión y código SU01',
    visualCues: [
      'Autobús largo tipo ejecutivo, completamente negro con franja dorada.',
      'Lleva un ícono blanco de avión y la clave SU01 atrás.',
      'Compartimentos inferiores para maletas y equipaje de viaje.',
    ],
    serviceScope:
      'Sale de Terminal Zacatecas por Carretera Federal 45, realiza parada oficial en Parque Industrial de Calera (Sumar I) y continúa al Aeropuerto Internacional (ZCL). Trazado color negro en el mapa.',
    routeCodesHint: 'Ruta negra en el mapa: SU01 (Terminal Zacatecas ↔ Parque Industrial ↔ Aeropuerto).',
  },
  {
    id: 'trancoso',
    title: 'Camión Suburbano · Trancoso',
    badge: 'TRAN01 · Línea Azul',
    colorHex: '#2563EB',
    imageUrl: '/assets/aistudio/image_a9e64dba.png',
    imageAlt: 'Autobús suburbano blanco con franjas azul marino y rótulo 01 Zacatecas Guadalupe Trancoso',
    visualCues: [
      'Carrocería blanca con dos franjas azul marino al frente y emblema Mercedes.',
      'En el parabrisas lleva el número 01 y el rótulo "ZACATECAS · GUADALUPE · TRANCOSO".',
      'En el mapa aparece como línea azul separada de las rutas urbanas.',
    ],
    serviceScope:
      'Servicio intermunicipal independiente (no incluido en el planificador urbano). Recorre Trancoso ↔ 11ª Zona Militar ↔ 5 de Mayo (Gorditas Doña Julia) ↔ Calle Telégrafos.',
    routeCodesHint: 'Ruta azul en el mapa: TRAN01 (Trancoso).',
  },
  {
    id: 'tacoaleche',
    title: 'Camión Suburbano · Tacoaleche',
    badge: 'TACO01 · Línea Naranja',
    colorHex: '#EA580C',
    imageUrl: '/assets/aistudio/image_9431ae4e.png',
    imageAlt: 'Autobús suburbano azul Volvo con letrero Tacoaleche 03 en el parabrisas',
    visualCues: [
      'Unidad color azul metálico con parrilla frontal Volvo y letrero "Tacoaleche".',
      'Lleva número económico visible en la parte superior del parabrisas (ej. 03).',
      'En el mapa aparece como línea naranja separada de Trancoso y las rutas urbanas.',
    ],
    serviceScope:
      'Servicio intermunicipal independiente (no incluido en el planificador urbano). Conecta El Bordo de Buenavista, El Lampotal, San José de la Era, Tacoaleche, Zóquite y Santa Mónica con Guadalupe y Calle Telégrafos.',
    routeCodesHint: 'Ruta naranja en el mapa: TACO01 (Tacoaleche).',
  },
];

export function normalizeRouteFilterText(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

export function filterCatalogRoutes(
  routes: RouteMeta[],
  query = '',
  group: RouteFilterGroup = 'all'
): RouteMeta[] {
  const q = normalizeRouteFilterText(query);
  return routes.filter((r) => {
    if (group === 'troncal' && r.category !== 'troncal') return false;
    if (group === 'alimentadora' && r.category !== 'alimentadora') return false;
    if (group === 'auxiliares' && r.htmlGroup !== 'Auxiliares') return false;
    if (group === 'aeropuerto' && r.category !== 'aeropuerto') return false;
    if (group === 'suburbana' && r.category !== 'suburbana') return false;
    if (!q) return true;
    return (
      normalizeRouteFilterText(r.code).includes(q) ||
      normalizeRouteFilterText(r.name).includes(q) ||
      normalizeRouteFilterText(r.corridorSummary).includes(q) ||
      r.colonias.some((c) => normalizeRouteFilterText(c).includes(q))
    );
  });
}

export function selectRoutesByPreset(
  preset: RouteBatchPreset,
  routes: RouteMeta[],
  maxRoutes = MAX_AFFECTED_ROUTES
): string[] {
  if (preset === 'clear') return [];
  const filtered = filterCatalogRoutes(routes, '', preset);
  return filtered.map((r) => r.code).slice(0, maxRoutes);
}

export function toggleRouteSelection(
  current: string[],
  code: string,
  maxRoutes = MAX_AFFECTED_ROUTES
): string[] {
  if (current.includes(code)) {
    return current.filter((c) => c !== code);
  }
  if (current.length >= maxRoutes) {
    return current;
  }
  return [...current, code];
}

export function getShortRouteLabel(route: RouteMeta): string {
  return route.name
    .replace(/^AL\d+\s*[-·]\s*/i, '')
    .replace(/^TR\d+\s*[-·]\s*/i, '')
    .replace(/^SU\d+\s*[-·]\s*/i, '')
    .replace(/^TRAN\d+\s*[-·]\s*/i, '')
    .replace(/^TACO\d+\s*[-·]\s*/i, '')
    .trim();
}
