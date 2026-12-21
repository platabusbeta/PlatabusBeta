export type RouteCategory = 'alimentadora' | 'troncal' | 'aeropuerto' | 'suburbana';

export type CorridaStatus = 'normal' | 'demora' | 'desvio' | 'suspendida';

export type AnnouncementSeverity = 'info' | 'demora' | 'critico';

export type RoutingPreference =
  | 'balanced'
  | 'fewest_transfers'
  | 'fastest'
  | 'least_walking';

export type ScheduleMode = 'now' | 'depart_at' | 'arrive_by';

export type CitizenReportCategory =
  | 'desvio'
  | 'parada_llena'
  | 'retraso'
  | 'accidente'
  | 'obra';

export interface CitizenReportRecord {
  id: string;
  category: CitizenReportCategory;
  routeCode: string | null;
  note: string;
  lat: number;
  lng: number;
  createdAt: string;
  activeVotes: number;
  resolvedVotes: number;
  userVote?: 'active' | 'resolved';
}

export interface MapBusinessPoi {
  id: string;
  name: string;
  category: string;
  label: string;
  lat: number;
  lng: number;
}

export type TextScaleMode = 'normal' | 'grande' | 'extra';

export type SpeechRateOption = 0.75 | 0.95 | 1.15;

export interface AccessibilitySettings {
  textScale: TextScaleMode;
  simpleMode: boolean;
  speechRate: SpeechRateOption;
  autoRead: boolean;
}

export type SuggestionCategory = 'rutas' | 'mapa' | 'datos' | 'funcion' | 'otro';

export type SuggestionStatus =
  | 'pendiente'
  | 'en_revision'
  | 'implementada'
  | 'descartada';

export interface Stop {
  code: string;
  name: string;
  ll: [number, number];
  official: boolean;
  route?: number;
  traces: number[];
  accessible?: boolean;
  coloniaHint?: string;
  isTerminal?: boolean;
  terminalShortName?: string;
  terminalAddress?: string;
}

export interface TerminalMeta {
  code: string;
  name: string;
  shortName: string;
  address: string;
  ll: [number, number];
  description: string;
  routes: string[];
}

export interface Trace {
  code: string;
  name: string;
  variant: number;
  line: [number, number][];
  group: string;
  category: RouteCategory;
}

export interface NetworkData {
  stops: Stop[];
  traces: Trace[];
  nodes: [number, number, number, number][];
  edges: [number, number, number, number][];
}

export interface RouteMeta {
  code: string;
  name: string;
  category: RouteCategory;
  htmlGroup: string;
  color: string;
  traceIndices: number[];
  defaultFrequencyMin: number;
  firstRun: string;
  lastRun: string;
  corridorSummary: string;
  colonias: string[];
  avgSpeedKmh: number;
}

export interface CorridaRecord {
  routeCode: string;
  routeName: string;
  category: RouteCategory;
  frequencyMinutes: number;
  firstRun: string;
  lastRun: string;
  status: CorridaStatus;
  note: string;
  updatedByUid: string;
  updatedAt: string;
}

export interface AnnouncementRecord {
  id: string;
  title: string;
  message: string;
  severity: AnnouncementSeverity;
  affectedRoutes: string[];
  waitMinutes: number;
  colonia: string;
  active: boolean;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface SuggestionRecord {
  id: string;
  title: string;
  category: SuggestionCategory;
  message: string;
  authorName: string;
  status: SuggestionStatus;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface BannerRecord {
  id: string;
  title: string;
  driveFileId: string;
  imageUrl: string;
  altText: string;
  linkUrl: string;
  active: boolean;
  displayOrder: number;
  createdByUid: string;
  createdAt: string;
  updatedAt: string;
}

export interface ColoniaEntry {
  id: string;
  name: string;
  municipality: 'Zacatecas' | 'Guadalupe' | 'Morelos' | 'Calera' | 'Trancoso';
  center: [number, number];
  routes: string[];
  notes: string;
  aliases?: string[];
}

export interface TripRideSegment {
  type: 'ride';
  traceIndex: number;
  routeCode: string;
  routeName: string;
  category: RouteCategory;
  color: string;
  variant: number;
  fromStopIdx: number;
  toStopIdx: number;
  intermediateStopIndices: number[];
  distanceMeters: number;
  estimatedRideMin: number;
  estimatedWaitMin: number;
  line: [number, number][];
}

export interface WalkStreetStep {
  instruction: string;
  streetName: string;
  distanceMeters: number;
}

export interface TripWalkSegment {
  type: 'walk';
  label: string;
  fromStopIdx: number;
  toStopIdx: number;
  distanceMeters: number;
  estimatedWalkMin: number;
  path?: [number, number][];
  steps?: WalkStreetStep[];
  streetSource?: 'osm' | 'grid';
}

export interface MapFocusTarget {
  coords: [number, number];
  label?: string;
  zoom?: number;
  nonce: number;
}

export type TripSegment = TripRideSegment | TripWalkSegment;

export interface TripPlan {
  originStopIdx: number;
  destStopIdx: number;
  segments: TripSegment[];
  totalBusMeters: number;
  totalWalkMeters: number;
  transfers: number;
  estimatedRideMin: number;
  estimatedWaitMin: number;
  estimatedWalkMin: number;
  totalEstimatedMin: number;
  walkSpeedMPerMin?: number;
  usedNonAccessibleFallback?: boolean;
}

export interface SavedTrip {
  id: string;
  originCode: string;
  originName: string;
  destCode: string;
  destName: string;
  transfers: number;
  totalMin: number;
  savedAt: string;
}

export interface DailyViewPoint {
  date: string;
  count: number;
}

export interface SiteViewStats {
  totalViews: number;
  adminViews: number;
  todayViews: number;
  todayDate: string;
  lastViewedAt: string | null;
  recentDays?: DailyViewPoint[];
}

