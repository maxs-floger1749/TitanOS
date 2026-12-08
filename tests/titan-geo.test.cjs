const test = require('node:test');
const assert = require('node:assert/strict');
const { parseGeoJSON, project, MAX_FEATURES } = require('../js/titan-geo.js');

function collection(features) { return { type: 'FeatureCollection', features }; }
function point(id, longitude, latitude, properties = {}) {
  return { type: 'Feature', id, geometry: { type: 'Point', coordinates: [longitude, latitude] },
    properties: { source: 'user-import', observedAt: '2026-12-09T10:00:00Z', ...properties } };
}

test('parses valid point features with provenance and normalized metadata', () => {
  const [item] = parseGeoJSON(collection([point('a', 4.9, 52.3, { name: 'Sample', country: 'NL', confidence: 0.9 })]));
  assert.equal(item.longitude, 4.9);
  assert.equal(item.latitude, 52.3);
  assert.equal(item.source, 'user-import');
  assert.equal(item.observedAt, '2026-12-09T10:00:00.000Z');
  assert.equal(item.name, 'Sample');
  assert.equal(item.confidence, 0.9);
  assert.equal(Object.isFrozen(item), true);
});

test('rejects invalid collection shapes, non-point geometry, and out-of-range coordinates', () => {
  assert.throws(() => parseGeoJSON({ type: 'Feature', geometry: {} }), /FeatureCollection/);
  assert.throws(() => parseGeoJSON(collection([{ type: 'Feature', geometry: { type: 'LineString', coordinates: [] } }])), /Point/);
  assert.throws(() => parseGeoJSON(collection([point('bad', 181, 0)])), /диапазона/);
  assert.throws(() => parseGeoJSON(collection([point('bad', 0, NaN)])), /диапазона/);
});

test('requires source and observed timestamp and validates confidence', () => {
  assert.throws(() => parseGeoJSON(collection([point('a', 0, 0, { source: '' })])), /source/);
  assert.throws(() => parseGeoJSON(collection([point('a', 0, 0, { observedAt: 'sometime' })])), /observedAt/);
  assert.throws(() => parseGeoJSON(collection([point('a', 0, 0, { observedAt: '2026-12-09 10:00:00' })])), /observedAt/);\n  assert.throws(() => parseGeoJSON(collection([point('a', 0, 0, { observedAt: '2026-02-30T10:00:00Z' })])), /observedAt/);
  assert.throws(() => parseGeoJSON(collection([point('a', 0, 0, { confidence: 1.1 })])), /confidence/);
});

test('rejects duplicate IDs and oversized feature collections', () => {
  assert.throws(() => parseGeoJSON(collection([point('same', 0, 0), point('same', 1, 1)])), /Повторяется/);
  assert.equal(MAX_FEATURES, 2000);
  assert.throws(() => parseGeoJSON(collection(Array.from({ length: MAX_FEATURES + 1 }, (_, i) => point(String(i), 0, 0)))), /2000/);
});

test('projects geographic coordinates to a bounded equirectangular plot', () => {
  const result = project([{ longitude: -180, latitude: 90 }, { longitude: 180, latitude: -90 }, { longitude: 0, latitude: 0 }]);
  assert.deepEqual(result, [{ x: 28, y: 28 }, { x: 872, y: 392 }, { x: 450, y: 210 }]);\n  assert.throws(() => project([], 0, 420, 28), /Размеры/);\n  assert.throws(() => project([{ longitude: 181, latitude: 0 }]), /координаты/);
});
