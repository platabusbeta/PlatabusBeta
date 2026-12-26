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

test('getGpsAccuracyQuality classifies high, medium, and low accuracy readings honestly', async () => {
  const { getGpsAccuracyQuality } = await import('./liveGps.ts');
  assert.equal(getGpsAccuracyQuality(12).level, 'high');
  assert.equal(getGpsAccuracyQuality(12).needsManualTip, false);
  assert.equal(getGpsAccuracyQuality(55).level, 'medium');
  assert.equal(getGpsAccuracyQuality(55).needsManualTip, false);
  assert.equal(getGpsAccuracyQuality(180).level, 'low');
  assert.equal(getGpsAccuracyQuality(180).needsManualTip, true);
});

test('shouldAcceptGpsFix rejects sudden coarse jumps but recovers after 15s', async () => {
  const { shouldAcceptGpsFix } = await import('./liveGps.ts');
  // First reading always accepted
  assert.deepEqual(
    shouldAcceptGpsFix({
      incomingAccuracy: 15,
      bestAccuracy: null,
      elapsedSinceAcceptedMs: 0,
      movedMeters: 0,
    }),
    { accept: true, nextBestAccuracy: 15 }
  );
  // Sudden 250m jump after 3s is rejected
  const rejected = shouldAcceptGpsFix({
    incomingAccuracy: 250,
    bestAccuracy: 15,
    elapsedSinceAcceptedMs: 3000,
    movedMeters: 200,
  });
  assert.equal(rejected.accept, false);
  assert.equal(rejected.nextBestAccuracy, 15);
  // After 16s without a better reading, accept so tracking recovers indoors
  const recovered = shouldAcceptGpsFix({
    incomingAccuracy: 120,
    bestAccuracy: 15,
    elapsedSinceAcceptedMs: 16000,
    movedMeters: 40,
  });
  assert.equal(recovered.accept, true);
  assert.equal(recovered.nextBestAccuracy, 120);
  // Sharper reading updates bestAccuracy
  const sharper = shouldAcceptGpsFix({
    incomingAccuracy: 8,
    bestAccuracy: 20,
    elapsedSinceAcceptedMs: 2000,
    movedMeters: 5,
  });
  assert.equal(sharper.accept, true);
  assert.equal(sharper.nextBestAccuracy, 8);
});

test('isInsideServiceArea accepts Zacatecas-Guadalupe and rejects distant ISP/city locations', async () => {
  const { isInsideServiceArea } = await import('./liveGps.ts');
  assert.equal(isInsideServiceArea(22.768, -102.573), true); // Zacatecas
  assert.equal(isInsideServiceArea(22.748, -102.519), true); // Guadalupe
  assert.equal(isInsideServiceArea(22.897, -102.687), true); // Aeropuerto ZCL
  assert.equal(isInsideServiceArea(21.885, -102.291), false); // Aguascalientes
  assert.equal(isInsideServiceArea(19.432, -99.133), false); // CDMX
});

test('isGpsTimestampFresh rejects stale cached fixes older than 30s', async () => {
  const { isGpsTimestampFresh } = await import('./liveGps.ts');
  const now = 1_700_000_000_000;
  assert.equal(isGpsTimestampFresh(now - 5_000, now), true);
  assert.equal(isGpsTimestampFresh(now - 45_000, now), false);
});

test('shouldComputeDerivedHeading blocks wrong-direction cone on noisy GPS jitter', async () => {
  const { shouldComputeDerivedHeading } = await import('./liveGps.ts');
  // 18m jump with 120m coarse accuracy is noise, NOT real heading
  assert.equal(shouldComputeDerivedHeading(18, 120), false);
  // 6m jitter with 10m accuracy is too small to derive reliable heading
  assert.equal(shouldComputeDerivedHeading(6, 10), false);
  // 14m real walk with 12m accuracy IS reliable
  assert.equal(shouldComputeDerivedHeading(14, 12), true);
});

test('sampleTripGuidanceWaypoints preserves sharp corners and prepends liveWalkPath', async () => {
  const { sampleTripGuidanceWaypoints } = await import('./liveGps.ts');
  const originIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-29');
  const destIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');
  const plan = planTrip(originIdx, destIdx, 'balanced');
  assert.ok(plan);

  const origin = PLATABUS_NETWORK.stops[originIdx].ll;
  const corner: [number, number] = [origin[0] + 0.0004, origin[1] - 0.0012];
  const walkStart: [number, number] = [corner[0] - 0.001, corner[1]];
  const wps = sampleTripGuidanceWaypoints(plan, 120, [walkStart, corner, origin]);

  assert.ok(wps.length >= 4);
  assert.ok(Math.hypot(wps[0].lat - walkStart[0], wps[0].lng - walkStart[1]) < 0.0001);
  // The 90-degree street corner must be preserved so simulation never cuts diagonally
  const hasCorner = wps.some(
    (w) => Math.hypot(w.lat - corner[0], w.lng - corner[1]) < 0.00015
  );
  assert.equal(hasCorner, true);
});

test('GPS boarding and toward-destination suggestions never include suburban routes', async () => {
  const { findNearbyOptionsTowardDest } = await import('./liveGps.ts');
  const rot = PLATABUS_NETWORK.stops.find((s) => s.code === 'SU-TR-ROT')!;
  const julia = PLATABUS_NETWORK.stops.find((s) => s.code === 'SU-TR-5MY')!;
  const termGpeIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');
  const midday = new Date(2026, 11, 25, 12, 0, 0);

  const nearbyAtJulia = evaluateNearbyBoarding(julia.ll[0], julia.ll[1], {}, 3, midday);
  assert.ok(
    nearbyAtJulia.every((s) =>
      s.routes.every((r) => r.code !== 'TRAN01' && r.code !== 'TACO01')
    )
  );

  const towardAtRot = findNearbyOptionsTowardDest(
    rot.ll[0],
    rot.ll[1],
    termGpeIdx,
    {},
    3,
    midday
  );
  assert.ok(
    towardAtRot.every((o) => o.route.code !== 'TRAN01' && o.route.code !== 'TACO01')
  );
});

