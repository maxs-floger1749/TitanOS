const test = require('node:test');
const assert = require('node:assert/strict');
const { parseNumericSamples, analyze } = require('../js/titan-spectrum.js');

test('parses a single-column numeric signal with a header and comments', () => {
  assert.deepEqual(parseNumericSamples('\uFEFFvalue\n# captured locally\n1\n2\n3\n4\n5\n6\n7\n8'), [1,2,3,4,5,6,7,8]);
});

test('rejects ambiguous columns, malformed samples, and undersized input', () => {
  assert.throws(() => parseNumericSamples('time,value\n0,1\n1,2'), /single numeric value/);
  assert.throws(() => parseNumericSamples('1\n2\n3\n4\n5\n6\n7\nnot-a-number'), /Invalid numeric sample/);
  assert.throws(() => parseNumericSamples('1\n2\n3'), /At least 8/);
});

test('finds the dominant sinusoidal frequency in a synthetic signal', () => {
  const sampleRate = 128;
  const samples = Array.from({length: 128}, (_, i) => Math.sin(2 * Math.PI * 16 * i / sampleRate));
  const result = analyze(samples, sampleRate);
  assert.equal(result.peakFrequency, 16);
  assert.ok(result.peakAmplitude > 0.9 && result.peakAmplitude < 1.1);
  assert.equal(result.nyquistFrequency, 64);
  assert.equal(result.bins.length, 65);
});

test('rejects invalid sample rates, non-finite values, and excessive sample counts', () => {
  assert.throws(() => analyze([1,2,3,4,5,6,7,8], 0), /positive finite/);
  assert.throws(() => analyze([1,2,3,4,5,6,7,Infinity], 10), /finite numbers/);
  assert.throws(() => analyze(new Array(4097).fill(0), 10), /between 8 and 4096/);
});

test('Titan HTML page loads the spectrum module and compiles its inline script', () => {
  const fs = require('node:fs');
  const vm = require('node:vm');
  const html = fs.readFileSync('titan.html', 'utf8');
  assert.match(html, /<script src="\.\/js\/titan-spectrum\.js"><\/script>/);
  assert.match(html, /titan-geo/);
  assert.match(html, /id="geoDetails"/);
  assert.match(html, /circle\.addEventListener\("click", selectPoint\)/);
  assert.match(html, /row\.addEventListener\("keydown"/);
  assert.match(html, /geoExport/);
  assert.match(html, /window\.TitanSpectrum\.analyze/);
  const scriptBlocks = html.split('<script').slice(1).map(block => block.split('</script>')[0]);
  const inline = scriptBlocks.filter(block => !block.trimStart().startsWith('src='));
  assert.equal(inline.length, 1);
  assert.doesNotThrow(() => new vm.Script(inline[0].slice(inline[0].indexOf('>') + 1)));
});
