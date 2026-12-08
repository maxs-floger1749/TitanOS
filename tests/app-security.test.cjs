const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('rsl-v6/js/core/app.js', 'utf8');

test('module loading rejects unknown identifiers before rendering', () => {
  assert.match(source, /const allowedModules = new Set\(\[/);
  assert.match(source, /!allowedModules\.has\(moduleName\)/);
});

test('module error details are inserted as text, not HTML', () => {
  assert.match(source, /details\.textContent = error && error\.message/);
  assert.match(source, /container\.replaceChildren\(panel\)/);
  assert.doesNotMatch(source, /error-details">\$\{error\.message\}/);
});
