const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { webcrypto } = require('node:crypto');

const context = {
  window: { crypto: webcrypto, __RSLN_DEBUG__: false },
  console: { log() {}, warn() {} },
  Map,
  Uint8Array,
  Uint32Array,
  Array,
  Math,
  Number,
  String,
  Date,
  Blob,
  URL,
  FileReader: class {},
  document: { createElement() { return {}; } },
  setTimeout,
  requestAnimationFrame() {}
};
vm.runInNewContext(fs.readFileSync('rsl-v6/js/utils.js', 'utf8'), context);
const utils = context.window.utils;

test('UUIDs use the standard version 4 shape', () => {
  assert.match(utils.generateUUID(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('random strings have requested length and alphabet', () => {
  const value = utils.generateRandomString(256);
  assert.equal(value.length, 256);
  assert.match(value, /^[A-Za-z0-9]+$/);
});

test('random integers stay within inclusive bounds', () => {
  for (let i = 0; i < 500; i++) {
    const value = utils.generateRandomNumber(-3, 5);
    assert.ok(value >= -3 && value <= 5 && Number.isInteger(value));
  }
});

test('invalid random ranges are rejected', () => {
  assert.throws(() => utils.generateRandomNumber(5, 4), error => error && error.name === 'RangeError');
  assert.throws(() => utils.generateRandomString(-1), error => error && error.name === 'RangeError');
});

test('debug logger is safe in a browser without process.env', () => {
  assert.doesNotThrow(() => utils.debugLog('test'));
});
