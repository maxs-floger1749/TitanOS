(function (root) {
  'use strict';
  const MAGIC = new Uint8Array([84, 73, 84, 65, 78, 83, 49, 0]);
  const HEADER_BYTES = 8 + 4 + 32;
  const MAX_PAYLOAD_BYTES = 8 * 1024 * 1024;
  function subtleCrypto() {
    const cryptoApi = root.crypto || (typeof globalThis !== 'undefined' ? globalThis.crypto : null);
    if (!cryptoApi || !cryptoApi.subtle) throw new Error('Web Crypto SHA-256 is unavailable');
    return cryptoApi.subtle;
  }
  async function digest(bytes) { return new Uint8Array(await subtleCrypto().digest('SHA-256', bytes)); }
  function capacityBytes(pixelDataLength) { return Math.floor((pixelDataLength / 4) * 3 / 8) - HEADER_BYTES; }
  function writeBits(pixelData, payload) {
    const bits = [];
    for (const byte of payload) for (let bit = 7; bit >= 0; bit--) bits.push((byte >> bit) & 1);
    let cursor = 0;
    for (let pixel = 0; pixel < pixelData.length && cursor < bits.length; pixel += 4) {
      for (let channel = 0; channel < 3 && cursor < bits.length; channel++) {
        pixelData[pixel + channel] = (pixelData[pixel + channel] & 0xfe) | bits[cursor++];
      }
    }
    if (cursor !== bits.length) throw new Error('Carrier image is too small');
  }
  function readBits(pixelData, byteLength) {
    const result = new Uint8Array(byteLength);
    let cursor = 0;
    for (let pixel = 0; pixel < pixelData.length && cursor < byteLength * 8; pixel += 4) {
      for (let channel = 0; channel < 3 && cursor < byteLength * 8; channel++) {
        result[cursor >> 3] |= (pixelData[pixel + channel] & 1) << (7 - (cursor & 7));
        cursor++;
      }
    }
    if (cursor !== byteLength * 8) throw new Error('Incomplete hidden payload');
    return result;
  }
  async function embed(pixelData, payload) {
    if (!(pixelData instanceof Uint8ClampedArray || pixelData instanceof Uint8Array) || pixelData.length % 4) throw new TypeError('RGBA pixel data is required');
    if (!(payload instanceof Uint8Array)) throw new TypeError('Payload must be bytes');
    if (payload.length > MAX_PAYLOAD_BYTES) throw new Error('Payload exceeds the 8 MiB safety limit');
    if (payload.length > capacityBytes(pixelData.length)) throw new Error('Carrier image capacity is insufficient');
    const header = new Uint8Array(HEADER_BYTES);
    header.set(MAGIC, 0);
    new DataView(header.buffer).setUint32(8, payload.length, false);
    header.set(await digest(payload), 12);
    const packed = new Uint8Array(header.length + payload.length);
    packed.set(header); packed.set(payload, header.length);
    const output = new Uint8ClampedArray(pixelData);
    writeBits(output, packed);
    return output;
  }
  async function extract(pixelData) {
    if (!(pixelData instanceof Uint8ClampedArray || pixelData instanceof Uint8Array) || pixelData.length % 4) throw new TypeError('RGBA pixel data is required');
    const header = readBits(pixelData, HEADER_BYTES);
    if (!MAGIC.every((value, index) => header[index] === value)) throw new Error('Titan payload marker not found');
    const length = new DataView(header.buffer).getUint32(8, false);
    if (length > MAX_PAYLOAD_BYTES || length > capacityBytes(pixelData.length)) throw new Error('Hidden payload length is invalid for this carrier');
    const payload = readBits(pixelData, HEADER_BYTES + length).slice(HEADER_BYTES);
    const expected = header.slice(12, 44), actual = await digest(payload);
    if (!expected.every((value, index) => value === actual[index])) throw new Error('SHA-256 integrity check failed');
    return payload;
  }
  async function encodeImage(imageFile, payloadFile) {
    if (!imageFile || imageFile.type !== 'image/png') throw new Error('Use an unmodified PNG image as the carrier');
    if (!payloadFile) throw new Error('Choose a file to hide');
    if (payloadFile.size > MAX_PAYLOAD_BYTES) throw new Error('Payload exceeds the 8 MiB safety limit');
    if (typeof createImageBitmap !== 'function') throw new Error('Image decoding is unavailable in this browser');
    const bitmap = await createImageBitmap(imageFile);
    try {
      const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas is unavailable');
      ctx.drawImage(bitmap, 0, 0);
      const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const encoded = await embed(frame.data, new Uint8Array(await payloadFile.arrayBuffer()));
      frame.data.set(encoded); ctx.putImageData(frame, 0, 0);
      const blob = await new Promise((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('PNG encoding failed')), 'image/png'));
      return { blob, width: canvas.width, height: canvas.height, payloadName: payloadFile.name, payloadBytes: payloadFile.size };
    } finally { bitmap.close(); }
  }
  async function decodeImage(imageFile) {
    if (!imageFile || imageFile.type !== 'image/png') throw new Error('Use the original PNG produced by Titan');
    const bitmap = await createImageBitmap(imageFile);
    try {
      const canvas = document.createElement('canvas'); canvas.width = bitmap.width; canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bitmap, 0, 0);
      const bytes = await extract(ctx.getImageData(0, 0, canvas.width, canvas.height).data);
      return new Blob([bytes], { type: 'application/octet-stream' });
    } finally { bitmap.close(); }
  }
  root.TitanStego = Object.freeze({ embed, extract, encodeImage, decodeImage, capacityBytes, MAX_PAYLOAD_BYTES });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TitanStego;
})(typeof window !== 'undefined' ? window : globalThis);
