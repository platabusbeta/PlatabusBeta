import assert from 'node:assert/strict';
import test from 'node:test';
import { PLATABUS_NETWORK, ROUTE_BY_CODE } from '../data/platabusNetwork.ts';
import { COLONIAS_DIRECTORY } from '../data/colonias.ts';
import { planTrip } from './routing.ts';
import {
  buildAnnouncementsSpeechText,
  buildColoniaSpeechText,
  buildRouteSpeechText,
  buildTripSpeechText,
} from './speech.ts';

test('buildTripSpeechText narrates route codes, colors, stops, and walking streets in Spanish', () => {
  const bufaIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'EX-01');
  const admvaIdx = PLATABUS_NETWORK.stops.findIndex((s) => s.code === 'PR-0297');
  const plan = planTrip(bufaIdx, admvaIdx, 'balanced');
  assert.ok(plan);

  const text = buildTripSpeechText(plan, PLATABUS_NETWORK.stops, {});
  assert.ok(text.includes('Ruta calculada'));
  assert.ok(text.includes('Paso 1'));
  assert.ok(text.includes('gratuito'));
});

test('buildColoniaSpeechText describes nearest stop, routes, and frequencies', () => {
  const col = COLONIAS_DIRECTORY.find((c) => c.id === 'centro-zacatecas')!;
  const text = buildColoniaSpeechText(
    col,
    'PLAZA BICENTENARIO',
    120,
    {},
    ROUTE_BY_CODE
  );
  assert.ok(text.includes('Centro Histórico'));
  assert.ok(text.includes('PLAZA BICENTENARIO'));
  assert.ok(text.includes('120 metros'));
});

test('buildRouteSpeechText and buildAnnouncementsSpeechText produce clear audio scripts', () => {
  const tr1Text = buildRouteSpeechText(ROUTE_BY_CODE['TR1']);
  assert.ok(tr1Text.includes('T R 1'));
  assert.ok(tr1Text.includes('verde troncal'));

  const su01Text = buildRouteSpeechText(ROUTE_BY_CODE['SU01']);
  assert.ok(su01Text.includes('S U 1'));
  assert.ok(su01Text.includes('negro de aeropuerto'));

  const su02Text = buildRouteSpeechText(ROUTE_BY_CODE['SU02']);
  assert.ok(su02Text.includes('S U 2'));
  assert.ok(su02Text.includes('azul suburbano'));

  const su03Text = buildRouteSpeechText(ROUTE_BY_CODE['SU03']);
  assert.ok(su03Text.includes('S U 3'));
  assert.ok(su03Text.includes('morado suburbano'));

  const emptyAlertsText = buildAnnouncementsSpeechText([]);
  assert.ok(emptyAlertsText.includes('normalidad'));

  const activeAlertsText = buildAnnouncementsSpeechText([
    {
      id: 'a1',
      title: 'Obra en Tres Cruces',
      message: 'Circulación lenta por mantenimiento.',
      severity: 'demora',
      affectedRoutes: ['TR1'],
      waitMinutes: 15,
      colonia: 'Tres Cruces',
      active: true,
      createdByUid: 'admin',
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    },
  ]);
  assert.ok(activeAlertsText.includes('Obra en Tres Cruces'));
  assert.ok(activeAlertsText.includes('15 minutos'));
});
