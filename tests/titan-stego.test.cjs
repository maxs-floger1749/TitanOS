const test = require('node:test');
const assert = require('node:assert/strict');
const { embed, extract, capacityBytes, MAX_PAYLOAD_BYTES } = require('../js/titan-stego.js');

function carrier(pixelCount = 4096) {
  return new Uint8ClampedArray(pixelCount * 4).fill(128);
}

test('embeds and extracts bytes without changing alpha and verifies SHA-256', async () => {
  const pixels = carrier();
  const original = Uint8Array.from([0, 1, 2, 127, 128, 255, 42]);
  const encoded = await embed(pixels, original);
  assert.deepEqual(await extract(encoded), original);
  for (let i = 3; i < encoded.length; i += 4) assert.equal(encoded[i], 128);
});

test('rejects a carrier that is too small and oversized payloads', async () => {
  await assert.rejects(embed(carrier(20), new Uint8Array([1])), /capacity is insufficient/);
  await assert.rejects(embed(carrier(100000), new Uint8Array(MAX_PAYLOAD_BYTES + 1)), /8 MiB/);
  assert.ok(capacityBytes(carrier(4096).length) > 0);
});

test('detects missing marker and payload corruption', async () => {
  await assert.rejects(extract(carrier()), /marker not found/);
  const encoded = await embed(carrier(), Uint8Array.from([1, 2, 3, 4]));
  // Flip one embedded payload bit (header is 44 bytes = 352 RGB LSBs).
  const pixel = Math.floor((44 * 8) / 3) * 4;
  encoded[pixel] ^= 1;
  await assert.rejects(extract(encoded), /integrity check failed/);
});

test('validates input types and payload size', async () => {
  await assert.rejects(embed([], new Uint8Array()), /RGBA pixel data/);
  await assert.rejects(embed(carrier(), [1, 2]), /Payload must be bytes/);
});
