import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { COLONIAS_DIRECTORY } from '../data/colonias.ts';
import { PLATABUS_NETWORK, ROUTE_BY_CODE, ROUTE_CATALOG } from '../data/platabusNetwork.ts';
import {
  buildShareableTripSummary,
  findNearestStops,
  getNearestStopForColonia,
  getRouteCategoryCounts,
  getStopsForRoute,
  haversineMeters,
  planTrip,
  searchColonias,
  searchStops,
} from './routing.ts';

test('preserves all 27 official HTML routes + adds SU01 Aeropuerto, TRAN01 Trancoso, and TACO01 Tacoaleche (55 traces) while keeping Centro excluded', () => {
  assert.ok(PLATABUS_NETWORK.stops.length >= 1140); // 1140 stops (incl. 62 official) + 2 Terminals + 8 SU01 + 7 TRAN01 + 10 TACO01 stops
  assert.equal(PLATABUS_NETWORK.traces.length, 55);

  assert.ok(ROUTE_BY_CODE['TR1']);
  assert.ok(ROUTE_BY_CODE['TR2']);
  assert.ok(ROUTE_BY_CODE['SU01']);
  assert.ok(ROUTE_BY_CODE['TRAN01']);
  assert.ok(ROUTE_BY_CODE['TACO01']);
  assert.equal(ROUTE_BY_CODE['SU01'].category, 'aeropuerto');
  assert.equal(ROUTE_BY_CODE['SU01'].color, '#111827');
  assert.equal(ROUTE_BY_CODE['TRAN01'].category, 'suburbana');
  assert.equal(ROUTE_BY_CODE['TRAN01'].color, '#2563EB');
  assert.equal(ROUTE_BY_CODE['TACO01'].category, 'suburbana');
  assert.equal(ROUTE_BY_CODE['TACO01'].color, '#EA580C');
  for (let i = 1; i <= 25; i++) {
    const code = `AL${String(i).padStart(2, '0')}`;
    assert.ok(ROUTE_BY_CODE[code], `Missing HTML route ${code}`);
  }

  // Centro & legacy AP-* routes remain excluded
  assert.equal(ROUTE_BY_CODE['CT-1'], undefined);
  assert.equal(ROUTE_BY_CODE['CT-2'], undefined);
  assert.equal(ROUTE_BY_CODE['AP-1'], undefined);
  assert.equal(ROUTE_BY_CODE['AP-2'], undefined);
  assert.equal(
    PLATABUS_NETWORK.stops.some((s) => s.code.startsWith('CT') || s.code.startsWith('AP-')),
    false
  );

  const counts = getRouteCategoryCounts();
  assert.equal(counts.troncal, 2);
  assert.equal(counts.alimentadora, 25);
  assert.equal(counts.aeropuerto, 1);
  assert.equal(counts.suburbana, 2);
});

test('verifies exact 1:1 parity of all Alimentadora/Auxiliar traces and Troncal corridor up to Martínez Domínguez with the v3.0 HTML', () => {
  const htmlPath = path.resolve(
    process.cwd(),
    'public/assets/aistudio/PlataB_s___Planeador_de_viajes___Versi_n_3.0_b6836f8a.html'
  );
  const html = fs.readFileSync(htmlPath, 'utf8');
  const match = html.match(/const network=(\{.*?\});/);
  assert.ok(match, 'HTML reference must contain embedded const network');
  const htmlNetwork = JSON.parse(match[1]) as {
    stops: Array<{ code: string; ll: [number, number] }>;
    traces: Array<{ code: string; variant: number; line: [number, number][] }>;
  };

  assert.equal(PLATABUS_NETWORK.traces.length, htmlNetwork.traces.length + 6);
  htmlNetwork.traces.forEach((ht, idx) => {
    const appTrace = PLATABUS_NETWORK.traces[idx];
    assert.equal(appTrace.code, ht.code);
    assert.equal(appTrace.variant, Number(ht.variant));
    if (ht.code === 'TR1' || ht.code === 'TR2') {
      // Unchanged corridor up to Martínez Domínguez matches v3.0 HTML 1:1
      if (ht.code === 'TR1' && ht.variant === 1) {
        assert.deepEqual(appTrace.line.slice(0, 489), ht.line.slice(0, 489));
      } else if (ht.code === 'TR1' && ht.variant === 2) {
        assert.deepEqual(appTrace.line, ht.line);
      } else if (ht.code === 'TR2' && ht.variant === 1) {
        assert.deepEqual(
          appTrace.line.slice(1, 1 + (1196 - 49)),
          ht.line.slice(49, 1196)
        );
      }
      return;
    }
    assert.deepEqual(appTrace.line, ht.line);
  });
});

test('routes TR1 outbound (Gpe→Zac) via Avenida Villa de Guadalupe, TR1 return (Zac→Gpe) via Calzada Siglo XXI, and TR2 northbound-only to Terminal Guadalupe on Calzada Siglo XXI', () => {
  const minDistToTrace = (code: string, variant: number, ll: [number, number]) => {
    const tr = PLATABUS_NETWORK.traces.find((t) => t.code === code && t.variant === variant);
    assert.ok(tr, `Missing trace ${code} v${variant}`);
    return Math.min(...tr.line.map((pt) => haversineMeters(ll, pt)));
  };

  const ex29 = PLATABUS_NETWORK.stops.find((s) => s.code === 'EX-29')!;
  const ex30 = PLATABUS_NETWORK.stops.find((s) => s.code === 'EX-30')!;
  const ex38 = PLATABUS_NETWORK.stops.find((s) => s.code === 'EX-38')!;
  const ex39 = PLATABUS_NETWORK.stops.find((s) => s.code === 'EX-39')!;
  const termGpe = PLATABUS_NETWORK.stops.find((s) => s.code === 'TERM-GPE')!;

  // Northbound Siglo XXI official stops belong to TR1 v1 and TR2 v1; southbound Siglo XXI stops are retired
  assert.ok(ex29.traces.length >= 2, 'EX-29 should belong to TR1 v1 and TR2 v1');
  assert.ok(ex30.traces.length >= 2, 'EX-30 should belong to TR1 v1 and TR2 v1');
  assert.equal(ex38.traces.length, 0, 'EX-38 (southbound Siglo XXI) should be retired');
  assert.equal(ex39.traces.length, 0, 'EX-39 (southbound Siglo XXI) should be retired');

  // TR1 v1 (NB, return to TERM-GPE) passes directly on Calzada Siglo XXI
  assert.ok(minDistToTrace('TR1', 1, ex29.ll) <= 15);
  assert.ok(minDistToTrace('TR1', 1, ex30.ll) <= 15);
  assert.ok(minDistToTrace('TR1', 1, termGpe.ll) <= 15);

  // TR1 v2 (SB, outbound from TERM-GPE to Zacatecas) passes along Avenida Villa de Guadalupe
  const villaDeGuadalupePoint: [number, number] = [22.76481, -102.48215];
  assert.ok(minDistToTrace('TR1', 2, termGpe.ll) <= 15);
  assert.ok(minDistToTrace('TR1', 2, villaDeGuadalupePoint) <= 50);
  // TR1 v1 and TR2 v1 stay on Calzada Siglo XXI (not Villa de Guadalupe)
  assert.ok(minDistToTrace('TR1', 1, villaDeGuadalupePoint) > 500);
  assert.ok(minDistToTrace('TR2', 1, villaDeGuadalupePoint) > 500);

  // TR2 v1 passes directly on Calzada Siglo XXI northbound only (EX-29 -> EX-30 -> TERM-GPE)
  assert.ok(minDistToTrace('TR2', 1, ex29.ll) <= 15);
  assert.ok(minDistToTrace('TR2', 1, ex30.ll) <= 15);
  assert.ok(minDistToTrace('TR2', 1, termGpe.ll) <= 15);
  assert.ok(minDistToTrace('TR2', 1, ex38.ll) > 20, 'TR2 should not follow southbound lane past EX-38');
  assert.ok(minDistToTrace('TR2', 1, ex39.ll) > 20, 'TR2 should not follow southbound lane past EX-39');

  // All Avenida Villa de Guadalupe stops must be active on TR1 v2 (and NOT falsely linked to TR1 v1)
  const villaStops = [
    'P-296',
    'P-297',
    'P-298',
    'P-637',
    'P-638',
    'P-639',
    'P-668',
    'P-669',
    'P-670',
  ];
  for (const code of villaStops) {
    const s = PLATABUS_NETWORK.stops.find((st) => st.code === code)!;
    const codes = s.traces.map((ti) => `${PLATABUS_NETWORK.traces[ti].code}#${PLATABUS_NETWORK.traces[ti].variant}`);
    assert.deepEqual(codes, ['TR1#2'], `Stop ${code} should belong strictly to TR1#2`);
  }
  const sharedAl16Stop = PLATABUS_NETWORK.stops.find((st) => st.code === 'P-204')!;
  const sharedAl16Codes = sharedAl16Stop.traces.map(
    (ti) => `${PLATABUS_NETWORK.traces[ti].code}#${PLATABUS_NETWORK.traces[ti].variant}`
  );
  assert.ok(sharedAl16Codes.includes('TR1#2'));
  assert.ok(!sharedAl16Codes.includes('TR1#1'));
  assert.ok(sharedAl16Codes.includes('AL16#1'));

  // Retired TR2 southbound Siglo XXI and north-of-terminal stops stay pruned
  for (const code of [
    'EX-38',
    'EX-39',
    'P-387',
    'INV-007',
    'PR-0066',
    'PR-0067',
    'PR-0068',
    'PR-0069',
    'PR-0070',
    'PR-0071',
    'PR-0072',
    'PR-0073',
    'PR-0105',
  ]) {
    const s = PLATABUS_NETWORK.stops.find((st) => st.code === code)!;
    assert.equal(s.traces.length, 0, `Retired stop ${code} should not remain linked to any trace`);
  }

  // Verify routing to/from Siglo XXI stops and AL11 transfer at Martínez Domínguez
  const ex30Idx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-30');
  const bufaIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-01');
  const termGpeIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');
  const al11EastIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'P-667');

  const toTerm = planTrip(ex30Idx, termGpeIdx, 'balanced');
  assert.ok(toTerm);
  assert.equal(toTerm.transfers, 0);

  const toCentro = planTrip(ex30Idx, bufaIdx, 'balanced');
  assert.ok(toCentro);
  assert.ok(toCentro.segments.some((s) => s.type === 'ride' && (s.routeCode === 'TR1' || s.routeCode === 'TR2')));

  const al11ToTerm = planTrip(al11EastIdx, termGpeIdx, 'balanced');
  assert.ok(al11ToTerm);
  assert.ok(al11ToTerm.segments.some((s) => s.type === 'ride' && (s.routeCode === 'TR1' || s.routeCode === 'TR2')));
  assert.ok(al11ToTerm.transfers <= 1);
  assert.ok(al11ToTerm.totalWalkMeters <= 500);
});

test('orders Terminal Zacatecas and Terminal Guadalupe accurately along TR1, TR2, and AL13', () => {
  const tr1V1 = getStopsForRoute('TR1', 1);
  assert.equal(tr1V1[0].stop.code, 'TERM-HG');
  assert.equal(tr1V1[tr1V1.length - 1].stop.code, 'TERM-GPE');
  assert.ok(tr1V1.some((x) => x.stop.code === 'EX-29'));
  assert.ok(tr1V1.some((x) => x.stop.code === 'EX-30'));

  const tr1V2 = getStopsForRoute('TR1', 2);
  assert.equal(tr1V2[0].stop.code, 'TERM-GPE');
  assert.equal(tr1V2[tr1V2.length - 1].stop.code, 'TERM-HG');
  assert.ok(tr1V2.some((x) => x.stop.code === 'P-298'));
  assert.ok(tr1V2.some((x) => x.stop.code === 'P-667'));

  const tr2V1 = getStopsForRoute('TR2', 1);
  assert.equal(tr2V1[0].stop.code, 'EX-42');
  assert.equal(tr2V1[tr2V1.length - 1].stop.code, 'TERM-GPE');
  assert.ok(tr2V1.some((x) => x.stop.code === 'EX-29'));
  assert.ok(tr2V1.some((x) => x.stop.code === 'EX-30'));
  assert.ok(!tr2V1.some((x) => x.stop.code === 'EX-38'));
  assert.ok(!tr2V1.some((x) => x.stop.code === 'EX-39'));
  assert.ok(tr2V1.some((x) => x.stop.code === 'EX-29'));

  const al13V1 = getStopsForRoute('AL13', 1);
  assert.equal(al13V1[al13V1.length - 1].stop.code, 'TERM-GPE');
});

test('enforces distinct color coding separated from suburbanas and HTML Auxiliares group metadata', () => {
  const alimentadoras = ROUTE_CATALOG.filter((r) => r.category === 'alimentadora');
  const troncales = ROUTE_CATALOG.filter((r) => r.category === 'troncal');
  const aeropuerto = ROUTE_CATALOG.filter((r) => r.category === 'aeropuerto');
  const suburbanas = ROUTE_CATALOG.filter((r) => r.category === 'suburbana');

  const reservedColors = new Set(['#16A34A', '#111827', '#2563EB', '#EA580C']);
  const alColors = alimentadoras.map((r) => r.color.toUpperCase());
  assert.equal(new Set(alColors).size, alimentadoras.length);
  assert.ok(alColors.every((hex) => /^#[0-9A-F]{6}$/.test(hex) && !reservedColors.has(hex)));
  assert.ok(troncales.every((r) => r.color === '#16A34A'));
  assert.ok(aeropuerto.every((r) => r.color === '#111827'));
  assert.equal(suburbanas.length, 2);
  assert.equal(ROUTE_BY_CODE['TRAN01'].color, '#2563EB');
  assert.equal(ROUTE_BY_CODE['TACO01'].color, '#EA580C');
  assert.equal(ROUTE_BY_CODE['AL01'].htmlGroup, 'Auxiliares');
  assert.equal(ROUTE_BY_CODE['AL02'].htmlGroup, 'Auxiliares');
});

test('routes SU01 from Terminal Zacatecas via Parque Industrial de Calera to Aeropuerto and back', () => {
  const idaStops = getStopsForRoute('SU01', 1).map((x) => x.stop.code);
  assert.deepEqual(idaStops, [
    'TERM-HG',
    'SU-PIM-N',
    'SU-MOR-N',
    'SU-PIN',
    'SU-RAM-N',
    'SU-AERO',
  ]);

  const vueltaStops = getStopsForRoute('SU01', 2).map((x) => x.stop.code);
  assert.deepEqual(vueltaStops, [
    'SU-AERO',
    'SU-RAM-S',
    'SU-PIN',
    'SU-MOR-S',
    'SU-PIM-S',
    'TERM-HG',
  ]);

  const calcTraceKm = (line: [number, number][]) => {
    let meters = 0;
    for (let i = 1; i < line.length; i++) {
      meters += haversineMeters(line[i - 1], line[i]);
    }
    return meters / 1000;
  };
  const suIda = PLATABUS_NETWORK.traces.find((t) => t.code === 'SU01' && t.variant === 1)!;
  const suVuelta = PLATABUS_NETWORK.traces.find((t) => t.code === 'SU01' && t.variant === 2)!;
  assert.ok(calcTraceKm(suIda.line) > 25);
  assert.ok(calcTraceKm(suVuelta.line) > 25);

  const termHgIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-HG');
  const pinIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-PIN');
  const aeroIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-AERO');
  const bufaIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-01');

  const toPin = planTrip(termHgIdx, pinIdx, 'balanced');
  assert.ok(toPin);
  assert.equal(toPin.transfers, 0);
  assert.ok(toPin.segments.some((s) => s.type === 'ride' && s.routeCode === 'SU01'));

  const toAero = planTrip(termHgIdx, aeroIdx, 'balanced');
  assert.ok(toAero);
  assert.equal(toAero.transfers, 0);
  const rideToAero = toAero.segments.find((s) => s.type === 'ride' && s.routeCode === 'SU01');
  assert.ok(rideToAero && rideToAero.type === 'ride');
  assert.ok(
    rideToAero.intermediateStopIndices.includes(pinIdx),
    'Direct SU01 trip must pass through Parque Industrial'
  );

  const backToTerm = planTrip(aeroIdx, termHgIdx, 'balanced');
  assert.ok(backToTerm);
  assert.equal(backToTerm.transfers, 0);
  assert.ok(backToTerm.segments.some((s) => s.type === 'ride' && s.routeCode === 'SU01'));

  const centroToAero = planTrip(bufaIdx, aeroIdx, 'balanced');
  assert.ok(centroToAero);
  assert.ok(centroToAero.segments.some((s) => s.type === 'ride' && s.routeCode === 'SU01'));
});

test('routes TRAN01 suburban bus from Rotonda de Trancoso via 11ª Zona Militar and 5 de Mayo to Calle Telégrafos and back', () => {
  const idaStops = getStopsForRoute('TRAN01', 1).map((x) => x.stop.code);
  assert.deepEqual(idaStops, [
    'SU-TR-ROT',
    'SU-TR-ACC',
    'SU-TR-C45',
    'SU-TR-Z11',
    'SU-TR-FAN',
    'SU-TR-5MY',
    'SU-TR-TEL',
  ]);

  const vueltaStops = getStopsForRoute('TRAN01', 2).map((x) => x.stop.code);
  assert.deepEqual(vueltaStops, [
    'SU-TR-TEL',
    'SU-TR-FAN',
    'SU-TR-Z11',
    'SU-TR-C45',
    'SU-TR-ACC',
    'SU-TR-ROT',
  ]);

  const calcTraceKm = (line: [number, number][]) => {
    let meters = 0;
    for (let i = 1; i < line.length; i++) {
      meters += haversineMeters(line[i - 1], line[i]);
    }
    return meters / 1000;
  };
  const idaTrace = PLATABUS_NETWORK.traces.find((t) => t.code === 'TRAN01' && t.variant === 1)!;
  const vueltaTrace = PLATABUS_NETWORK.traces.find((t) => t.code === 'TRAN01' && t.variant === 2)!;
  assert.ok(calcTraceKm(idaTrace.line) > 15);
  assert.ok(calcTraceKm(vueltaTrace.line) > 15);
  // Return ends smoothly at the Trancoso roundabout turnaround
  assert.ok(
    haversineMeters(idaTrace.line[0], vueltaTrace.line[vueltaTrace.line.length - 1]) < 5,
    'Vuelta trace must return to the Trancoso roundabout origin'
  );

  const rotIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-TR-ROT');
  const juliaIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-TR-5MY');
  const telIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-TR-TEL');
  const termGpeIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');

  const toJulia = planTrip(rotIdx, juliaIdx, 'balanced');
  assert.ok(toJulia);
  assert.equal(toJulia.transfers, 0);
  assert.ok(toJulia.segments.some((s) => s.type === 'ride' && s.routeCode === 'TRAN01'));

  const toTel = planTrip(rotIdx, telIdx, 'balanced');
  assert.ok(toTel);
  assert.equal(toTel.transfers, 0);
  const rideToTel = toTel.segments.find((s) => s.type === 'ride' && s.routeCode === 'TRAN01');
  assert.ok(rideToTel && rideToTel.type === 'ride');
  assert.ok(rideToTel.intermediateStopIndices.includes(juliaIdx));

  const backToTrancoso = planTrip(telIdx, rotIdx, 'balanced');
  assert.ok(backToTrancoso);
  assert.equal(backToTrancoso.transfers, 0);
  assert.ok(backToTrancoso.segments.some((s) => s.type === 'ride' && s.routeCode === 'TRAN01'));

  const toTermGpe = planTrip(rotIdx, termGpeIdx, 'balanced');
  assert.ok(toTermGpe);
  assert.ok(toTermGpe.segments.some((s) => s.type === 'ride' && s.routeCode === 'TRAN01'));
});

test('routes TACO01 suburban bus from El Bordo / Tacoaleche corridor via Zóquite, Santa Mónica and Guadalupe circuit to Calle Telégrafos and back', () => {
  const idaStops = getStopsForRoute('TACO01', 1).map((x) => x.stop.code);
  assert.deepEqual(idaStops, [
    'SU-TAC-BOR',
    'SU-TAC-LAM',
    'SU-TAC-SJE',
    'SU-TAC-TAC',
    'SU-TAC-ZOQ',
    'SU-TAC-STM',
    'SU-TAC-Z11',
    'SU-TAC-FAN',
    'SU-TAC-5MY',
    'SU-TAC-TEL',
  ]);

  const vueltaStops = getStopsForRoute('TACO01', 2).map((x) => x.stop.code);
  assert.deepEqual(vueltaStops, [
    'SU-TAC-TEL',
    'SU-TAC-FAN',
    'SU-TAC-Z11',
    'SU-TAC-STM',
    'SU-TAC-ZOQ',
    'SU-TAC-TAC',
    'SU-TAC-SJE',
    'SU-TAC-LAM',
    'SU-TAC-BOR',
  ]);

  const calcTraceKm = (line: [number, number][]) => {
    let meters = 0;
    for (let i = 1; i < line.length; i++) {
      meters += haversineMeters(line[i - 1], line[i]);
    }
    return meters / 1000;
  };
  const idaTrace = PLATABUS_NETWORK.traces.find((t) => t.code === 'TACO01' && t.variant === 1)!;
  const vueltaTrace = PLATABUS_NETWORK.traces.find((t) => t.code === 'TACO01' && t.variant === 2)!;
  assert.ok(calcTraceKm(idaTrace.line) > 25);
  assert.ok(calcTraceKm(vueltaTrace.line) > 25);

  const tacIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-TAC-TAC');
  const zoqIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-TAC-ZOQ');
  const juliaIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-TAC-5MY');
  const telIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-TAC-TEL');
  const termGpeIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');

  const toJulia = planTrip(tacIdx, juliaIdx, 'balanced');
  assert.ok(toJulia);
  assert.equal(toJulia.transfers, 0);
  const rideToJulia = toJulia.segments.find((s) => s.type === 'ride' && s.routeCode === 'TACO01');
  assert.ok(rideToJulia && rideToJulia.type === 'ride');
  assert.equal(rideToJulia.color, '#EA580C');

  const backToTac = planTrip(telIdx, tacIdx, 'balanced');
  assert.ok(backToTac);
  assert.equal(backToTac.transfers, 0);
  assert.ok(backToTac.segments.some((s) => s.type === 'ride' && s.routeCode === 'TACO01'));

  const zoqToTermGpe = planTrip(zoqIdx, termGpeIdx, 'balanced');
  assert.ok(zoqToTermGpe);
  assert.ok(zoqToTermGpe.segments.some((s) => s.type === 'ride' && s.routeCode === 'TACO01'));
});

test('defines both official Terminals and connects them directly in routing graph', () => {
  const termHgIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-HG');
  const termGpeIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');
  assert.ok(termHgIdx >= 0);
  assert.ok(termGpeIdx >= 0);

  const termHg = PLATABUS_NETWORK.stops[termHgIdx];
  const termGpe = PLATABUS_NETWORK.stops[termGpeIdx];
  assert.equal(termHg.isTerminal, true);
  assert.equal(termGpe.isTerminal, true);
  assert.equal(termHg.name, 'Terminal Zacatecas');
  assert.ok((termHg.terminalAddress ?? '').includes('Luz González Cosío'));
  assert.ok((termGpe.terminalAddress ?? '').includes('98615'));

  const trip = planTrip(termHgIdx, termGpeIdx, 'balanced');
  assert.ok(trip, 'Should calculate route directly between both official terminals');
  assert.ok(trip.totalBusMeters > 10000);
  assert.equal(trip.transfers, 0, 'TR1 connects both terminals directly');
});

test('every HTML route listed for each colonia passes within 800m of its center', () => {
  for (const col of COLONIAS_DIRECTORY) {
    for (const code of col.routes) {
      assert.ok(ROUTE_BY_CODE[code], `Colonia ${col.id} references unknown route ${code}`);
      const meta = ROUTE_BY_CODE[code];
      let minDist = Infinity;
      for (const tIdx of meta.traceIndices) {
        for (const pt of PLATABUS_NETWORK.traces[tIdx].line) {
          const d = haversineMeters(col.center, pt);
          if (d < minDist) minDist = d;
        }
      }
      assert.ok(
        minDist <= 800,
        `Colonia ${col.id} lists ${code} which is ${Math.round(minDist)}m away (>800m)`
      );
    }
  }
});

test('calculates multi-modal trip from Alimentadora/Colonia across Zacatecas-Guadalupe with non-diagonal walk geometry', () => {
  const bufaIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-01');
  const admvaIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'PR-0297');
  assert.ok(bufaIdx >= 0 && admvaIdx >= 0);

  const trip = planTrip(bufaIdx, admvaIdx, 'balanced');
  assert.ok(trip, 'Should find a connected route to Ciudad Administrativa');
  assert.ok(trip.totalBusMeters > 5000);
  assert.ok(trip.totalEstimatedMin > 10);
  const rides = trip.segments.filter((s) => s.type === 'ride');
  assert.ok(rides.some((r) => r.routeCode === 'AL20'));

  const walks = trip.segments.filter((s) => s.type === 'walk');
  for (const w of walks) {
    assert.ok(w.steps && w.steps.length >= 1, 'Each walk segment should include street instructions');
    assert.ok(w.path && w.path.length >= 2, 'Each walk segment should include path coordinates');
  }
});

test('resolves colonias in both searchColonias and searchStops (case/accent insensitive)', () => {
  const near = findNearestStops(22.7654, -102.5785, 3);
  assert.equal(near.length, 3);
  assert.ok(near[0].distanceMeters < 100);

  for (const query of ['Colinas del Padre', 'Gavilanes', 'El Orito', 'Alma Obrera', 'Siglo XXI']) {
    const colResults = searchColonias(query);
    assert.ok(colResults.length >= 1, `Expected colonia results for "${query}"`);
    const nearest = getNearestStopForColonia(colResults[0]);
    assert.ok(nearest, `Expected nearest stop for colonia "${query}"`);

    const stopResults = searchStops(query, 8);
    assert.ok(stopResults.length >= 1, `Expected stop results matching colonia "${query}"`);
  }

  assert.ok(searchStops('Terminal Zacatecas', 5).some((s) => s.stop.code === 'TERM-HG'));
  assert.ok(searchColonias('Aeropuerto').length >= 1);
  assert.ok(searchColonias('Parque Industrial').length >= 1);
  assert.ok(searchStops('Parque Industrial', 5).some((s) => s.stop.code === 'SU-PIN'));
  assert.ok(searchColonias('Trancoso').length >= 1);
  assert.ok(searchColonias('Gorditas Doña Julia').length >= 1);
  assert.ok(searchStops('Trancoso', 5).some((s) => s.stop.code === 'SU-TR-ROT'));
  assert.ok(searchColonias('Tacoaleche').length >= 1);
  assert.ok(searchColonias('Zóquite').length >= 1);
  assert.ok(searchColonias('Pozo de Gamboa').length >= 1);
  assert.ok(searchStops('Tacoaleche', 5).some((s) => s.stop.code === 'SU-TAC-TAC'));
});

test('generates readable shareable trip summary', () => {
  const orig = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-01');
  const dest = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-15');
  const trip = planTrip(orig, dest, 'balanced');
  assert.ok(trip);
  const txt = buildShareableTripSummary(trip);
  assert.ok(txt.includes('PlataBús Line'));
  assert.ok(txt.includes('BUFA'));
});

test('excludes suburban routes (TRAN01, TACO01) when excludeSuburban is enabled', () => {
  const rotIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-TR-ROT');
  const tacIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-TAC-TAC');
  const termGpeIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');
  const juliaIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-TR-5MY');

  // Suburban-only origins cannot route when suburban lines are excluded
  assert.equal(planTrip(rotIdx, termGpeIdx, 'balanced', {}, { excludeSuburban: true }), null);
  assert.equal(planTrip(tacIdx, termGpeIdx, 'balanced', {}, { excludeSuburban: true }), null);

  // Even inside Guadalupe where TRAN01/TACO01 pass, planner uses urban routes only
  const urbanPlan = planTrip(juliaIdx, termGpeIdx, 'balanced', {}, { excludeSuburban: true });
  if (urbanPlan) {
    assert.ok(
      urbanPlan.segments.every(
        (s) => s.type !== 'ride' || (s.routeCode !== 'TRAN01' && s.routeCode !== 'TACO01')
      )
    );
  }
});

