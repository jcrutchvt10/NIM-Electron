const fs = require('fs');

let c = fs.readFileSync('renderer.js', 'utf8');
const lines = c.split(/\r?\n/);

const idx = lines.findIndex((l, i) => i > 500 && i < 520 && l.includes('let reasoningText'));
console.log('Found at line', idx + 1, JSON.stringify(lines[idx]));

if (idx >= 0) {
  lines.splice(idx + 1, 0, ' let finalContentText = "";');
  c = lines.join('\r\n');
  fs.writeFileSync('renderer.js', c);
  console.log('Added declaration');
}
