import assert from 'node:assert/strict';
import test from 'node:test';
import { ROUTE_CATALOG } from '../data/platabusNetwork.ts';
import {
  FLEET_UNIT_GUIDE,
  MAX_AFFECTED_ROUTES,
  filterCatalogRoutes,
  selectRoutesByPreset,
  toggleRouteSelection,
} from './routeSelection.ts';

test('supports selecting all 30 official routes including SU01, TRAN01, and TACO01 for service announcements', () => {
  assert.ok(MAX_AFFECTED_ROUTES >= ROUTE_CATALOG.length);

  const allSelected = selectRoutesByPreset('all', ROUTE_CATALOG);
  assert.equal(allSelected.length, 30);
  assert.ok(allSelected.includes('TR1'));
  assert.ok(allSelected.includes('TR2'));
  assert.ok(allSelected.includes('AL01'));
  assert.ok(allSelected.includes('AL25'));
  assert.ok(allSelected.includes('SU01'));
  assert.ok(allSelected.includes('TRAN01'));
  assert.ok(allSelected.includes('TACO01'));

  const troncales = selectRoutesByPreset('troncal', ROUTE_CATALOG);
  assert.deepEqual(troncales, ['TR1', 'TR2']);

  const alimentadoras = selectRoutesByPreset('alimentadora', ROUTE_CATALOG);
  assert.equal(alimentadoras.length, 25);

  const aeropuerto = selectRoutesByPreset('aeropuerto', ROUTE_CATALOG);
  assert.deepEqual(aeropuerto, ['SU01']);

  const suburbanas = selectRoutesByPreset('suburbana', ROUTE_CATALOG);
  assert.deepEqual(suburbanas, ['TACO01', 'TRAN01']);

  const auxiliares = selectRoutesByPreset('auxiliares', ROUTE_CATALOG);
  assert.deepEqual(auxiliares, ['AL01', 'AL02']);

  assert.deepEqual(selectRoutesByPreset('clear', ROUTE_CATALOG), []);
});

test('toggles and filters routes by code, colonia, and category', () => {
  const afterAdd = toggleRouteSelection(['TR1'], 'AL11');
  assert.deepEqual(afterAdd, ['TR1', 'AL11']);

  const afterRemove = toggleRouteSelection(afterAdd, 'TR1');
  assert.deepEqual(afterRemove, ['AL11']);

  const guadalupeRoutes = filterCatalogRoutes(ROUTE_CATALOG, 'Bugambilias', 'alimentadora');
  assert.ok(guadalupeRoutes.some((r) => r.code === 'AL15'));
  assert.ok(guadalupeRoutes.some((r) => r.code === 'AL16'));
});

test('defines all 5 real fleet identification guides with valid local image paths', () => {
  assert.equal(FLEET_UNIT_GUIDE.length, 5);
  const ids = FLEET_UNIT_GUIDE.map((u) => u.id);
  assert.deepEqual(ids, ['troncal', 'alimentadora', 'centro', 'aeropuerto', 'suburbana']);
  const aeropuertoGuide = FLEET_UNIT_GUIDE.find((u) => u.id === 'aeropuerto')!;
  assert.equal(aeropuertoGuide.colorHex, '#111827');
  const suburbanaGuide = FLEET_UNIT_GUIDE.find((u) => u.id === 'suburbana')!;
  assert.equal(suburbanaGuide.colorHex, '#2563EB');
  for (const unit of FLEET_UNIT_GUIDE) {
    assert.ok(unit.imageUrl.startsWith('/assets/aistudio/image'));
    assert.ok(unit.imageUrl.endsWith('.png'));
    assert.ok(unit.visualCues.length >= 2);
  }
});
