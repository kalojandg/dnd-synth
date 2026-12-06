import { test } from 'node:test';
import assert from 'node:assert/strict';

import { readFile } from './dom.js';

const css = readFile('src/styles.css');

const CLASSES = [
  'topbar', 'brand', 'topbar__status', 'topbar__login', 'topbar__settings',
  'page', 'scenes', 'scene', 'scene__icon', 'scene__label', 'scene--busy', 'scene--unmapped',
  'devices__select', 'np__art', 'np__track', 'np__artists', 'np__progress',
  'transport__btn', 'transport__volume',
  'ambience__toggle', 'ambience__layers', 'ambience__layer',
  'settings', 'settings__list', 'settings__new', 'settings__remove', 'toast',
];

/** Блокът с декларации на първото правило, чийто селектор съдържа `selector`. */
function ruleBody(selector) {
  const idx = css.indexOf(selector);
  assert.notEqual(idx, -1, `липсва селектор ${selector}`);
  const open = css.indexOf('{', idx);
  return css.slice(open + 1, css.indexOf('}', open));
}

test('няма външни ресурси', () => {
  assert.doesNotMatch(css, /url\(\s*['"]?https?:/i);
  assert.doesNotMatch(css, /@import/i);
});

for (const cls of CLASSES) {
  test(`има селектор .${cls}`, () => {
    assert.match(css, new RegExp(`\.${cls}(?![\w-])`));
  });
}

test('--tap е поне 56px и .scene има min-height', () => {
  const m = css.match(/--tap:\s*(\d+(?:\.\d+)?)px/);
  assert.ok(m, '--tap липсва');
  assert.ok(Number(m[1]) >= 56);
  assert.match(ruleBody('.scene {'), /min-height:\s*(112px|calc\(|max\()/);
});

test('има prefers-reduced-motion: reduce', () => {
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
});

test('има media query за колоните на .scenes', () => {
  assert.match(css, /@media\s*\((min|max)-width:\s*\d+px\)[^{]*\{[^@]*\.scenes/);
});

test('няма светла тема и няма data-testid селектори', () => {
  assert.doesNotMatch(css, /prefers-color-scheme/);
  assert.doesNotMatch(css, /data-testid/);
});

test('[hidden] печели пред display на класовете (скритите панели наистина изчезват)', () => {
  assert.match(css, /(^|[\s,}])\[hidden\]\s*\{[^}]*display:\s*none\s*!important/);
});

// ---------- Телефон: картички, преподреждане, залепен плейър ----------

test('сцените са авто-пълнещи се картички (без фиксиран брой колони на тесен екран)', () => {
  assert.match(css, /\.scenes\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(/);
});

test('на тесен екран плейърът е залепен долу и страницата се преподрежда', () => {
  const phone = css.match(/@media\s*\(max-width:\s*\d+px\)\s*\{([\s\S]*?)\n\}/);
  assert.ok(phone, 'липсва @media (max-width) блок за телефон');
  const block = phone[1];
  assert.match(block, /\.now-playing[^{]*\{[^}]*position:\s*sticky/);
  assert.match(block, /\.transport[^{]*\{[^}]*position:\s*sticky/);
  assert.match(block, /grid-template-areas:[^;]*"ambience"[^;]*"now-playing"[^;]*"transport"/);
});

test('toast не се крие зад залепения плейър на телефон', () => {
  assert.match(css, /--player-h:/);
  assert.match(ruleBody('.toast {'), /bottom:\s*calc\([^)]*var\(--player-h\)/);
});
