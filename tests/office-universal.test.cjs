const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('rsl-v6/js/modules/office.js', 'utf8');
const sandbox = { window: { localStorage: { getItem: () => null, setItem: () => {} } }, Blob, URL, document: {} };
vm.runInNewContext(source, sandbox);
const office = sandbox.window.OfficeUniversal;

test('Office Universal is self-contained and exposes a versioned workspace', () => {
  assert.ok(office);
  assert.deepEqual(JSON.parse(JSON.stringify(office.createWorkspace())), {
    version: 1, document: '', spreadsheet: 'Название,Количество,Примечание\nПример,1,Измените эту строку', notes: ''
  });
});

test('workspace import validates version, types, and section sizes', () => {
  assert.throws(() => office.parseWorkspace({ version: 2, document: '', spreadsheet: '', notes: '' }));
  assert.throws(() => office.parseWorkspace({ version: 1, document: 7, spreadsheet: '', notes: '' }));
  assert.throws(() => office.parseWorkspace({ version: 1, document: 'x'.repeat(2 * 1024 * 1024 + 1), spreadsheet: '', notes: '' }));
});

test('office UI uses local storage and local file import/export without network APIs', () => {
  assert.match(source, /localStorage\.setItem\(STORAGE_KEY/);
  assert.match(source, /file\.text\(\)/);
  assert.match(source, /downloadText\('office-universal-project\.json'/);
  assert.doesNotMatch(source, /fetch\(|XMLHttpRequest|https?:\/\//);
});

test('JSON project import does not overwrite the imported active section', () => {
  const importBlock = source.slice(source.indexOf("const imported = parseWorkspace"), source.indexOf("} else {", source.indexOf("const imported = parseWorkspace")));
  assert.match(importBlock, /Object\.assign\(workspace, imported\)/);
  assert.match(importBlock, /editor\.value = workspace\[active\]/);
  assert.doesNotMatch(importBlock, /switchTab\(active\)/);
});

test('export object URLs are revoked after the browser can start downloading', () => {
  assert.match(source, /root\.setTimeout\(\(\) => URL\.revokeObjectURL\(url\), 1000\)/);
});
