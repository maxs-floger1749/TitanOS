(function (root) {
  'use strict';
  const DB_NAME = 'titan-local-vault';
  const STORE = 'vault';
  const RECORD_ID = 'primary';
  const ITERATIONS = 310000;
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
    const binary = atob(value);
    return Uint8Array.from(binary, char => char.charCodeAt(0));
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
  async function open(passphrase, record) {
    if (!record || record.version !== 1 || record.kdf !== 'PBKDF2-SHA-256' || record.cipher !== 'AES-256-GCM' || record.iterations !== ITERATIONS) throw new Error('Неподдерживаемый формат хранилища.');
    const key = await derive(passphrase, fromBase64(record.salt));
    try {
      const plaintext = await cryptoApi().subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(record.iv) }, key, fromBase64(record.ciphertext));
      return JSON.parse(decoder.decode(plaintext));
    } catch (_) { throw new Error('Не удалось открыть хранилище: неверная парольная фраза или повреждённые данные.'); }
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
  async function create(passphrase) {
    const existing = await readRecord();
    if (existing) throw new Error('Хранилище уже существует. Разблокируйте его.');
    const data = { entries: [] };
    const record = await seal(passphrase, data);
    await writeRecord(record);
    unlocked = { passphrase, data };
    return true;
  }
  async function unlock(passphrase) {
    const record = await readRecord();
    if (!record) throw new Error('Хранилище ещё не создано.');
    const data = await open(passphrase, record);
    if (!data || !Array.isArray(data.entries)) throw new Error('Структура хранилища повреждена.');
    unlocked = { passphrase, data };
    return list();
  }
  function requireUnlocked() { if (!unlocked) throw new Error('Сначала разблокируйте хранилище.'); }
  async function persist() { const record = await seal(unlocked.passphrase, unlocked.data); await writeRecord(record); }
  async function put(label, secret) {
    requireUnlocked();
    if (typeof label !== 'string' || !label.trim() || label.length > 80) throw new Error('Название должно содержать от 1 до 80 символов.');
    if (typeof secret !== 'string' || !secret.length || secret.length > 16384) throw new Error('Секрет должен содержать от 1 до 16384 символов.');
    const id = toBase64(randomBytes(12));
    unlocked.data.entries.push({ id, label: label.trim(), secret, createdAt: new Date().toISOString() });
    await persist();
    return id;
  }
  function list() { requireUnlocked(); return unlocked.data.entries.map(({ id, label, createdAt }) => ({ id, label, createdAt })); }
  function get(id) { requireUnlocked(); const item = unlocked.data.entries.find(entry => entry.id === id); if (!item) throw new Error('Запись не найдена.'); return item.secret; }
  async function remove(id) { requireUnlocked(); const before = unlocked.data.entries.length; unlocked.data.entries = unlocked.data.entries.filter(entry => entry.id !== id); if (before === unlocked.data.entries.length) return false; await persist(); return true; }
  function lock() { unlocked = null; }
  root.TitanVault = Object.freeze({ create, unlock, put, list, get, remove, lock, seal, open, ITERATIONS });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TitanVault;
})(typeof window !== 'undefined' ? window : globalThis);
