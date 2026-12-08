const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
globalThis.crypto = webcrypto;
const { seal, open, ITERATIONS } = require('../js/titan-vault.js');

test('encrypts vault payload with PBKDF2 and AES-GCM and round-trips', async () => {
  const value = { entries: [{ label: 'test key', secret: 'private-material' }] };
  const sealed = await seal('a sufficiently long passphrase', value);
  assert.equal(sealed.kdf, 'PBKDF2-SHA-256');
  assert.equal(sealed.cipher, 'AES-256-GCM');
  assert.equal(sealed.iterations, ITERATIONS);
  assert.deepEqual(await open('a sufficiently long passphrase', sealed), value);
  assert.notEqual(sealed.ciphertext, Buffer.from(JSON.stringify(value)).toString('base64'));
});

test('rejects short passwords and wrong passwords or tampered ciphertext', async () => {
  await assert.rejects(seal('short', {}), /12 символов/);
  const sealed = await seal('another sufficiently long passphrase', { entries: [] });
  await assert.rejects(open('wrong sufficiently long passphrase', sealed), /неверная парольная фраза/);
  const tampered = { ...sealed, ciphertext: sealed.ciphertext.slice(0, -4) + 'AAAA' };
  await assert.rejects(open('another sufficiently long passphrase', tampered), /неверная парольная фраза/);
});
