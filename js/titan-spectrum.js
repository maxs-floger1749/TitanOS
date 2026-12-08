(function (root) {
  'use strict';

  function parseNumericSamples(text) {
    if (typeof text !== 'string') throw new TypeError('Input must be text');
    const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
    const values = [];
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index].trim();
      if (!line || line.startsWith('#')) continue;
      const fields = line.split(/[;,\t]/);
      if (fields.length !== 1) throw new Error('Use a single numeric value per line; multi-column CSV is ambiguous');
      const value = Number(fields[0].trim());
      if (!Number.isFinite(value)) {
        if (values.length === 0 && index === lines.findIndex(item => item.trim() && !item.trim().startsWith('#'))) continue;
        throw new Error('Invalid numeric sample on line ' + (index + 1));
      }
      values.push(value);
      if (values.length > 4096) throw new RangeError('Maximum supported sample count is 4096');
    }
    if (values.length < 8) throw new RangeError('At least 8 numeric samples are required');
    return values;
  }

  function analyze(samples, sampleRate) {
    if (!Array.isArray(samples) && !ArrayBuffer.isView(samples)) throw new TypeError('Samples must be an array');
    if (samples.length < 8 || samples.length > 4096) throw new RangeError('Sample count must be between 8 and 4096');
    const rate = Number(sampleRate);
    if (!Number.isFinite(rate) || rate <= 0) throw new RangeError('Sample rate must be a positive finite number');
    const values = Array.from(samples, Number);
    if (values.some(value => !Number.isFinite(value))) throw new TypeError('Samples must contain only finite numbers');

    const n = values.length;
    const window = values.map((_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
    const windowSum = window.reduce((sum, value) => sum + value, 0);
    const bins = [];
    for (let k = 0; k <= Math.floor(n / 2); k += 1) {
      let real = 0;
      let imaginary = 0;
      for (let i = 0; i < n; i += 1) {
        const angle = (2 * Math.PI * k * i) / n;
        const weighted = values[i] * window[i];
        real += weighted * Math.cos(angle);
        imaginary -= weighted * Math.sin(angle);
      }
      const magnitude = Math.hypot(real, imaginary);
      const isEdgeBin = k === 0 || (n % 2 === 0 && k === n / 2);
      const amplitude = magnitude / windowSum * (isEdgeBin ? 1 : 2);
      bins.push({ frequency: k * rate / n, amplitude, power: amplitude * amplitude });
    }
    const candidates = bins.slice(1);
    const peak = candidates.reduce((best, bin) => bin.power > best.power ? bin : best, candidates[0]);
    return {
      sampleCount: n,
      sampleRate: rate,
      frequencyResolution: rate / n,
      nyquistFrequency: rate / 2,
      peakFrequency: peak.frequency,
      peakAmplitude: peak.amplitude,
      bins
    };
  }

  root.TitanSpectrum = Object.freeze({ parseNumericSamples, analyze });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TitanSpectrum;
})(typeof window !== 'undefined' ? window : globalThis);
