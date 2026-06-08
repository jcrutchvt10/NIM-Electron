const fs = require('fs');

const c = fs.readFileSync('renderer.js', 'utf8');
const lines = c.split('\n');
const vars = new Set();
const undeclared = [];

lines.forEach((l, i) => {
  const m = l.match(/(\w+)\s*=/);
  if (m && !l.trim().startsWith('//') && !l.trim().startsWith('const') && !l.trim().startsWith('let') && !l.trim().startsWith('var')) {
    const v = m[1];
    if (!['if', 'for', 'while', 'switch', 'catch', 'function'].includes(v) && v.length > 2) {
      if (vars.has(v)) undeclared.push(i + 1 + ': ' + v);
      else vars.add(v);
    }
  }
});

console.log('Potential undeclared vars:', undeclared.slice(0, 20));
