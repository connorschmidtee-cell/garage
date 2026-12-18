import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const css = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../css/app.css'), 'utf8');

function block(opener) {
  const start = css.indexOf(opener);
  assert.notEqual(start, -1, opener);
  const open = css.indexOf('{', start);
  const close = css.indexOf('}', open);
  const vars = {};
  for (const match of css.slice(open + 1, close).matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)) {
    vars[match[1]] = match[2].toLowerCase();
  }
  return vars;
}

function channel(hex, index) {
  const value = parseInt(hex.slice(1 + index, 3 + index), 16) / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function contrast(a, b) {
  const lum = (hex) => 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 2) + 0.0722 * channel(hex, 4);
  const [hi, lo] = [lum(a), lum(b)].sort((left, right) => right - left);
  return (hi + 0.05) / (lo + 0.05);
}

describe('theme contrast', () => {
  it('keeps text and controls at least WCAG AA on both themes', () => {
    const light = block(':root {');
    const dark = { ...light, ...block(':root[data-resolved="dark"] {') };
    const pairs = [
      ['ink', 'bg'],
      ['ink', 'surface'],
      ['ink', 'surface-2'],
      ['ink', 'field'],
      ['ink', 'accent-2'],
      ['muted', 'bg'],
      ['muted', 'surface'],
      ['muted', 'surface-2'],
      ['muted', 'accent-2'],
      ['accent', 'bg'],
      ['accent', 'surface'],
      ['accent', 'accent-2'],
      ['accent-ink', 'accent'],
      ['accent-ink', 'accent-hover'],
      ['diy-ink', 'diy-bg'],
      ['shop-ink', 'shop-bg'],
      ['danger', 'danger-bg'],
      ['danger', 'surface'],
      ['warn', 'warn-bg'],
      ['warn', 'surface'],
      ['ok', 'ok-bg'],
      ['ok', 'surface'],
    ];
    for (const [name, theme] of [['light', light], ['dark', dark]]) {
      for (const [fore, back] of pairs) {
        const ratio = contrast(theme[fore], theme[back]);
        assert.ok(ratio >= 4.5, `${name} ${fore} on ${back} is ${ratio.toFixed(2)} (${theme[fore]} on ${theme[back]})`);
      }
      const solid = contrast('#fffaf6', theme['danger-solid']);
      assert.ok(solid >= 4.5, `${name} danger button is ${solid.toFixed(2)}`);
    }
  });
});
