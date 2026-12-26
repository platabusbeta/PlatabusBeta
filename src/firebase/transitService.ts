import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ROUTE_CATALOG } from '../data/platabusNetwork';
import {
  AnnouncementRecord,
  AnnouncementSeverity,
  BannerRecord,
  CorridaRecord,
  CorridaStatus,
  RouteCategory,
  SiteViewStats,
  SuggestionCategory,
  SuggestionRecord,
  SuggestionStatus,
} from '../types/transit';
import {
  buildBulkPresetEntries,
  formatLocalDateKey,
  FrequencyPresetMode,
} from '../utils/adminHelpers';
import { MAX_AFFECTED_ROUTES } from '../utils/routeSelection';
import { auth, db } from './config';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

export function subscribeToCorridas(
  onData: (records: Record<string, CorridaRecord>) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'corridas';
  const q = query(
    collection(db, path),
    where('status', 'in', ['normal', 'demora', 'desvio', 'suspendida']),
    limit(60)
  );
  return onSnapshot(
    q,
    (snap) => {
      const next: Record<string, CorridaRecord> = {};
      snap.docs.forEach((d) => {
        const raw = d.data();
        const code = String(raw.routeCode ?? d.id);
        if (code === 'CT-1' || code === 'CT-2' || code.startsWith('AP-')) {
          return;
        }
        const rawCat = String(raw.category ?? 'alimentadora');
        const category: RouteCategory =
          rawCat === 'suburbana'
            ? 'suburbana'
            : rawCat === 'aeropuerto'
              ? 'aeropuerto'
              : rawCat === 'troncal'
                ? 'troncal'
                : 'alimentadora';
        next[d.id] = {
          routeCode: code,
          routeName: String(raw.routeName ?? ''),
          category,
          frequencyMinutes: Number(raw.frequencyMinutes ?? 15),
          firstRun: String(raw.firstRun ?? '06:00'),
          lastRun: String(raw.lastRun ?? '21:30'),
          status: (raw.status as CorridaStatus) ?? 'normal',
          note: String(raw.note ?? ''),
          updatedByUid: String(raw.updatedByUid ?? ''),
          updatedAt: toIsoString(raw.updatedAt),
        };
      });
      onData(next);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );
}

function mapAnnouncementDocs(
  docs: Array<{ id: string; data: () => Record<string, unknown> }>
): AnnouncementRecord[] {
  return docs
    .map((d) => {
      const raw = d.data();
      return {
        id: d.id,
        title: String(raw.title ?? ''),
        message: String(raw.message ?? ''),
        severity: (raw.severity as AnnouncementSeverity) ?? 'info',
        affectedRoutes: Array.isArray(raw.affectedRoutes)
          ? raw.affectedRoutes
              .map((x) => String(x))
              .filter((c) => c !== 'CT-1' && c !== 'CT-2')
              .slice(0, MAX_AFFECTED_ROUTES)
          : [],
        waitMinutes: Number(raw.waitMinutes ?? 0),
        colonia: String(raw.colonia ?? ''),
        active: Boolean(raw.active),
        createdByUid: String(raw.createdByUid ?? ''),
        createdAt: toIsoString(raw.createdAt),
        updatedAt: toIsoString(raw.updatedAt),
      };
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function buildAnnouncementsQuery(isAdminUser: boolean) {
  const path = 'announcements';
  return isAdminUser
    ? query(collection(db, path), limit(200))
    : query(collection(db, path), where('active', '==', true), limit(100));
}

export function subscribeToAnnouncements(
  isAdminUser: boolean,
  onData: (items: AnnouncementRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'announcements';
  const q = buildAnnouncementsQuery(isAdminUser);

  return onSnapshot(
    q,
    (snap) => {
      onData(mapAnnouncementDocs(snap.docs));
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );
}

export async function fetchAnnouncementsSnapshot(
  isAdminUser: boolean
): Promise<AnnouncementRecord[]> {
  const path = 'announcements';
  try {
    const snap = await getDocs(buildAnnouncementsQuery(isAdminUser));
    return mapAnnouncementDocs(snap.docs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeToSuggestions(
  onData: (items: SuggestionRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const path = 'suggestions';
  const q = query(collection(db, path), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const items: SuggestionRecord[] = snap.docs
        .map((d) => {
          const raw = d.data();
          return {
            id: d.id,
            title: String(raw.title ?? ''),
            category: (raw.category as SuggestionCategory) ?? 'otro',
            message: String(raw.message ?? ''),
            authorName: String(raw.authorName ?? ''),
            status: (raw.status as SuggestionStatus) ?? 'pendiente',
            adminNote: String(raw.adminNote ?? ''),
            createdAt: toIsoString(raw.createdAt),
            updatedAt: toIsoString(raw.updatedAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );
}

export async function createSuggestion(input: {
  title: string;
  category: SuggestionCategory;
  message: string;
  authorName: string;
}): Promise<void> {
  const cleanTitle = input.title.trim().slice(0, 120);
  const cleanMessage = input.message.trim().slice(0, 800);
  if (cleanTitle.length < 3 || cleanMessage.length < 5) {
    throw new Error('Escribe un asunto breve (mín. 3 letras) y tu sugerencia (mín. 5 letras).');
  }

  const id = `sug_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `suggestions/${id}`;
  const payload = {
    title: cleanTitle,
    category: input.category,
    message: cleanMessage,
    authorName: input.authorName.trim().slice(0, 80),
    status: 'pendiente' as const,
    adminNote: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'suggestions', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSuggestionStatus(
  id: string,
  status: SuggestionStatus,
  adminNote: string
): Promise<void> {
  const path = `suggestions/${id}`;
  try {
    await updateDoc(doc(db, 'suggestions', id), {
      status,
      adminNote: adminNote.trim().slice(0, 280),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSuggestion(id: string): Promise<void> {
  const path = `suggestions/${id}`;
  try {
    await deleteDoc(doc(db, 'suggestions', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function saveCorrida(
  input: Omit<CorridaRecord, 'updatedByUid' | 'updatedAt'>,
  uid: string
): Promise<void> {
  const routeCode = input.routeCode.trim().slice(0, 20);
  if (!/^[a-zA-Z0-9_-]+$/.test(routeCode)) {
    throw new Error('Código de ruta inválido.');
  }
  const cleanName = input.routeName.trim().slice(0, 120);
  if (cleanName.length < 2) {
    throw new Error('El nombre de la ruta debe tener al menos 2 caracteres.');
  }
  const path = `corridas/${routeCode}`;
  const payload = {
    routeCode,
    routeName: cleanName,
    category: input.category,
    frequencyMinutes: Math.min(180, Math.max(1, Math.round(input.frequencyMinutes))),
    firstRun: /^\d{2}:\d{2}$/.test(input.firstRun) ? input.firstRun : '06:00',
    lastRun: /^\d{2}:\d{2}$/.test(input.lastRun) ? input.lastRun : '21:30',
    status: input.status,
    note: input.note.trim().slice(0, 280),
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'corridas', routeCode), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteCorridaOverride(routeCode: string): Promise<void> {
  const cleanCode = routeCode.trim().slice(0, 20);
  const path = `corridas/${cleanCode}`;
  try {
    await deleteDoc(doc(db, 'corridas', cleanCode));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createAnnouncement(
  input: {
    title: string;
    message: string;
    severity: AnnouncementSeverity;
    affectedRoutes: string[];
    waitMinutes: number;
    colonia: string;
  },
  uid: string
): Promise<void> {
  const id = `aviso_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const path = `announcements/${id}`;
  const payload = {
    title: input.title.trim().slice(0, 120),
    message: input.message.trim().slice(0, 600),
    severity: input.severity,
    affectedRoutes: input.affectedRoutes
      .map((r) => r.trim().slice(0, 20))
      .filter(Boolean)
      .slice(0, MAX_AFFECTED_ROUTES),
    waitMinutes: Math.min(180, Math.max(0, Math.round(input.waitMinutes))),
    colonia: input.colonia.trim().slice(0, 100),
    active: true,
    createdByUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'announcements', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateAnnouncement(
  id: string,
  input: {
    title: string;
    message: string;
    severity: AnnouncementSeverity;
    affectedRoutes: string[];
    waitMinutes: number;
    colonia: string;
    active: boolean;
  }
): Promise<void> {
  const path = `announcements/${id}`;
  const payload = {
    title: input.title.trim().slice(0, 120),
    message: input.message.trim().slice(0, 600),
    severity: input.severity,
    affectedRoutes: input.affectedRoutes
      .map((r) => r.trim().slice(0, 20))
      .filter(Boolean)
      .slice(0, MAX_AFFECTED_ROUTES),
    waitMinutes: Math.min(180, Math.max(0, Math.round(input.waitMinutes))),
    colonia: input.colonia.trim().slice(0, 100),
    active: input.active,
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'announcements', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleAnnouncementActive(
  id: string,
  active: boolean
): Promise<void> {
  const path = `announcements/${id}`;
  try {
    await updateDoc(doc(db, 'announcements', id), {
      active,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resolveAllActiveAnnouncements(
  activeAnnouncements: AnnouncementRecord[]
): Promise<number> {
  const targets = activeAnnouncements.filter((a) => a.active).slice(0, 200);
  if (targets.length === 0) return 0;
  const batch = writeBatch(db);
  targets.forEach((a) => {
    batch.update(doc(db, 'announcements', a.id), {
      active: false,
      updatedAt: serverTimestamp(),
    });
  });
  try {
    await batch.commit();
    return targets.length;
  } catch (batchErr) {
    // Fallback: update one-by-one so a single invalid legacy doc does not block the rest
    let resolved = 0;
    let lastError: unknown = batchErr;
    for (const a of targets) {
      try {
        await updateDoc(doc(db, 'announcements', a.id), {
          active: false,
          updatedAt: serverTimestamp(),
        });
        resolved += 1;
      } catch (err) {
        lastError = err;
      }
    }
    if (resolved === 0 && lastError) {
      handleFirestoreError(lastError, OperationType.UPDATE, 'announcements/batch');
    }
    return resolved;
  }
}

export async function deleteAnnouncement(id: string): Promise<void> {
  const path = `announcements/${id}`;
  try {
    await deleteDoc(doc(db, 'announcements', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function syncCatalogCorridas(
  uid: string,
  existingCodes: Set<string> = new Set(),
  onlyMissing = true
): Promise<number> {
  const targets = onlyMissing
    ? ROUTE_CATALOG.filter((r) => !existingCodes.has(r.code))
    : ROUTE_CATALOG;
  if (targets.length === 0) return 0;

  const batch = writeBatch(db);
  targets.forEach((route) => {
    const ref = doc(db, 'corridas', route.code);
    batch.set(ref, {
      routeCode: route.code,
      routeName: route.name.slice(0, 120),
      category: route.category,
      frequencyMinutes: route.defaultFrequencyMin,
      firstRun: route.firstRun,
      lastRun: route.lastRun,
      status: 'normal',
      note: 'Operación regular conforme a horario programado.',
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });
  });
  try {
    await batch.commit();
    return targets.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'corridas/batch');
  }
}

export async function normalizeDelayedCorridas(
  liveCorridas: Record<string, CorridaRecord>,
  uid: string
): Promise<number> {
  const delayed = Object.values(liveCorridas).filter(
    (c) => c.status !== 'normal'
  );
  if (delayed.length === 0) return 0;
  const batch = writeBatch(db);
  delayed.forEach((c) => {
    batch.set(doc(db, 'corridas', c.routeCode), {
      routeCode: c.routeCode,
      routeName: c.routeName.slice(0, 120),
      category: c.category,
      frequencyMinutes: c.frequencyMinutes,
      firstRun: c.firstRun,
      lastRun: c.lastRun,
      status: 'normal',
      note: 'Servicio normalizado por operación.',
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });
  });
  try {
    await batch.commit();
    return delayed.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'corridas/normalize-batch');
  }
}

export async function applyBulkFrequencyPreset(
  mode: FrequencyPresetMode,
  liveCorridas: Record<string, CorridaRecord>,
  uid: string
): Promise<number> {
  const entries = buildBulkPresetEntries(mode, ROUTE_CATALOG, liveCorridas);
  if (entries.length === 0) return 0;

  const batch = writeBatch(db);
  entries.forEach((entry) => {
    batch.set(doc(db, 'corridas', entry.routeCode), {
      routeCode: entry.routeCode,
      routeName: entry.routeName,
      category: entry.category,
      frequencyMinutes: entry.frequencyMinutes,
      firstRun: entry.firstRun,
      lastRun: entry.lastRun,
      status: entry.status,
      note: entry.note,
      updatedByUid: uid,
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
    return entries.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'corridas/bulk-preset');
  }
}

function isMissingOrDeniedOnCreate(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = (err as { code?: unknown }).code;
  const msg = String((err as { message?: unknown }).message ?? '');
  return (
    code === 'not-found' ||
    code === 'permission-denied' ||
    msg.includes('No document to update') ||
    msg.includes('Missing or insufficient permissions')
  );
}

let publicSiteViewDone = false;
let publicSiteViewInFlight: Promise<boolean> | null = null;
let lastAdminPanelViewAt = 0;

async function incrementStatsDoc(
  statsRef: ReturnType<typeof doc>,
  field: 'totalViews' | 'adminViews',
  isAdminUser: boolean
): Promise<boolean> {
  if (isAdminUser) {
    try {
      const snap = await getDoc(statsRef);
      if (!snap.exists()) {
        await setDoc(statsRef, {
          totalViews: field === 'totalViews' ? 1 : 0,
          adminViews: field === 'adminViews' ? 1 : 0,
          lastViewedAt: serverTimestamp(),
        });
        return true;
      }
      await updateDoc(statsRef, {
        [field]: increment(1),
        lastViewedAt: serverTimestamp(),
      });
      return true;
    } catch {
      // Fall through to blind update/create fallback
    }
  }

  // First try atomic increment (works whenever the document already exists)
  try {
    await updateDoc(statsRef, {
      [field]: increment(1),
      lastViewedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    // Firestore Security Rules return `permission-denied` (not `not-found`)
    // when updateDoc runs against a non-existent document because resource.data is null.
    if (!isMissingOrDeniedOnCreate(err)) {
      return false;
    }
  }

  // Try creating the initial counter document (allowed strictly when doc doesn't exist)
  try {
    await setDoc(statsRef, {
      totalViews: field === 'totalViews' ? 1 : 0,
      adminViews: field === 'adminViews' ? 1 : 0,
      lastViewedAt: serverTimestamp(),
    });
    return true;
  } catch (createErr) {
    // If another visitor created the document simultaneously, retry updateDoc once
    if (isMissingOrDeniedOnCreate(createErr)) {
      try {
        await updateDoc(statsRef, {
          [field]: increment(1),
          lastViewedAt: serverTimestamp(),
        });
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

async function incrementDailyDoc(
  dailyRef: ReturnType<typeof doc>,
  todayKey: string,
  isAdminUser: boolean
): Promise<boolean> {
  if (isAdminUser) {
    try {
      const snap = await getDoc(dailyRef);
      if (!snap.exists()) {
        await setDoc(dailyRef, {
          date: todayKey,
          count: 1,
          updatedAt: serverTimestamp(),
        });
        return true;
      }
      await updateDoc(dailyRef, {
        count: increment(1),
        updatedAt: serverTimestamp(),
      });
      return true;
    } catch {
      // Fall through to blind update/create fallback
    }
  }

  try {
    await updateDoc(dailyRef, {
      count: increment(1),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    if (!isMissingOrDeniedOnCreate(err)) {
      return false;
    }
  }

  try {
    await setDoc(dailyRef, {
      date: todayKey,
      count: 1,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (createErr) {
    if (isMissingOrDeniedOnCreate(createErr)) {
      try {
        await updateDoc(dailyRef, {
          count: increment(1),
          updatedAt: serverTimestamp(),
        });
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }
}

export async function recordPublicSiteView(isAdminUser = false): Promise<void> {
  if (publicSiteViewDone) return;
  if (publicSiteViewInFlight) {
    await publicSiteViewInFlight;
    return;
  }

  publicSiteViewInFlight = (async () => {
    const statsRef = doc(db, 'siteStats', 'views');
    const todayKey = formatLocalDateKey();
    const dailyRef = doc(db, 'dailyViews', todayKey);

    const [statsOk, dailyOk] = await Promise.all([
      incrementStatsDoc(statsRef, 'totalViews', isAdminUser),
      incrementDailyDoc(dailyRef, todayKey, isAdminUser),
    ]);

    const ok = statsOk || dailyOk;
    if (ok) {
      publicSiteViewDone = true;
    }
    return ok;
  })();

  try {
    await publicSiteViewInFlight;
  } finally {
    publicSiteViewInFlight = null;
  }
}

export async function recordAdminPanelView(): Promise<void> {
  const now = Date.now();
  if (now - lastAdminPanelViewAt < 2500) return;
  lastAdminPanelViewAt = now;

  const statsRef = doc(db, 'siteStats', 'views');
  await incrementStatsDoc(statsRef, 'adminViews', true);
}

export async function fetchRecentDailyViews(
  maxDays = 7
): Promise<Array<{ date: string; count: number }>> {
  try {
    const q = query(
      collection(db, 'dailyViews'),
      orderBy('date', 'desc'),
      limit(Math.max(1, Math.min(30, maxDays)))
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const raw = d.data();
        return {
          date: String(raw.date ?? d.id),
          count: Number(raw.count ?? 0),
        };
      })
      .sort((a, b) => a.date.localeCompare(b.date));
  } catch {
    return [];
  }
}

export async function refreshSiteViewsSnapshot(): Promise<SiteViewStats> {
  const todayKey = formatLocalDateKey();
  const [statsSnap, dailySnap, recentDays] = await Promise.all([
    getDoc(doc(db, 'siteStats', 'views')),
    getDoc(doc(db, 'dailyViews', todayKey)),
    fetchRecentDailyViews(7),
  ]);

  const statsData = statsSnap.exists() ? statsSnap.data() : null;
  const dailyData = dailySnap.exists() ? dailySnap.data() : null;

  return {
    totalViews: Number(statsData?.totalViews ?? 0),
    adminViews: Number(statsData?.adminViews ?? 0),
    todayViews: Number(dailyData?.count ?? 0),
    todayDate: todayKey,
    lastViewedAt: statsData?.lastViewedAt ? toIsoString(statsData.lastViewedAt) : null,
    recentDays,
  };
}

export function subscribeToSiteViews(
  onData: (stats: SiteViewStats) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const todayKey = formatLocalDateKey();
  const latest: SiteViewStats = {
    totalViews: 0,
    adminViews: 0,
    todayViews: 0,
    todayDate: todayKey,
    lastViewedAt: null,
    recentDays: [],
  };

  const emit = () => onData({ ...latest });

  void fetchRecentDailyViews(7).then((days) => {
    latest.recentDays = days;
    emit();
  });

  const unsubStats = onSnapshot(
    doc(db, 'siteStats', 'views'),
    (snap) => {
      if (snap.exists()) {
        const raw = snap.data();
        latest.totalViews = Number(raw.totalViews ?? 0);
        latest.adminViews = Number(raw.adminViews ?? 0);
        latest.lastViewedAt = raw.lastViewedAt ? toIsoString(raw.lastViewedAt) : null;
      }
      emit();
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.GET, 'siteStats/views');
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );

  const unsubDaily = onSnapshot(
    doc(db, 'dailyViews', todayKey),
    (snap) => {
      if (snap.exists()) {
        const raw = snap.data();
        latest.todayViews = Number(raw.count ?? 0);
        const existingIdx = (latest.recentDays ?? []).findIndex((d) => d.date === todayKey);
        const nextDays = [...(latest.recentDays ?? [])];
        if (existingIdx >= 0) {
          nextDays[existingIdx] = { date: todayKey, count: latest.todayViews };
        } else {
          nextDays.push({ date: todayKey, count: latest.todayViews });
          nextDays.sort((a, b) => a.date.localeCompare(b.date));
        }
        latest.recentDays = nextDays.slice(-7);
      } else {
        latest.todayViews = 0;
      }
      emit();
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.GET, `dailyViews/${todayKey}`);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );

  return () => {
    unsubStats();
    unsubDaily();
  };
}

export function subscribeToBanners(
  includeInactive: boolean,
  onData: (items: BannerRecord[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const colRef = collection(db, 'banners');
  const q = includeInactive
    ? query(colRef, limit(50))
    : query(colRef, where('active', '==', true), limit(20));

  return onSnapshot(
    q,
    (snap) => {
      const items: BannerRecord[] = snap.docs.map((d) => {
        const raw = d.data();
        return {
          id: d.id,
          title: String(raw.title ?? ''),
          driveFileId: String(raw.driveFileId ?? ''),
          imageUrl: String(raw.imageUrl ?? ''),
          altText: String(raw.altText ?? ''),
          linkUrl: String(raw.linkUrl ?? ''),
          active: Boolean(raw.active),
          displayOrder: Number(raw.displayOrder ?? 0),
          createdByUid: String(raw.createdByUid ?? ''),
          createdAt: toIsoString(raw.createdAt),
          updatedAt: toIsoString(raw.updatedAt),
        };
      });
      items.sort((a, b) => {
        if (a.displayOrder !== b.displayOrder) return a.displayOrder - b.displayOrder;
        return b.createdAt.localeCompare(a.createdAt);
      });
      onData(items);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, 'banners');
      } catch {
        // Logged via handleFirestoreError
      }
    }
  );
}

export async function createBannerRecord(input: {
  title: string;
  driveFileId: string;
  imageUrl: string;
  altText?: string;
  linkUrl?: string;
  active?: boolean;
  displayOrder?: number;
}): Promise<string> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sesión requerida para agregar banners.');
  const cleanTitle = input.title.trim().slice(0, 120);
  if (cleanTitle.length < 2) {
    throw new Error('Escribe un título de al menos 2 caracteres.');
  }
  const cleanFileId = input.driveFileId.trim();
  if (!/^[a-zA-Z0-9_\-]{5,128}$/.test(cleanFileId)) {
    throw new Error('ID de archivo de Google Drive inválido.');
  }
  const cleanImageUrl = input.imageUrl.trim().slice(0, 500);
  if (!/^https:\/\/.+/.test(cleanImageUrl)) {
    throw new Error('URL de imagen inválida.');
  }
  const cleanLinkUrl = (input.linkUrl ?? '').trim().slice(0, 500);
  if (cleanLinkUrl && !/^https:\/\/.+/.test(cleanLinkUrl)) {
    throw new Error('El enlace opcional debe comenzar con https://');
  }

  const ref = doc(collection(db, 'banners'));
  try {
    await setDoc(ref, {
      title: cleanTitle,
      driveFileId: cleanFileId,
      imageUrl: cleanImageUrl,
      altText: (input.altText ?? cleanTitle).trim().slice(0, 200),
      linkUrl: cleanLinkUrl,
      active: input.active ?? true,
      displayOrder: Math.max(0, Math.min(1000, Math.round(input.displayOrder ?? 0))),
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `banners/${ref.id}`);
  }
}

export async function updateBannerRecord(
  id: string,
  patch: Partial<Pick<BannerRecord, 'title' | 'altText' | 'linkUrl' | 'active' | 'displayOrder'>>
): Promise<void> {
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (patch.title !== undefined) cleanPatch.title = patch.title.trim().slice(0, 120);
  if (patch.altText !== undefined) cleanPatch.altText = patch.altText.trim().slice(0, 200);
  if (patch.linkUrl !== undefined) {
    const cleanLink = patch.linkUrl.trim().slice(0, 500);
    if (cleanLink && !/^https:\/\/.+/.test(cleanLink)) {
      throw new Error('El enlace debe comenzar con https://');
    }
    cleanPatch.linkUrl = cleanLink;
  }
  if (patch.active !== undefined) cleanPatch.active = Boolean(patch.active);
  if (patch.displayOrder !== undefined) {
    cleanPatch.displayOrder = Math.max(0, Math.min(1000, Math.round(patch.displayOrder)));
  }

  try {
    await updateDoc(doc(db, 'banners', id), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `banners/${id}`);
  }
}

export async function deleteBannerRecord(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'banners', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `banners/${id}`);
  }
}

