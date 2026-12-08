(function (root) {
  'use strict';
  const DB_NAME = 'titan-local-vault';
  const STORE = 'vault';
  const RECORD_ID = 'primary';
  const ITERATIONS = 310000;
  const MAX_BACKUP_BYTES = 16 * 1024 * 1024;
  const MAX_ENTRIES = 1000;
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let unlocked = null;

  function cryptoApi() {
    const api = root.crypto || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
    if (!api || !api.subtle || !api.getRandomValues) throw new Error('Web Crypto недоступен. Используйте защищённый контекст HTTPS или localhost.');
    return api;
  }
  function randomBytes(length) { return cryptoApi().getRandomValues(new Uint8Array(length)); }
  function toBase64(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }
  function fromBase64(value) {
    if (typeof value !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) throw new Error('Некорректное base64-поле резервной копии.');
    const binary = atob(value);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    if (toBase64(bytes) !== value) throw new Error('Неканоническое base64-поле резервной копии.');
    return bytes;
  }
  async function derive(passphrase, salt) {
    const material = await cryptoApi().subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
    return cryptoApi().subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  async function seal(passphrase, value, salt = randomBytes(16)) {
    if (typeof passphrase !== 'string' || passphrase.length < 12) throw new Error('Парольная фраза должна содержать не менее 12 символов.');
    const iv = randomBytes(12);
    const key = await derive(passphrase, salt);
    const ciphertext = await cryptoApi().subtle.encrypt({ name: 'AES-GCM', iv }, key, encoder.encode(JSON.stringify(value)));
    return { version: 1, kdf: 'PBKDF2-SHA-256', iterations: ITERATIONS, cipher: 'AES-256-GCM', salt: toBase64(salt), iv: toBase64(iv), ciphertext: toBase64(new Uint8Array(ciphertext)) };
  }
  function validateRecord(record) {
    if (!record || typeof record !== 'object' || Array.isArray(record) || record.version !== 1 || record.kdf !== 'PBKDF2-SHA-256' || record.cipher !== 'AES-256-GCM' || record.iterations !== ITERATIONS) throw new Error('Неподдерживаемый формат хранилища.');
    const salt = fromBase64(record.salt), iv = fromBase64(record.iv), ciphertext = fromBase64(record.ciphertext);
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16 || ciphertext.length > MAX_BACKUP_BYTES) throw new Error('Некорректный размер криптографических полей.');
    return { salt, iv, ciphertext };
  }
  async function open(passphrase, record) {
    const fields = validateRecord(record);
    const key = await derive(passphrase, fields.salt);
    try {
      const plaintext = await cryptoApi().subtle.decrypt({ name: 'AES-GCM', iv: fields.iv }, key, fields.ciphertext);
      return JSON.parse(decoder.decode(plaintext));
    } catch (_) { throw new Error('Не удалось открыть хранилище: неверная парольная фраза или повреждённые данные.'); }
  }
  function validUtcTimestamp(value) {
    if (typeof value !== 'string') return false;
    const match = /^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2}):(\\d{2})(?:\\.(\\d{1,3}))?Z$/.exec(value);
    if (!match) return false;
    const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
    const millis = Number((match[7] || '').padEnd(3, '0') || 0);
    const date = new Date(0);
    date.setUTCFullYear(year, month - 1, day);
    date.setUTCHours(hour, minute, second, millis);
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day &&
      date.getUTCHours() === hour && date.getUTCMinutes() === minute && date.getUTCSeconds() === second && date.getUTCMilliseconds() === millis;
  }
  function validateBackup(backup) {
    if (!backup || typeof backup !== 'object' || Array.isArray(backup) || backup.format !== 'titan-vault-backup' || backup.formatVersion !== 1 || !validUtcTimestamp(backup.exportedAt)) throw new Error('Это не поддерживаемая резервная копия Titan Vault.');
    const record = backup.vault;
    const fields = validateRecord(record);
    if (encoder.encode(JSON.stringify(backup)).length > MAX_BACKUP_BYTES + 4096) throw new Error('Файл резервной копии слишком велик.');
    return { record, fields };
  }
  function validateVaultData(data) {
    if (!data || typeof data !== 'object' || !Array.isArray(data.entries) || data.entries.length > MAX_ENTRIES) throw new Error('Некорректная структура содержимого хранилища.');
    const ids = new Set();
    for (const entry of data.entries) {
      if (!entry || typeof entry !== 'object' || typeof entry.id !== 'string' || !entry.id || ids.has(entry.id) ||
          typeof entry.label !== 'string' || !entry.label.trim() || entry.label.length > 80 ||
          typeof entry.secret !== 'string' || !entry.secret.length || entry.secret.length > 16384 ||
          typeof entry.createdAt !== 'string' || !Number.isFinite(Date.parse(entry.createdAt))) {
        throw new Error('Резервная копия содержит некорректную запись.');
      }
      ids.add(entry.id);
    }
    return data;
  }
  function database() {
    if (!root.indexedDB) return Promise.reject(new Error('IndexedDB недоступен в этом браузере.'));
    return new Promise((resolve, reject) => {
      const request = root.indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Не удалось открыть IndexedDB.'));
    });
  }
  async function readRecord() {
    const db = await database();
    try { return await new Promise((resolve, reject) => { const tx = db.transaction(STORE, 'readonly'); const req = tx.objectStore(STORE).get(RECORD_ID); req.onsuccess = () => resolve(req.result || null); req.onerror = () => reject(req.error); }); }
    finally { db.close(); }
  }
  async function writeRecord(record) {
    const db = await database();
    try { await new Promise((resolve, reject) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put({ ...record, id: RECORD_ID }); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); tx.onabort = () => reject(tx.error || new Error('Запись отменена.')); }); }
    finally { db.close(); }
  }
  async function hasVault() { return Boolean(await readRecord()); }
  async function create(passphrase) {
    if (await hasVault()) throw new Error('Хранилище уже существует. Разблокируйте его.');
    const data = { entries: [] };
    const record = await seal(passphrase, data);
    await writeRecord(record);
    unlocked = { passphrase, data };
    return true;
  }
  async function unlock(passphrase) {
    const record = await readRecord();
    if (!record) throw new Error('Хранилище ещё не создано.');
    const data = validateVaultData(await open(passphrase, record));
    unlocked = { passphrase, data };
    return list();
  }
  async function exportBackup() {
    const record = await readRecord();
    if (!record) throw new Error('Хранилище ещё не создано.');
    validateRecord(record);
    return { format: 'titan-vault-backup', formatVersion: 1, exportedAt: new Date().toISOString(), vault: { version: record.version, kdf: record.kdf, iterations: record.iterations, cipher: record.cipher, salt: record.salt, iv: record.iv, ciphertext: record.ciphertext } };
  }
  async function importBackup(passphrase, backup, replaceExisting = false) {
    const validated = validateBackup(backup);
    if (typeof passphrase !== 'string' || passphrase.length < 12) throw new Error('Парольная фраза должна содержать не менее 12 символов.');
    const data = validateVaultData(await open(passphrase, validated.record));
    if (await hasVault() && replaceExisting !== true) throw new Error('Хранилище уже существует. Подтвердите замену отдельно.');
    await writeRecord(validated.record);
    unlocked = { passphrase, data };
    return list();
  }
  function requireUnlocked() { if (!unlocked) throw new Error('Сначала разблокируйте хранилище.'); }
  async function persist() { const record = await seal(unlocked.passphrase, unlocked.data); await writeRecord(record); }
  async function put(label, secret) {
    requireUnlocked();
    if (typeof label !== 'string' || !label.trim() || label.length > 80) throw new Error('Название должно содержать от 1 до 80 символов.');
    if (typeof secret !== 'string' || !secret.length || secret.length > 16384) throw new Error('Секрет должен содержать от 1 до 16384 символов.');
    if (unlocked.data.entries.length >= MAX_ENTRIES) throw new Error('Достигнут лимит записей хранилища.');
    const id = toBase64(randomBytes(12));
    unlocked.data.entries.push({ id, label: label.trim(), secret, createdAt: new Date().toISOString() });
    await persist();
    return id;
  }
  function list() { requireUnlocked(); return unlocked.data.entries.map(({ id, label, createdAt }) => ({ id, label, createdAt })); }
  function get(id) { requireUnlocked(); const item = unlocked.data.entries.find(entry => entry.id === id); if (!item) throw new Error('Запись не найдена.'); return item.secret; }
  async function remove(id) { requireUnlocked(); const before = unlocked.data.entries.length; unlocked.data.entries = unlocked.data.entries.filter(entry => entry.id !== id); if (before === unlocked.data.entries.length) return false; await persist(); return true; }
  function lock() { unlocked = null; }
  root.TitanVault = Object.freeze({ create, unlock, put, list, get, remove, lock, seal, open, validateBackup, validateVaultData, hasVault, exportBackup, importBackup, ITERATIONS });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TitanVault;
})(typeof window !== 'undefined' ? window : globalThis);
