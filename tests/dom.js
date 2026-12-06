import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { JSDOM } from 'jsdom';

const ROOT = new URL('../', import.meta.url);

/**
 * Зарежда index.html в jsdom — общият помощник на всички спекове.
 * ⚠ Скриптовете НЕ се изпълняват и ресурсите НЕ се теглят (jsdom не изпълнява
 * <script type="module">, а `resources: 'usable'` би дърпало от живия адрес по мрежата).
 * Поведението се тества, като спекът импортира модула и го закача ръчно за DOM-а.
 */
export function loadPage() {
  const html = readFileSync(fileURLToPath(new URL('index.html', ROOT)), 'utf8');
  const dom = new JSDOM(html, { url: 'https://kalojandg.github.io/dnd-synth/' });
  return dom.window.document;
}

/** Празен документ с window — за модули, които рисуват в подаден контейнер. */
export function blankWindow() {
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'https://kalojandg.github.io/dnd-synth/',
  });
  return dom.window;
}

/** Фалшив storage със същия интерфейс като localStorage. */
export function fakeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    clear: () => map.clear(),
    get size() { return map.size; },
  };
}

/** Суровият текст на файл от репото — за проверки, които не искат DOM. */
export function readFile(relativePath) {
  return readFileSync(fileURLToPath(new URL(relativePath, ROOT)), 'utf8');
}
