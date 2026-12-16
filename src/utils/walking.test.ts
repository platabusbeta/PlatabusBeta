import assert from 'node:assert/strict';
import test from 'node:test';
import { buildOrthogonalWalkFallback, translateOsrmSteps } from './walking.ts';

test('translateOsrmSteps converts OSRM maneuvers into Spanish street instructions', () => {
  const steps = translateOsrmSteps(
    [
      {
        distance: 140,
        name: 'Avenida Hidalgo',
        maneuver: { type: 'depart', bearing_after: 180 },
      },
      {
        distance: 85,
        name: 'Calle Tacuba',
        maneuver: { type: 'turn', modifier: 'left', bearing_after: 90 },
      },
      {
        distance: 0,
        name: '',
        maneuver: { type: 'arrive' },
      },
    ],
    'Plaza Bicentenario'
  );

  assert.equal(steps.length, 3);
  assert.ok(steps[0].instruction.includes('Avenida Hidalgo'));
  assert.equal(steps[0].distanceMeters, 140);
  assert.ok(steps[1].instruction.includes('a la izquierda'));
  assert.ok(steps[1].instruction.includes('Calle Tacuba'));
  assert.ok(steps[2].instruction.includes('Plaza Bicentenario'));
});

test('translateOsrmSteps merges consecutive segments on the same street', () => {
  const steps = translateOsrmSteps([
    {
      distance: 60,
      name: 'Boulevard López Mateos',
      maneuver: { type: 'depart', bearing_after: 90 },
    },
    {
      distance: 90,
      name: 'Boulevard López Mateos',
      maneuver: { type: 'continue', bearing_after: 90 },
    },
  ]);

  assert.equal(steps.length, 1);
  assert.equal(steps[0].distanceMeters, 150);
  assert.equal(steps[0].streetName, 'Boulevard López Mateos');
});

test('buildOrthogonalWalkFallback avoids crossing city blocks diagonally', () => {
  const from: [number, number] = [22.7735, -102.5738];
  const to: [number, number] = [22.7712, -102.5705];
  const result = buildOrthogonalWalkFallback(from, to, 'Parada Centro');

  assert.equal(result.streetSource, 'grid');
  assert.equal(result.path.length, 3, 'Should include an orthogonal street corner');
  assert.deepEqual(result.path[1], [to[0], from[1]]);
  assert.ok(result.steps.length >= 2);
  assert.ok(result.steps[0].instruction.includes('banqueta'));
  assert.ok(result.distanceMeters > 0);
});
