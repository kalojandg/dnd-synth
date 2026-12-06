/**
 * Процедурна атмосфера през Web Audio — синтезирана, без аудио файлове. Собственик: таск „ambience-engine".
 * ДОГОВОР:
 *
 *   LAYERS: [{ id, label }] — rain „Дъжд", wind „Вятър", fire „Огън", drone „Напрежение"
 *   createAmbience({ createContext })   // createContext() → AudioContext (или фалшив в тестовете)
 *     → {
 *         start():             Promise<void> — създава контекста при ПЪРВО извикване (iOS иска жест),
 *                                              resume() ако е suspended, пуска всички слоеве на текущите нива
 *         stop():              void          — гаси слоевете (gain → 0), контекстът остава
 *         setLevel(id, level): void          — 0..1, важи и докато не е стартирано (пази се)
 *         getLevel(id):        number
 *         isRunning():         boolean
 *       }
 *
 * Нищо тук не пипа DOM-а и не пипа storage — нивата ги помни app.js (STORAGE_PREFIX + 'ambience').
 */
export const LAYERS = [
  { id: 'rain',  label: 'Дъжд' },
  { id: 'wind',  label: 'Вятър' },
  { id: 'fire',  label: 'Огън' },
  { id: 'drone', label: 'Напрежение' },
];

export function createAmbience(options) {
  throw new Error('not implemented — виж synth-structure.md и таска, който владее този файл');
}
