import {
  AnnouncementRecord,
  ColoniaEntry,
  CorridaRecord,
  RouteMeta,
  SpeechRateOption,
  Stop,
  TripPlan,
  TripSegment,
} from '../types/transit';

function speakableCode(code: string): string {
  const spaced = code.replace(/([A-Za-z]+)(\d+)/, (_, letters: string, nums: string) => {
    const spelled = letters.split('').join(' ');
    return `${spelled} ${Number(nums)}`;
  });
  return spaced;
}

function speakableDistance(meters: number): string {
  if (meters >= 1000) {
    return `${(meters / 1000).toFixed(1).replace('.', ' punto ')} kilómetros`;
  }
  return `${Math.round(meters)} metros`;
}

export function buildTripSpeechText(
  plan: TripPlan,
  stops: Stop[],
  liveCorridas: Record<string, CorridaRecord> = {}
): string {
  const origin = stops[plan.originStopIdx];
  const dest = stops[plan.destStopIdx];
  const parts: string[] = [
    `Ruta calculada desde ${origin?.name ?? 'origen'} hasta ${dest?.name ?? 'destino'}.`,
    `Tiempo total aproximado: ${plan.totalEstimatedMin} minutos.`,
    plan.transfers === 0
      ? 'Viaje directo, sin transbordos. El servicio es gratuito.'
      : `Viaje con ${plan.transfers} ${plan.transfers === 1 ? 'transbordo' : 'transbordos'}. El servicio es gratuito.`,
  ];

  plan.segments.forEach((seg, idx) => {
    const stepNum = idx + 1;
    if (seg.type === 'walk') {
      const toName = stops[seg.toStopIdx]?.name ?? 'la siguiente parada';
      const streetDetail =
        seg.steps && seg.steps.length > 0
          ? seg.steps
              .filter((st) => st.distanceMeters > 0)
              .map((st) => `${st.instruction}, ${speakableDistance(st.distanceMeters)}`)
              .join('. ')
          : `Camina ${speakableDistance(seg.distanceMeters)} hacia ${toName}`;
      parts.push(
        `Paso ${stepNum}, caminata de ${seg.estimatedWalkMin} minutos: ${streetDetail}.`
      );
    } else {
      const fromName = stops[seg.fromStopIdx]?.name ?? 'parada de inicio';
      const toName = stops[seg.toStopIdx]?.name ?? 'parada de descenso';
      const colorWord =
        seg.category === 'troncal'
          ? 'verde troncal'
          : seg.category === 'aeropuerto'
            ? 'negro de aeropuerto'
            : seg.category === 'suburbana'
              ? seg.routeCode === 'TACO01'
                ? 'naranja suburbano'
                : 'azul suburbano'
              : 'rosa alimentadora';
      const routeName = liveCorridas[seg.routeCode]?.routeName || seg.routeName;
      parts.push(
        `Paso ${stepNum}: Sube al camión color ${colorWord}, ruta ${speakableCode(seg.routeCode)}, ${routeName}, en la parada ${fromName}. Baja en ${toName}, en aproximadamente ${seg.estimatedRideMin} minutos.`
      );
    }
  });

  parts.push(`Has llegado a ${dest?.name ?? 'tu destino'}.`);
  return parts.join(' ');
}

export function buildSingleStepSpeechText(
  seg: TripSegment,
  stepNum: number,
  totalSteps: number,
  stops: Stop[],
  liveCorridas: Record<string, CorridaRecord> = {}
): string {
  if (seg.type === 'walk') {
    const fromName = stops[seg.fromStopIdx]?.name ?? 'tu punto actual';
    const toName = stops[seg.toStopIdx]?.name ?? 'la siguiente parada';
    const streetDetail =
      seg.steps && seg.steps.length > 0
        ? seg.steps
            .filter((st) => st.distanceMeters > 0)
            .map((st) => `${st.instruction}, ${speakableDistance(st.distanceMeters)}`)
            .join('. ')
        : `Camina ${speakableDistance(seg.distanceMeters)} desde ${fromName} hacia ${toName}`;
    return `Paso ${stepNum} de ${totalSteps}: Caminata de aproximadamente ${seg.estimatedWalkMin} minutos. ${streetDetail}.`;
  }

  const fromName = stops[seg.fromStopIdx]?.name ?? 'parada de subida';
  const toName = stops[seg.toStopIdx]?.name ?? 'parada de bajada';
  const colorWord =
    seg.category === 'troncal'
      ? 'verde troncal'
      : seg.category === 'aeropuerto'
        ? 'negro de aeropuerto'
        : seg.category === 'suburbana'
          ? seg.routeCode === 'TACO01'
            ? 'naranja suburbano'
            : 'azul suburbano'
          : 'rosa alimentadora';
  const routeName = liveCorridas[seg.routeCode]?.routeName || seg.routeName;
  return `Paso ${stepNum} de ${totalSteps}: Sube al camión color ${colorWord}, ruta ${speakableCode(seg.routeCode)}, ${routeName}, en la parada ${fromName}. Baja en ${toName}, en aproximadamente ${seg.estimatedRideMin} minutos. El viaje es gratuito.`;
}

export function buildColoniaSpeechText(
  colonia: ColoniaEntry,
  nearestStopName: string | null,
  nearestDistanceMeters: number | null,
  liveCorridas: Record<string, CorridaRecord>,
  routeByCode: Record<string, RouteMeta>
): string {
  const routeParts = colonia.routes.map((code) => {
    const meta = routeByCode[code];
    const freq = liveCorridas[code]?.frequencyMinutes ?? meta?.defaultFrequencyMin ?? 15;
    const colorWord =
      meta?.category === 'troncal'
        ? 'verde troncal'
        : meta?.category === 'aeropuerto'
          ? 'negro de aeropuerto'
          : meta?.category === 'suburbana'
            ? code === 'TACO01'
              ? 'naranja suburbano'
              : 'azul suburbano'
            : 'rosa';
    return `${speakableCode(code)} color ${colorWord}, cada ${freq} minutos`;
  });

  const stopPhrase =
    nearestStopName && nearestDistanceMeters !== null
      ? `La parada más cercana es ${nearestStopName}, a ${speakableDistance(nearestDistanceMeters)}.`
      : '';

  return `Colonia ${colonia.name}, en ${colonia.municipality}. ${stopPhrase} Rutas que pasan: ${routeParts.join(', ')}. ${colonia.notes}`;
}

export function buildRouteSpeechText(
  route: RouteMeta,
  live?: CorridaRecord
): string {
  const colorWord =
    route.category === 'troncal'
      ? 'verde troncal'
      : route.category === 'aeropuerto'
        ? 'negro de aeropuerto'
        : route.category === 'suburbana'
          ? route.code === 'TACO01'
            ? 'naranja suburbano'
            : 'azul suburbano'
          : 'rosa';
  const freq = live?.frequencyMinutes ?? route.defaultFrequencyMin;
  const firstRun = live?.firstRun ?? route.firstRun;
  const lastRun = live?.lastRun ?? route.lastRun;
  const name = live?.routeName || route.name;
  return `Ruta ${speakableCode(route.code)}, color ${colorWord}. ${name}. Pasa cada ${freq} minutos, de ${firstRun} a ${lastRun}. Recorrido: ${route.corridorSummary}. Servicio gratuito.`;
}

export function buildAnnouncementsSpeechText(
  announcements: AnnouncementRecord[]
): string {
  if (announcements.length === 0) {
    return 'Avisos del servicio: Todas las 30 rutas y las 2 terminales operan con normalidad y servicio gratuito.';
  }
  const items = announcements.slice(0, 5).map((a, idx) => {
    const routesTxt =
      a.affectedRoutes.length > 0
        ? `Rutas: ${a.affectedRoutes.map(speakableCode).join(', ')}.`
        : '';
    const waitTxt = a.waitMinutes > 0 ? `Paso aproximado cada ${a.waitMinutes} minutos.` : '';
    return `Aviso ${idx + 1}: ${a.title}. ${a.message} ${routesTxt} ${waitTxt}`;
  });
  return `Hay ${announcements.length} ${announcements.length === 1 ? 'aviso activo' : 'avisos activos'}. ${items.join(' ')}`;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser speech cancel errors
  }
}

export function speakText(
  text: string,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: () => void;
  },
  rate: SpeechRateOption = 0.95
): boolean {
  if (!isSpeechSynthesisSupported()) {
    callbacks?.onError?.();
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'es-MX';
    utterance.rate = rate;
    utterance.pitch = 1;

    const voices = window.speechSynthesis.getVoices();
    const spanishVoice =
      voices.find((v) => v.lang.toLowerCase().startsWith('es-mx')) ??
      voices.find((v) => v.lang.toLowerCase().startsWith('es'));
    if (spanishVoice) {
      utterance.voice = spanishVoice;
    }

    utterance.onstart = () => callbacks?.onStart?.();
    utterance.onend = () => callbacks?.onEnd?.();
    utterance.onerror = () => callbacks?.onError?.();

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    callbacks?.onError?.();
    return false;
  }
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: {
    0: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isVoiceInputSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

export function listenForSpanishQuery(
  onTranscript: (text: string) => void,
  onDone: () => void,
  onError: (message: string) => void
): () => void {
  const Ctor = getSpeechRecognitionCtor();
  if (!Ctor) {
    onError('Tu navegador no admite micrófono por voz. Puedes usar los botones de audio.');
    onDone();
    return () => {};
  }

  try {
    const rec = new Ctor();
    rec.lang = 'es-MX';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const text = ev.results?.[0]?.[0]?.transcript?.trim() ?? '';
      if (text) onTranscript(text);
    };
    rec.onerror = () => {
      onError('No se pudo escuchar el micrófono. Verifica el permiso de audio.');
    };
    rec.onend = () => {
      onDone();
    };
    rec.start();
    return () => {
      try {
        rec.stop();
      } catch {
        // Ignore stop error
      }
    };
  } catch {
    onError('No se pudo iniciar el micrófono en este dispositivo.');
    onDone();
    return () => {};
  }
}
