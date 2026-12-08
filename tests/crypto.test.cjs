const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');

globalThis.crypto = webcrypto;
require('../rsl-v6/js/core/crypto.js');

test('AES-GCM encrypt/decrypt round trip preserves Unicode text', async () => {
  const text = 'Секретное сообщение 🔐\nSecond line';
  const envelope = await globalThis.RSLNCrypto.encrypt(text, 'correct horse battery staple');
  assert.equal(envelope.format, 'RSLN-AES-256-GCM');
  assert.equal(await globalThis.RSLNCrypto.decrypt(envelope, 'correct horse battery staple'), text);
});

test('wrong passphrase is rejected by GCM authentication', async () => {
  const envelope = await globalThis.RSLNCrypto.encrypt('private', 'correct horse battery staple');
  await assert.rejects(() => globalThis.RSLNCrypto.decrypt(envelope, 'incorrect passphrase'));
});

test('tampered ciphertext is rejected', async () => {
  const envelope = await globalThis.RSLNCrypto.encrypt('private', 'correct horse battery staple');
  const bytes = Buffer.from(envelope.ciphertext, 'base64');
  bytes[0] ^= 1;
  envelope.ciphertext = bytes.toString('base64');
  await assert.rejects(() => globalThis.RSLNCrypto.decrypt(envelope, 'correct horse battery staple'));
});

test('invalid inputs and unsupported containers are rejected', async () => {
  await assert.rejects(() => globalThis.RSLNCrypto.encrypt('x', 'short'));
  await assert.rejects(() => globalThis.RSLNCrypto.encrypt('x'.repeat(1024 * 1024 + 1), 'correct horse battery staple'));
  await assert.rejects(() => globalThis.RSLNCrypto.decrypt({ format: 'other' }, 'correct horse battery staple'));
});

test('non-canonical and malformed Base64 container fields are rejected', async () => {
  const envelope = await globalThis.RSLNCrypto.encrypt('private', 'correct horse battery staple');
  for (const invalid of ['!!!!', 'AA=A', 'AA', 'AA==\\n', '____']) {
    await assert.rejects(
      () => globalThis.RSLNCrypto.decrypt({ ...envelope, salt: invalid }, 'correct horse battery staple')
    );
  }
  await assert.rejects(
    () => globalThis.RSLNCrypto.decrypt({ ...envelope, iv: 'A'.repeat(65) }, 'correct horse battery staple')
  );
});
