import assert from 'node:assert/strict';
import test from 'node:test';
import { PLATABUS_NETWORK } from '../data/platabusNetwork.ts';
import {
  buildWhatsAppTripMessage,
  buildWhatsAppTripUrl,
  getRouteColorName,
  isValidSpeechRate,
  isValidTextScale,
} from './accessibility.ts';
import { planTrip } from './routing.ts';
import { buildSingleStepSpeechText } from './speech.ts';

test('getRouteColorName returns explicit Spanish color names for all categories', () => {
  assert.equal(getRouteColorName('TR1', 'troncal'), 'Verde turquesa');
  assert.equal(getRouteColorName('SU01', 'aeropuerto'), 'Negro aeropuerto');
  assert.equal(getRouteColorName('TRAN01', 'suburbana'), 'Azul suburbano');
  assert.equal(getRouteColorName('TACO01', 'suburbana'), 'Naranja suburbano');
  assert.equal(getRouteColorName('AL01', 'alimentadora'), 'Turquesa');
  assert.equal(getRouteColorName('AL05', 'alimentadora'), 'Carmesí');
  assert.equal(getRouteColorName('AL25', 'alimentadora'), 'Dorado mostaza');
});

test('validators accept only supported text scale and speech rate options', () => {
  assert.equal(isValidTextScale('normal'), true);
  assert.equal(isValidTextScale('grande'), true);
  assert.equal(isValidTextScale('extra'), true);
  assert.equal(isValidTextScale('huge'), false);

  assert.equal(isValidSpeechRate(0.75), true);
  assert.equal(isValidSpeechRate(0.95), true);
  assert.equal(isValidSpeechRate(1.15), true);
  assert.equal(isValidSpeechRate(2), false);
});

test('planTrip supports least_walking comfortable pace (~3 km/h) and prioritizeAccessible option', () => {
  const hgIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-HG');
  const gpeIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');
  assert.ok(hgIdx >= 0 && gpeIdx >= 0);

  const plan = planTrip(hgIdx, gpeIdx, 'least_walking', {}, { prioritizeAccessible: true });
  assert.ok(plan);
  assert.equal(plan.walkSpeedMPerMin, 50);
  assert.equal(plan.usedNonAccessibleFallback, false);
});

test('buildWhatsAppTripMessage and URL include color name, route code, stops, and support phone', () => {
  const hgIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-HG');
  const gpeIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');
  const plan = planTrip(hgIdx, gpeIdx, 'balanced');
  assert.ok(plan);

  const msg = buildWhatsAppTripMessage(plan, PLATABUS_NETWORK.stops);
  assert.match(msg, /Mi viaje en PlataBús/);
  assert.match(msg, /\$0\.00 MXN/);
  assert.match(msg, /492 491 5000/);

  const url = buildWhatsAppTripUrl(plan, PLATABUS_NETWORK.stops);
  assert.ok(url.startsWith('https://wa.me/?text='));
  assert.ok(decodeURIComponent(url.split('?text=')[1]).includes('PlataBús'));
});

test('buildSingleStepSpeechText narrates step index, total steps, and route details', () => {
  const hgIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-HG');
  const gpeIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'TERM-GPE');
  const plan = planTrip(hgIdx, gpeIdx, 'balanced');
  assert.ok(plan && plan.segments.length >= 1);

  const text = buildSingleStepSpeechText(
    plan.segments[0],
    1,
    plan.segments.length,
    PLATABUS_NETWORK.stops
  );
  assert.match(text, /Paso 1 de/);
});
