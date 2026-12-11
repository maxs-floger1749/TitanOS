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


test('CSV parser handles quoted commas, escaped quotes, and embedded newlines', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(office.parseCSV('name,note\r\nAlice,"hello, world"\r\nBob,"line 1\nline ""2"""'))), [
    ['name', 'note'], ['Alice', 'hello, world'], ['Bob', 'line 1\nline "2"']
  ]);
});

test('CSV parser preserves empty cells, empty files, and rejects malformed quoted fields', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(office.parseCSV(''))), []);
  assert.deepEqual(JSON.parse(JSON.stringify(office.parseCSV('a,,c\r\n,,'))), [['a', '', 'c'], ['', '', '']]);
  assert.throws(() => office.parseCSV('"unfinished'));
  assert.throws(() => office.parseCSV('"quoted"x'));
});

test('CSV serializer quotes special values and round-trips through the parser', () => {
  const rows = [['plain', 'comma,value', 'say "hi"', 'two\nlines', ' padded '], ['', 'tail']];
  const encoded = office.serializeCSV(rows);
  assert.match(encoded, /"comma,value"/);
  assert.match(encoded, /"say ""hi"""/);
  assert.deepEqual(JSON.parse(JSON.stringify(office.parseCSV(encoded))), rows);
});

test('CSV helpers reject invalid input shapes', () => {
  assert.throws(() => office.parseCSV(null));
  assert.throws(() => office.serializeCSV('not rows'));
  assert.throws(() => office.serializeCSV([1]));
});

test('document HTML export escapes active markup and preserves text safely', () => {
  const output = office.createDocumentHTML('<script>alert(1)</script> & "hello"');
  assert.match(output, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(output, /&amp;/);
  assert.doesNotMatch(output, /<script>/);
});

test('standalone TitanOS Office page is local-first and offers print and HTML export', () => {
  const page = fs.readFileSync('office.html', 'utf8');
  assert.match(page, /rsl-v6\/js\/modules\/office\.js/);
  assert.doesNotMatch(page, /https?:\/\//);
  assert.match(source, /data-action="print"/);
  assert.match(source, /createDocumentHTML\(editor\.value\)/);
  assert.match(source, /new DOMParser\(\)\.parseFromString\(text, 'text\/html'\)\.body\.textContent/);
});

test('office print handler is valid JavaScript and uses the browser print dialog', () => {
  assert.match(source, /if \(action === 'print'\) \{ root\.print\(\); return; \}/);
  assert.doesNotMatch(source, /return;\\\\n\s+if \(action === 'export'/);
});


test('bounded Office history supports undo, redo, and discards the redo branch after new edits', () => {
  const history = office.createHistory('a', 4);
  history.push('ab');
  history.push('abc');
  assert.equal(history.canUndo(), true);
  assert.equal(history.undo(), 'ab');
  assert.equal(history.canRedo(), true);
  history.push('ax');
  assert.equal(history.canRedo(), false);
  assert.equal(history.redo(), 'ax');
  assert.equal(history.undo(), 'ab');
});

test('Office history enforces a safe finite history limit', () => {
  assert.throws(() => office.createHistory('', 1), /2 to 500/);
  const history = office.createHistory('0', 3);
  history.push('1'); history.push('2'); history.push('3');
  assert.equal(history.undo(), '2');
  assert.equal(history.undo(), '1');
  assert.equal(history.undo(), '1');
});

test('Office exposes undo and redo controls for each local editor section', () => {
  assert.match(source, /data-action="undo"/);
  assert.match(source, /data-action="redo"/);
  assert.match(source, /histories\[active\]\.push\(editor\.value\)/);
  assert.match(source, /refreshHistoryControls\(\)/);
  assert.match(source, /data-action="find-next"/);
  assert.match(source, /data-action="replace-all"/);
  assert.match(source, /updateCount\(\)/);
  assert.match(source, /countStatus\.textContent/);
});

test('spreadsheet tab provides an editable grid and structural row/column controls', () => {
  assert.match(source, /data-grid-action/);
  assert.match(source, /function renderSpreadsheet\(\)/);
  assert.match(source, /function commitGridChange\(\)/);
  assert.match(source, /data-action="add-row"/);
  assert.match(source, /data-action="add-column"/);
  assert.match(source, /serializeCSV\(rows\)/);
});
