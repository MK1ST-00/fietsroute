import { test } from 'node:test';
import assert from 'node:assert/strict';
import { haversine, bearing, polylineLength, distanceToPolyline, straightRuns, offset } from '../js/core/geo.js';

const near = (actual, expected, tol, msg) =>
  assert.ok(Math.abs(actual - expected) <= tol, `${msg ?? ''} expected ${expected}±${tol}, got ${actual}`);

test('haversine: 0,01 graad lengte op 52N is ~684 m', () => {
  near(haversine({ lat: 52, lon: 5 }, { lat: 52, lon: 5.01 }), 684, 2);
});

test('bearing: noord is 0, oost is 90', () => {
  near(bearing({ lat: 52, lon: 5 }, { lat: 53, lon: 5 }), 0, 0.5);
  near(bearing({ lat: 52, lon: 5 }, { lat: 52, lon: 5.01 }), 90, 0.5);
});

test('polylineLength is de som van de stukken', () => {
  const p = [{ lat: 52, lon: 5 }, { lat: 52, lon: 5.01 }, { lat: 52.01, lon: 5.01 }];
  near(polylineLength(p), haversine(p[0], p[1]) + haversine(p[1], p[2]), 0.001);
});

test('distanceToPolyline: punt 100 m naast het midden van een lijn van 1 km', () => {
  const a = { lat: 52, lon: 5 };
  const b = offset(a, 90, 1000);
  const p = offset(offset(a, 90, 500), 0, 100);
  const r = distanceToPolyline(p, [a, b]);
  near(r.distance, 100, 1);
  near(r.along, 500, 2);
});

test('straightRuns: L-vorm geeft twee rechte stukken', () => {
  const a = { lat: 52, lon: 5 };
  const pts = [a];
  for (let i = 1; i <= 10; i++) pts.push(offset(a, 90, i * 100));
  const corner = pts[pts.length - 1];
  for (let i = 1; i <= 5; i++) pts.push(offset(corner, 0, i * 100));
  const runs = straightRuns(pts, 20);
  assert.equal(runs.length, 2);
  near(runs[0], 1000, 5);
  near(runs[1], 500, 5);
});
