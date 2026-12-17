import assert from 'node:assert/strict';
import test from 'node:test';
import { PLATABUS_NETWORK } from '../data/platabusNetwork.ts';
import {
  bearingDegrees,
  sampleDirectionalArrows,
  selectKeyNumberedStopsForRoute,
  selectKeyNumberedStopsForTrip,
} from './mapOverlay.ts';
import { getStopsForRoute, planTrip } from './routing.ts';

test('bearingDegrees computes cardinal headings accurately', () => {
  const north = bearingDegrees([22.75, -102.5], [22.76, -102.5]);
  assert.ok(north < 5 || north > 355);

  const east = bearingDegrees([22.75, -102.5], [22.75, -102.49]);
  assert.ok(Math.abs(east - 90) < 3);

  const south = bearingDegrees([22.76, -102.5], [22.75, -102.5]);
  assert.ok(Math.abs(south - 180) < 3);
});

test('sampleDirectionalArrows generates spaced oriented arrows along route curves', () => {
  const tr1 = PLATABUS_NETWORK.traces.find((t) => t.code === 'TR1' && t.variant === 1)!;
  const arrows = sampleDirectionalArrows(tr1.line, 400, 12);
  assert.ok(arrows.length >= 4 && arrows.length <= 12);
  for (const arrow of arrows) {
    assert.ok(arrow.bearingDeg >= 0 && arrow.bearingDeg < 360);
  }
});

test('selectKeyNumberedStopsForTrip numbers origin=1 through dest=N cleanly', () => {
  const orig = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-01');
  const dest = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'PP-0956');
  const trip = planTrip(orig, dest, 'balanced');
  assert.ok(trip);

  const numbered = selectKeyNumberedStopsForTrip(trip, PLATABUS_NETWORK.stops);
  assert.ok(numbered.length >= 2);
  assert.equal(numbered[0].number, 1);
  assert.equal(numbered[0].role, 'origin');
  assert.equal(numbered[0].stopIdx, orig);

  const last = numbered[numbered.length - 1];
  assert.equal(last.number, numbered.length);
  assert.equal(last.role, 'dest');
  assert.equal(last.stopIdx, dest);
});

test('selectKeyNumberedStopsForRoute caps isolated route markers cleanly with 1..N sequence', () => {
  const tr1Stops = getStopsForRoute('TR1', 1);
  const markers = selectKeyNumberedStopsForRoute(tr1Stops, '#16A34A', 8);
  assert.equal(markers.length, 8);
  assert.equal(markers[0].number, 1);
  assert.equal(markers[0].stop.code, 'TERM-HG');
  assert.equal(markers[markers.length - 1].number, 8);
  assert.equal(markers[markers.length - 1].stop.code, 'TERM-GPE');

  const termHgIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-HG');
  const pinIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-PIN');
  const aeroIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'SU-AERO');
  const suTrip = planTrip(termHgIdx, aeroIdx, 'balanced');
  assert.ok(suTrip);
  const suNumbered = selectKeyNumberedStopsForTrip(suTrip, PLATABUS_NETWORK.stops);
  assert.ok(
    suNumbered.some((m) => m.stopIdx === pinIdx),
    'SU-PIN Parque Industrial should be highlighted as a numbered stop on SU01 trips'
  );
});
