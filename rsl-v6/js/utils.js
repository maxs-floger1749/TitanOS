// Утилиты для RSLN v6.0
class UtilsModule {
  constructor() {
    this.cache = new Map();
    this.debounceTimers = new Map();
    this.throttleTimers = new Map();
    console.log('✅ Utils модуль инициализирован');
  }
  
  // === КРИПТОГРАФИЧЕСКИЕ УТИЛИТЫ ===
  arrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  }
  
  base64ToArrayBuffer(base64) {
    const binaryString = window.atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes.buffer;
  }
  
  generateUUID() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    if (!window.crypto || !window.crypto.getRandomValues) {
      throw new Error('Криптографический генератор случайных чисел недоступен.');
    }
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0'));
    return [hex.slice(0, 4).join(''), hex.slice(4, 6).join(''), hex.slice(6, 8).join(''), hex.slice(8, 10).join(''), hex.slice(10).join('')].join('-');
  }
  
  // === РАБОТА С ФАЙЛАМИ ===
  async readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = (e) => reject(new Error('Ошибка чтения файла'));
      reader.readAsText(file);
    });
  }
  
  async readFileAsArrayBuffer(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = (e) => reject(new Error('Ошибка чтения файла'));
      reader.readAsArrayBuffer(file);
    });
  }
  
  downloadFile(content, filename, type = 'text/plain') {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }
  
  // === ФОРМАТИРОВАНИЕ ===
  formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB', 'PB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  }
  
  formatDuration(ms) {
    if (ms < 1000) return ms.toFixed(0) + 'ms';
    const seconds = ms / 1000;
    if (seconds < 60) return seconds.toFixed(2) + 's';
    const minutes = seconds / 60;
    if (minutes < 60) return minutes.toFixed(1) + 'm';
    const hours = minutes / 60;
    if (hours < 24) return hours.toFixed(1) + 'h';
    const days = hours / 24;
    return days.toFixed(1) + 'd';
  }
  
  formatDate(date, format = 'medium') {
    const d = new Date(date);
    const formats = {
      short: { dateStyle: 'short', timeStyle: 'short' },
      medium: { dateStyle: 'medium', timeStyle: 'medium' },
      long: { dateStyle: 'long', timeStyle: 'long' },
      timestamp: {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit'
      }
    };
    const options = formats[format] || formats.medium;
    return d.toLocaleString(undefined, options);
  }
  
  // === ВАЛИДАЦИЯ ===
  validateEmail(email) {
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return regex.test(email);
  }
  
  validatePassword(password) {
    const minLength = 8;
    const hasUpperCase = /[A-Z]/.test(password);
    const hasLowerCase = /[a-z]/.test(password);
    const hasNumbers = /\d/.test(password);
    const hasSpecial = /[!@#$%^&*(),.?":{}|<>]/.test(password);
    
    return {
      isValid: password.length >= minLength && hasUpperCase && hasLowerCase && hasNumbers,
      length: password.length >= minLength,
      uppercase: hasUpperCase,
      lowercase: hasLowerCase,
      numbers: hasNumbers,
      special: hasSpecial,
      score: this.calculatePasswordScore(password)
    };
  }
  
  calculatePasswordScore(password) {
    let score = 0;
    
    // Длина
    if (password.length >= 12) score += 30;
    else if (password.length >= 8) score += 20;
    else score += 10;
    
    // Разнообразие символов
    const hasLower = /[a-z]/.test(password);
    const hasUpper = /[A-Z]/.test(password);
    const hasNumbers = /\d/.test(password);
    const hasSpecial = /[^a-zA-Z0-9]/.test(password);
    
    let diversity = 0;
    if (hasLower) diversity++;
    if (hasUpper) diversity++;
    if (hasNumbers) diversity++;
    if (hasSpecial) diversity++;
    
    score += diversity * 15;
    
    // Отсутствие последовательностей
    if (!this.hasSequences(password)) score += 10;
    
    return Math.min(100, score);
  }
  
  hasSequences(str) {
    const sequences = [
      '123', '234', '345', '456', '567', '678', '789',
      'abc', 'bcd', 'cde', 'def', 'efg', 'fgh', 'ghi',
      'qwe', 'wer', 'ert', 'rty', 'tyu', 'yui', 'uio'
    ];
    const lowerStr = str.toLowerCase();
    return sequences.some(seq => lowerStr.includes(seq));
  }
  
  // === ГЕНЕРАЦИЯ ===
  generateRandomString(length = 32) {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    if (!Number.isSafeInteger(length) || length < 0 || length > 65536) {
      throw new RangeError('Длина строки должна быть от 0 до 65536.');
    }
    if (!window.crypto || !window.crypto.getRandomValues) {
      throw new Error('Криптографический генератор случайных чисел недоступен.');
    }
    const cutoff = Math.floor(256 / chars.length) * chars.length;
    let result = '';
    while (result.length < length) {
      const bytes = new Uint8Array(Math.min(65536, Math.max(32, (length - result.length) * 2)));
      window.crypto.getRandomValues(bytes);
      for (const byte of bytes) {
        if (byte < cutoff) result += chars[byte % chars.length];
        if (result.length === length) break;
      }
    }
    return result;
  }
  
  generateRandomNumber(min, max) {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || max < min) {
      throw new RangeError('Ожидаются целые границы диапазона min <= max.');
    }
    const range = max - min + 1;
    if (range > 0x100000000) throw new RangeError('Диапазон слишком велик.');
    if (!window.crypto || !window.crypto.getRandomValues) {
      throw new Error('Криптографический генератор случайных чисел недоступен.');
    }
    const limit = Math.floor(0x100000000 / range) * range;
    const sample = new Uint32Array(1);
    do { window.crypto.getRandomValues(sample); } while (sample[0] >= limit);
    return min + (sample[0] % range);
  }
  
  // === АНИМАЦИИ ===
  fadeIn(element, duration = 300) {
    element.style.opacity = 0;
    element.style.display = 'block';
    let start = null;
    
    const animate = (timestamp) => {
      if (!start) start = timestamp;
      const progress = timestamp - start;
      const opacity = Math.min(progress / duration, 1);
      element.style.opacity = opacity;
      if (progress < duration) {
        requestAnimationFrame(animate);
      }
    };
    
    requestAnimationFrame(animate);
  }
  
  fadeOut(element, duration = 300) {
    let start = null;
    const initialOpacity = parseFloat(element.style.opacity) || 1;
    
    const animate = (timestamp) => {
      if (!start) start = timestamp;
      const progress = timestamp - start;
      const opacity = Math.max(initialOpacity - (progress / duration), 0);
      element.style.opacity = opacity;
      if (progress < duration) {
        requestAnimationFrame(animate);
      } else {
        element.style.display = 'none';
      }
    };
    
    requestAnimationFrame(animate);
  }
  
  // === СОБЫТИЯ ===
  on(element, event, handler, options = {}) {
    element.addEventListener(event, handler, options);
    return () => element.removeEventListener(event, handler, options);
  }
  
  once(element, event, handler) {
    const onceHandler = (...args) => {
      handler(...args);
      element.removeEventListener(event, onceHandler);
    };
    element.addEventListener(event, onceHandler);
  }
  
  // === УТИЛИТЫ ДЛЯ ОТЛАДКИ ===
  debugLog(...args) {
    if (window.__RSLN_DEBUG__ === true) {
      console.log('[DEBUG]', ...args);
    }
  }
  
  measureExecutionTime(fn, label = 'Function') {
    const start = performance.now();
    const result = fn();
    const end = performance.now();
    console.log(`${label} выполнена за ${(end - start).toFixed(2)}ms`);
    return result;
  }
  
  async measureAsyncExecutionTime(asyncFn, label = 'Async Function') {
    const start = performance.now();
    const result = await asyncFn();
    const end = performance.now();
    console.log(`${label} выполнена за ${(end - start).toFixed(2)}ms`);
    return result;
  }
  
  // === СИСТЕМНЫЕ УТИЛИТЫ ===
  sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
  
  retry(fn, maxAttempts = 3, delay = 1000) {
    return async (...args) => {
      let lastError;
      for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        try {
          return await fn(...args);
        } catch (error) {
          lastError = error;
          console.warn(`Попытка ${attempt} не удалась:`, error.message);
          if (attempt < maxAttempts) {
            await this.sleep(delay * attempt);
          }
        }
      }
      throw lastError;
    };
  }
  
  memoize(fn) {
    const cache = new Map();
    return (...args) => {
      const key = JSON.stringify(args);
      if (cache.has(key)) {
        return cache.get(key);
      }
      const result = fn(...args);
      cache.set(key, result);
      return result;
    };
  }
}

// Инициализация модуля
window.utils = new UtilsModule();