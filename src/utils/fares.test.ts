import assert from 'node:assert/strict';
import test from 'node:test';
import { PLATABUS_NETWORK } from '../data/platabusNetwork.ts';
import {
  calculateTripFare,
  categoryLabel,
  estimatePeakCrowdLabel,
  getNextBusWaitEstimate,
} from './fares.ts';
import { planTrip } from './routing.ts';

test('calculates $0 MXN free service with taxi savings and CO2 avoided', () => {
  const bufaIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-01');
  const martinezIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-15');
  const trip = planTrip(bufaIdx, martinezIdx, 'balanced');
  assert.ok(trip);

  const summary = calculateTripFare(trip);
  assert.equal(summary.totalMxn, 0);
  assert.equal(summary.isFree, true);
  assert.ok(summary.savingsMxn > 0);
  assert.ok(summary.co2SavedGrams > 0);
  assert.ok(summary.notes.some((n) => n.toLowerCase().includes('gratuito')));
});

test('estimates peak crowd, category labels, and next bus wait', () => {
  assert.equal(estimatePeakCrowdLabel(8).level, 'alta');
  assert.equal(estimatePeakCrowdLabel(11).level, 'media');
  assert.equal(estimatePeakCrowdLabel(23).level, 'baja');

  assert.equal(categoryLabel('alimentadora'), 'Alimentadora');
  assert.equal(categoryLabel('troncal'), 'Troncal');
  assert.equal(categoryLabel('aeropuerto'), 'Aeropuerto');
  assert.equal(categoryLabel('suburbana'), 'Suburbana');

  const sampleTime = new Date('2026-12-15T08:03:00');
  assert.equal(getNextBusWaitEstimate(10, sampleTime), 7);
});
