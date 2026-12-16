import assert from 'node:assert/strict';
import test from 'node:test';
import { COLONIAS_DIRECTORY } from '../data/colonias.ts';
import { PLATABUS_NETWORK, ROUTE_BY_CODE, ROUTE_CATALOG } from '../data/platabusNetwork.ts';
import {
  buildShareableTripSummary,
  findNearestStops,
  getNearestStopForColonia,
  getRouteCategoryCounts,
  haversineMeters,
  planTrip,
  searchColonias,
  searchStops,
} from './routing.ts';

test('preserves only the 22 official HTML routes (40 traces) and removes Centro & Aeropuerto', () => {
  assert.ok(PLATABUS_NETWORK.stops.length >= 1043); // 1041 HTML stops + 2 Terminals
  assert.equal(PLATABUS_NETWORK.traces.length, 40);

  assert.ok(ROUTE_BY_CODE['TR1']);
  assert.ok(ROUTE_BY_CODE['TR2']);
  for (let i = 1; i <= 20; i++) {
    const code = `AL${String(i).padStart(2, '0')}`;
    assert.ok(ROUTE_BY_CODE[code], `Missing HTML route ${code}`);
  }

  // Centro & Aeropuerto completely removed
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
  assert.equal(counts.alimentadora, 20);
});

test('enforces exact color coding and HTML Auxiliares group metadata', () => {
  const alimentadoras = ROUTE_CATALOG.filter((r) => r.category === 'alimentadora');
  const troncales = ROUTE_CATALOG.filter((r) => r.category === 'troncal');

  assert.ok(alimentadoras.every((r) => r.color === '#DB2777'));
  assert.ok(troncales.every((r) => r.color === '#16A34A'));
  assert.equal(ROUTE_BY_CODE['AL01'].htmlGroup, 'Auxiliares');
  assert.equal(ROUTE_BY_CODE['AL02'].htmlGroup, 'Auxiliares');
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

test('calculates multi-modal trip from Alimentadora/Colonia across Zacatecas-Guadalupe', () => {
  const bufaIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-01');
  const admvaIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'PP-0956');
  assert.ok(bufaIdx >= 0 && admvaIdx >= 0);

  const trip = planTrip(bufaIdx, admvaIdx, 'balanced');
  assert.ok(trip, 'Should find a connected route to Ciudad Administrativa');
  assert.ok(trip.totalBusMeters > 5000);
  assert.ok(trip.totalEstimatedMin > 10);
  const rides = trip.segments.filter((s) => s.type === 'ride');
  assert.ok(rides.some((r) => r.routeCode === 'AL20'));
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
  assert.equal(searchColonias('Aeropuerto').length, 0);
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
