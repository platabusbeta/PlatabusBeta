import assert from 'node:assert/strict';
import test from 'node:test';
import { ROUTE_CATALOG } from '../data/platabusNetwork.ts';
import { SuggestionRecord } from '../types/transit.ts';
import {
  ANNOUNCEMENT_TEMPLATES,
  buildBulkPresetEntries,
  filterAdminSuggestions,
  formatLocalDateKey,
  suggestionToAnnouncementDraft,
} from './adminHelpers.ts';

test('buildBulkPresetEntries applies pico, valle, and normal_base cleanly to all 30 routes', () => {
  const pico = buildBulkPresetEntries('pico', ROUTE_CATALOG, {});
  assert.equal(pico.length, 30);
  const tr1Pico = pico.find((e) => e.routeCode === 'TR1');
  const al11Pico = pico.find((e) => e.routeCode === 'AL11');
  const su01Pico = pico.find((e) => e.routeCode === 'SU01');
  assert.equal(tr1Pico?.frequencyMinutes, 6);
  assert.equal(al11Pico?.frequencyMinutes, 10);
  assert.equal(su01Pico?.frequencyMinutes, 30);

  const valle = buildBulkPresetEntries('valle', ROUTE_CATALOG, {});
  assert.equal(valle.find((e) => e.routeCode === 'TR2')?.frequencyMinutes, 12);
  assert.equal(valle.find((e) => e.routeCode === 'AL05')?.frequencyMinutes, 20);
  assert.equal(valle.find((e) => e.routeCode === 'SU01')?.frequencyMinutes, 45);

  const base = buildBulkPresetEntries('normal_base', ROUTE_CATALOG, {});
  const tr1Base = ROUTE_CATALOG.find((r) => r.code === 'TR1')!;
  assert.equal(base.find((e) => e.routeCode === 'TR1')?.frequencyMinutes, tr1Base.defaultFrequencyMin);
});

test('ANNOUNCEMENT_TEMPLATES includes multi-route and all-30-route notice templates', () => {
  assert.ok(ANNOUNCEMENT_TEMPLATES.length >= 4);
  const allNet = ANNOUNCEMENT_TEMPLATES.find((t) => t.id === 'red_completa_info');
  assert.ok(allNet);
  assert.equal(allNet.routes.length, 30);
  assert.ok(allNet.routes.includes('SU01'));
  assert.ok(allNet.routes.includes('TRAN01'));
  assert.ok(allNet.routes.includes('TACO01'));
});

test('filterAdminSuggestions and suggestionToAnnouncementDraft work deterministically', () => {
  const items: SuggestionRecord[] = [
    {
      id: 's1',
      title: 'Retraso en AL11 Siglo XXI',
      category: 'rutas',
      message: 'Falta unidad por la mañana en la colonia.',
      authorName: 'Villas de Guadalupe',
      status: 'pendiente',
      adminNote: '',
      createdAt: '2026-12-17T00:00:00.000Z',
      updatedAt: '2026-12-17T00:00:00.000Z',
    },
    {
      id: 's2',
      title: 'Mejor contraste de texto',
      category: 'mapa',
      message: 'Se ve muy bien el modo oscuro.',
      authorName: 'Centro',
      status: 'implementada',
      adminNote: 'Aplicado',
      createdAt: '2026-12-16T00:00:00.000Z',
      updatedAt: '2026-12-16T00:00:00.000Z',
    },
  ];

  assert.equal(filterAdminSuggestions(items, 'pendiente', 'todas', '').length, 1);
  assert.equal(filterAdminSuggestions(items, 'todas', 'mapa', 'oscuro').length, 1);
  assert.equal(filterAdminSuggestions(items, 'todas', 'todas', 'siglo').length, 1);

  const draft = suggestionToAnnouncementDraft(items[0]);
  assert.equal(draft.title, 'Retraso en AL11 Siglo XXI');
  assert.equal(draft.severity, 'demora');
  assert.equal(draft.colonia, 'Villas de Guadalupe');
});

test('formatLocalDateKey produces zero-padded YYYY-MM-DD local dates', () => {
  const sample = new Date(2026, 0, 5, 14, 30, 0);
  assert.equal(formatLocalDateKey(sample), '2026-01-05');
  assert.match(formatLocalDateKey(new Date()), /^\d{4}-\d{2}-\d{2}$/);
});

