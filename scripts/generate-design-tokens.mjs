import { readFileSync, writeFileSync } from 'node:fs';

const input = new URL('../design-system/tokens.json', import.meta.url);
const output = new URL('../design-system/tokens.css', import.meta.url);
const tokens = JSON.parse(readFileSync(input, 'utf8'));
const declarations = [];
const add = (name, value) => declarations.push('  --' + name + ': ' + value + ';');

for (const { name, value } of tokens.color.tokens) add(name, value.dark);
for (const group of [tokens.spacing, tokens.radius, tokens.shadow]) {
  for (const { name, value } of group.tokens) add(name, value);
}
for (const [name, family] of Object.entries(tokens.type.families)) add('type-' + name, family);
for (const group of tokens.type.groups) {
  for (const { name, fontSize, lineHeight, letterSpacing, fontWeight } of group.styles) {
    add(name + '-size', fontSize);
    add(name + '-line', lineHeight);
    add(name + '-tracking', letterSpacing);
    add(name + '-weight', fontWeight);
  }
}

const css = ['/* Gerado por npm run design:tokens a partir de tokens.json. */', ':root {', ...declarations, '}', ''].join('\n');
if (process.argv.includes('--check')) {
  if (readFileSync(output, 'utf8') !== css) {
    console.error('tokens.css está desatualizado. Execute npm run design:tokens.');
    process.exitCode = 1;
  }
} else {
  writeFileSync(output, css);
}
