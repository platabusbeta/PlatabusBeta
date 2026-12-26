import assert from 'node:assert/strict';
import test from 'node:test';
import { PLATABUS_NETWORK } from '../data/platabusNetwork.ts';
import { evaluateLiveTripGuidance, evaluateNearbyBoarding } from './liveGps.ts';
import { planTrip } from './routing.ts';

test('evaluateNearbyBoarding returns nearest stops with route badges and live status', () => {
  const ex30 = PLATABUS_NETWORK.stops.find((s) => s.code === 'EX-30')!;
  const midday = new Date(2026, 11, 25, 12, 0, 0);
  const res = evaluateNearbyBoarding(ex30.ll[0], ex30.ll[1], {}, 3, midday);

  assert.equal(res.length, 3);
  assert.equal(res[0].stopCode, 'EX-30');
  assert.ok(res[0].routes.some((r) => r.code === 'TR1'));
  assert.ok(res[0].routes.some((r) => r.code === 'TR2'));
  assert.ok(res[0].routes.every((r) => r.inService === true));
  assert.ok(res[0].walkMin >= 1);
});

test('evaluateLiveTripGuidance tracks boarding, approaching alight, arrival, and off-route', () => {
  const originIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-29');
  const destIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');
  const plan = planTrip(originIdx, destIdx, 'balanced');
  assert.ok(plan);

  const midday = new Date(2026, 11, 25, 12, 0, 0);
  const ex29 = PLATABUS_NETWORK.stops[originIdx];
  const termGpe = PLATABUS_NETWORK.stops[destIdx];

  // Right at boarding stop EX-29 (both TR1 and TR2 run northbound on Calzada Siglo XXI)
  const atBoard = evaluateLiveTripGuidance(plan, ex29.ll[0], ex29.ll[1], {}, midday);
  assert.equal(atBoard.stage, 'board_now');
  assert.ok(atBoard.routeCode === 'TR1' || atBoard.routeCode === 'TR2');

  // Approaching Terminal Guadalupe (~220 m south)
  const nearDest = evaluateLiveTripGuidance(
    plan,
    termGpe.ll[0] - 0.002,
    termGpe.ll[1] + 0.0009,
    {},
    midday
  );
  assert.ok(nearDest.stage === 'approaching_alight' || nearDest.stage === 'on_ride');

  // Arrived at Terminal Guadalupe
  const arrived = evaluateLiveTripGuidance(plan, termGpe.ll[0], termGpe.ll[1], {}, midday);
  assert.equal(arrived.stage, 'arrived');
  assert.equal(arrived.progressPct, 100);

  // Far away -> off-route
  const off = evaluateLiveTripGuidance(plan, 22.8, -102.52, {}, midday);
  assert.equal(off.stage, 'off_route');
  assert.equal(off.offRoute, true);
});

test('sampleTripGuidanceWaypoints generates ordered route waypoints with headings', async () => {
  const { sampleTripGuidanceWaypoints } = await import('./liveGps.ts');
  const originIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-29');
  const destIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');
  const plan = planTrip(originIdx, destIdx, 'balanced');
  assert.ok(plan);

  const wps = sampleTripGuidanceWaypoints(plan, 25);
  assert.ok(wps.length >= 2 && wps.length <= 25);
  const dest = PLATABUS_NETWORK.stops[destIdx].ll;
  const last = wps[wps.length - 1];
  assert.ok(Math.hypot(last.lat - dest[0], last.lng - dest[1]) < 0.0002);
  assert.ok(wps.some((w) => w.heading !== null && Number.isFinite(w.heading)));
});

test('findNearbyOptionsTowardDest finds closest stops with routes heading toward destination', async () => {
  const { findNearbyOptionsTowardDest } = await import('./liveGps.ts');
  const ex29 = PLATABUS_NETWORK.stops.find((s) => s.code === 'EX-29')!;
  const termGpeIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');
  const midday = new Date(2026, 11, 25, 12, 0, 0);

  const opts = findNearbyOptionsTowardDest(
    ex29.ll[0] + 0.0005,
    ex29.ll[1] + 0.0002,
    termGpeIdx,
    {},
    3,
    midday
  );
  assert.ok(opts.length > 0);
  assert.ok(opts.some((o) => o.route.code === 'TR1' || o.route.code === 'TR2'));
  assert.ok(opts[0].totalMin >= opts[0].walkMin);
});
