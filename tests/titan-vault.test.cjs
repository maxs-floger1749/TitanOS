const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
globalThis.crypto = webcrypto;
const { seal, open, ITERATIONS, validateBackup, validateVaultData } = require('../js/titan-vault.js');

test('encrypts vault payload with PBKDF2 and AES-GCM and round-trips', async () => {
  const value = { entries: [{ id: 'a', label: 'test key', secret: 'private-material', createdAt: '2026-01-01T00:00:00.000Z' }] };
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
  await assert.rejects(open('another sufficiently long passphrase', tampered), /неверная парольная фраза|base64/);
});

test('validates versioned backup envelopes and preserves only encrypted vault bytes', async () => {
  const passphrase = 'backup test passphrase 2026';
  const data = { entries: [{ id: 'id-1', label: 'primary', secret: 'do-not-export-as-plaintext', createdAt: '2026-12-01T10:00:00.000Z' }] };
  const vault = await seal(passphrase, data);
  const backup = { format: 'titan-vault-backup', formatVersion: 1, exportedAt: '2026-12-09T10:00:00.000Z', vault };
  assert.deepEqual(validateBackup(backup).record, vault);
  assert.deepEqual(validateVaultData(await open(passphrase, backup.vault)), data);
  assert.equal(JSON.stringify(backup).includes('do-not-export-as-plaintext'), false);
  assert.throws(() => validateBackup({ ...backup, formatVersion: 2 }), /не поддерживаемая/);
  assert.throws(() => validateBackup({ ...backup, exportedAt: '2026-02-30T10:00:00.000Z' }), /не поддерживаемая/);
  assert.throws(() => validateBackup({ ...backup, exportedAt: '2026-12-09' }), /не поддерживаемая/);
  assert.throws(() => validateBackup({ ...backup, vault: { ...vault, iv: 'AA==' } }), /размер/);
});

test('rejects malformed or oversized vault entry collections', () => {
  assert.throws(() => validateVaultData({ entries: [{ id: 'x', label: 'x', secret: '', createdAt: '2026-01-01' }] }), /некорректную запись/);
  assert.throws(() => validateVaultData({ entries: Array.from({ length: 1001 }, (_, i) => ({ id: String(i), label: 'x', secret: 's', createdAt: '2026-01-01' })) }), /структура/);
});
