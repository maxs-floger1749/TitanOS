const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync('rsl-v6/js/core/app.js', 'utf8');
const html = fs.readFileSync('rsl-v6/index.html', 'utf8');

test('module loading rejects unknown identifiers before rendering', () => {
  assert.match(source, /const allowedModules = new Set\(\[/);
  assert.match(source, /!allowedModules\.has\(moduleName\)/);
});

test('module error details are inserted as text, not HTML', () => {
  assert.match(source, /details\.textContent = error && error\.message/);
  assert.match(source, /container\.replaceChildren\(panel\)/);
  assert.doesNotMatch(source, /error-details">\$\{error\.message\}/);
});


test('newer module navigation invalidates stale delayed renders', () => {
  assert.match(source, /const requestId = \(this\._moduleLoadRequestId \|\| 0\) \+ 1/);
  assert.match(source, /this\._moduleLoadRequestId = requestId/);
  assert.match(source, /if \(requestId !== this\._moduleLoadRequestId\) return/);
});

test('stale module load failures cannot replace newer navigation', () => {
  assert.match(source, /catch \(error\) \{\s*if \(requestId !== this\._moduleLoadRequestId\) return;/);
});

test('unused remote libraries and remote font fetches stay out of the core page', () => {
  assert.equal(html.includes('<script src="https://'), false);
  assert.equal(html.includes('fonts.googleapis.com'), false);
  assert.equal(html.includes('js/core/crypto.js'), true);
  assert.equal(html.includes('js/core/app.js'), true);
});

test('all linked local stylesheets exist and broken PWA/WASM placeholders stay absent', () => {
  for (const asset of ['css/main.css', 'css/themes/matrix.css', 'css/themes/dark.css', 'css/animations.css', 'css/responsive.css']) {
    assert.equal(fs.existsSync('rsl-v6/' + asset), true, asset + ' should exist');
  }
  assert.equal(html.includes('manifest.json'), false);
  assert.equal(html.includes('apple-touch-icon'), false);
  assert.equal(html.includes('wasm/crypto.wasm'), false);
});


test('dashboard delayed stats update is cancelled after navigation', () => {
  assert.match(source, /loadDashboard\(requestId\)/);
  assert.match(source, /if \(requestId !== this\._moduleLoadRequestId\) return;\s*if \(!document\.getElementById\('total-operations'\)\) return;/);
  assert.match(source, /if \(element\) element\.textContent = String\(value\)/);
});
