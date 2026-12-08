const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('rsl-v6/index.html', 'utf8');
const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
  .filter(match => !/\bsrc\s*=/.test(match[1]))
  .map(match => match[2]);

if (scripts.length === 0) {
  throw new Error('No inline scripts found in rsl-v6/index.html');
}

scripts.forEach((source, index) => {
  new vm.Script(source, { filename: `rsl-v6/index.inline-${index + 1}.js` });
  process.stdout.write(`Inline script ${index + 1}: syntax OK\n`);
});
