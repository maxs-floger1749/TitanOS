(function (root) {
  'use strict';
  const MAX_FEATURES = 2000;
  const MAX_FILE_BYTES = 2 * 1024 * 1024;
  function validTimestamp(value) {
    if (typeof value !== 'string') return false;
    const match = /^(\\d{4})-(\\d{2})-(\\d{2})T(\\d{2}):(\\d{2}):(\\d{2})(?:\\.(\\d{1,3}))?(Z|[+-]\\d{2}:\\d{2})$/.exec(value);
    if (!match || !Number.isFinite(Date.parse(value))) return false;
    const parts = match.slice(1, 7).map(Number);
    const millis = Number((match[7] || '').padEnd(3, '0') || 0);
    const date = new Date(0);
    date.setUTCFullYear(parts[0], parts[1] - 1, parts[2]);
    date.setUTCHours(parts[3], parts[4], parts[5], millis);
    return date.getUTCFullYear() === parts[0] && date.getUTCMonth() === parts[1] - 1 &&
      date.getUTCDate() === parts[2] && date.getUTCHours() === parts[3] &&
      date.getUTCMinutes() === parts[4] && date.getUTCSeconds() === parts[5] &&
      date.getUTCMilliseconds() === millis;
  }
  function parseGeoJSON(input) {
    const data = typeof input === 'string' ? JSON.parse(input) : input;
    if (!data || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) throw new TypeError('Ожидается GeoJSON FeatureCollection.');
    if (data.features.length > MAX_FEATURES) throw new RangeError('Допускается не более 2000 объектов.');
    const seen = new Set();
    return data.features.map((feature, index) => {
      if (!feature || feature.type !== 'Feature' || !feature.geometry || feature.geometry.type !== 'Point' ||
          !Array.isArray(feature.geometry.coordinates) || feature.geometry.coordinates.length < 2) {
        throw new TypeError('Объект ' + (index + 1) + ': поддерживаются только GeoJSON Point.');
      }
      const [longitude, latitude] = feature.geometry.coordinates;
      if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || longitude < -180 || longitude > 180 || latitude < -90 || latitude > 90) {
        throw new TypeError('Объект ' + (index + 1) + ': координаты вне допустимого диапазона.');
      }
      const props = feature.properties && typeof feature.properties === 'object' && !Array.isArray(feature.properties) ? feature.properties : {};
      const source = typeof props.source === 'string' ? props.source.trim().slice(0, 160) : '';
      const observedAt = typeof props.observedAt === 'string' ? props.observedAt : '';
      if (!source || !validTimestamp(observedAt)) {
        throw new TypeError('Объект ' + (index + 1) + ': обязательны properties.source и корректный properties.observedAt.');
      }
      const id = feature.id === undefined ? 'feature-' + index : String(feature.id).slice(0, 120);
      if (seen.has(id)) throw new TypeError('Повторяется идентификатор объекта: ' + id);
      seen.add(id);
      const confidence = props.confidence === undefined ? null : Number(props.confidence);
      if (confidence !== null && (!Number.isFinite(confidence) || confidence < 0 || confidence > 1)) throw new TypeError('confidence должен быть числом от 0 до 1.');
      return Object.freeze({
        id, longitude, latitude, source, observedAt: new Date(observedAt).toISOString(),
        name: typeof props.name === 'string' ? props.name.slice(0, 160) : 'Объект ' + (index + 1),
        objectType: typeof props.objectType === 'string' ? props.objectType.slice(0, 80) : 'не указан',
        country: typeof props.country === 'string' ? props.country.slice(0, 80) : 'не указана',
        confidence
      });
    });
  }
  async function readGeoJSONFile(file) {
    if (!file || typeof file.size !== 'number' || file.size < 1 || file.size > MAX_FILE_BYTES) throw new RangeError('Файл должен быть размером от 1 байта до 2 МиБ.');
    return parseGeoJSON(await file.text());
  }
  function project(points, width = 900, height = 420, padding = 28) {
    if (!Array.isArray(points) || points.length > MAX_FEATURES) throw new TypeError('Некорректный набор координат.');
    if (![width, height, padding].every(Number.isFinite) || width <= 0 || height <= 0 || padding < 0 || padding * 2 >= width || padding * 2 >= height) throw new RangeError('Размеры проекции должны быть конечными и положительными.');
    return points.map(point => {
      if (!point || !Number.isFinite(point.longitude) || !Number.isFinite(point.latitude) || point.longitude < -180 || point.longitude > 180 || point.latitude < -90 || point.latitude > 90) throw new TypeError('Некорректные координаты точки.');
      return {
        x: padding + ((point.longitude + 180) / 360) * (width - 2 * padding),
        y: padding + ((90 - point.latitude) / 180) * (height - 2 * padding)
      };
    });
  }
  root.TitanGeo = Object.freeze({ parseGeoJSON, readGeoJSONFile, project, MAX_FEATURES, MAX_FILE_BYTES });
  if (typeof module !== 'undefined' && module.exports) module.exports = root.TitanGeo;
})(typeof window !== 'undefined' ? window : globalThis);
