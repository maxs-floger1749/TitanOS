/* Auditable password-based encryption for the RSLN demo. */
(function (root) {
  'use strict';

  const FORMAT = 'RSLN-AES-256-GCM';
  const VERSION = 1;
  const ITERATIONS = 310000;
  const MAX_BYTES = 1024 * 1024;

  function requireCrypto() {
    if (!root.crypto || !root.crypto.subtle || !root.crypto.getRandomValues) {
      throw new Error('Web Crypto недоступен. Используйте HTTPS или localhost.');
    }
    return root.crypto;
  }

  function toBase64(bytes) {
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
      binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
    }
    return root.btoa(binary);
  }

  function fromBase64(value, maxLength) {
    if (typeof value !== 'string' || value.length > maxLength) {
      throw new Error('Некорректное поле контейнера.');
    }
    // Accept only canonical RFC 4648 Base64; reject whitespace, URL-safe
    // variants, missing padding and alternate encodings before parsing.
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)) {
      throw new Error('Некорректная кодировка Base64.');
    }
    let binary;
    try {
      binary = root.atob(value);
    } catch {
      throw new Error('Некорректная кодировка Base64.');
    }
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    if (toBase64(bytes) !== value) {
      throw new Error('Неканоническая кодировка Base64.');
    }
    return bytes;
  }

  async function deriveKey(passphrase, salt, usages) {
    const crypto = requireCrypto();
    if (typeof passphrase !== 'string' || passphrase.length < 12 || passphrase.length > 1024) {
      throw new Error('Парольная фраза должна содержать от 12 до 1024 символов.');
    }
    const passwordBytes = new TextEncoder().encode(passphrase);
    try {
      const material = await crypto.subtle.importKey(
        'raw', passwordBytes, 'PBKDF2', false, ['deriveKey']
      );
      return await crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
        material, { name: 'AES-GCM', length: 256 }, false, usages
      );
    } finally {
      passwordBytes.fill(0);
    }
  }

  async function encrypt(plaintext, passphrase) {
    const crypto = requireCrypto();
    if (typeof plaintext !== 'string') throw new TypeError('Текст должен быть строкой.');
    const data = new TextEncoder().encode(plaintext);
    if (data.length > MAX_BYTES) throw new RangeError('Текст превышает лимит 1 МБ.');
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveKey(passphrase, salt, ['encrypt']);
    const encrypted = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, tagLength: 128 }, key, data
    );
    return {
      format: FORMAT,
      version: VERSION,
      kdf: 'PBKDF2-SHA-256',
      iterations: ITERATIONS,
      salt: toBase64(salt),
      iv: toBase64(iv),
      ciphertext: toBase64(new Uint8Array(encrypted))
    };
  }

  async function decrypt(envelope, passphrase) {
    const crypto = requireCrypto();
    if (!envelope || envelope.format !== FORMAT || envelope.version !== VERSION ||
        envelope.kdf !== 'PBKDF2-SHA-256' || envelope.iterations !== ITERATIONS) {
      throw new Error('Неподдерживаемый формат контейнера.');
    }
    const salt = fromBase64(envelope.salt, 64);
    const iv = fromBase64(envelope.iv, 64);
    const ciphertext = fromBase64(envelope.ciphertext, 2 * MAX_BYTES);
    if (salt.length !== 16 || iv.length !== 12 || ciphertext.length < 16 ||
        ciphertext.length > MAX_BYTES + 16) {
      throw new Error('Повреждённые параметры контейнера.');
    }
    const key = await deriveKey(passphrase, salt, ['decrypt']);
    const plaintext = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv, tagLength: 128 }, key, ciphertext
    );
    return new TextDecoder('utf-8', { fatal: true }).decode(plaintext);
  }

  root.RSLNCrypto = Object.freeze({ encrypt, decrypt, format: FORMAT, version: VERSION });
})(typeof window !== 'undefined' ? window : globalThis);
