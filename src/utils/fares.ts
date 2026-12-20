import { RouteCategory, TripPlan } from '../types/transit';

export interface FareBreakdown {
  totalMxn: number;
  isFree: boolean;
  taxiEstimateMxn: number;
  savingsMxn: number;
  co2SavedGrams: number;
  notes: string[];
}

export function calculateTripFare(plan: TripPlan): FareBreakdown {
  const rides = plan.segments.filter((s) => s.type === 'ride');

  if (rides.length === 0) {
    return {
      totalMxn: 0,
      isFree: true,
      taxiEstimateMxn: 0,
      savingsMxn: 0,
      co2SavedGrams: 0,
      notes: ['Trayecto únicamente peatonal.'],
    };
  }

  const notes: string[] = [
    'Servicio PlataBús actualmente gratuito ($0.00 MXN), sin costo por abordaje ni transbordos.',
  ];

  rides.forEach((ride, idx) => {
    const stepLabel = idx === 0 ? 'Abordaje inicial' : 'Transbordo sin costo';
    notes.push(`${ride.routeCode} (${stepLabel}): Gratis ($0.00 MXN)`);
  });

  const busKm = plan.totalBusMeters / 1000;
  // Estimación referencial de taxi/app en Zacatecas-Guadalupe: banderazo $38 + $11/km
  const taxiEstimateMxn = Math.round(38 + busKm * 11);
  const savingsMxn = Math.max(0, taxiEstimateMxn);
  // Auto promedio ~192g CO2/km vs transporte público por pasajero ~62g CO2/km => ahorro ~130g/km
  const co2SavedGrams = Math.max(0, Math.round(busKm * 130));

  return {
    totalMxn: 0,
    isFree: true,
    taxiEstimateMxn,
    savingsMxn,
    co2SavedGrams,
    notes,
  };
}

export function estimatePeakCrowdLabel(hour24: number): {
  level: 'baja' | 'media' | 'alta';
  label: string;
} {
  if (
    (hour24 >= 7 && hour24 <= 9) ||
    (hour24 >= 13 && hour24 <= 15) ||
    (hour24 >= 18 && hour24 <= 20)
  ) {
    return { level: 'alta', label: 'Demanda alta (hora pico)' };
  }
  if (hour24 >= 6 && hour24 <= 21) {
    return { level: 'media', label: 'Demanda moderada' };
  }
  return { level: 'baja', label: 'Demanda baja / horario nocturno' };
}

export function getNextBusWaitEstimate(
  frequencyMinutes: number,
  nowDate = new Date()
): number {
  const minuteOfDay = nowDate.getHours() * 60 + nowDate.getMinutes();
  const freq = Math.max(1, Math.round(frequencyMinutes));
  const rem = freq - (minuteOfDay % freq);
  return rem === freq ? 0 : rem;
}

export function categoryLabel(category: RouteCategory): string {
  if (category === 'troncal') return 'Troncal';
  if (category === 'aeropuerto') return 'Aeropuerto';
  if (category === 'suburbana') return 'Suburbana';
  return 'Alimentadora';
}
