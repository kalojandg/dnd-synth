/**
 * Плъзгачите на атмосферата в #ambience. Собственик: таск „ambience-panel".
 * ДОГОВОР:
 *
 *   renderAmbience(container, { layers, levels, running, onLevel, onToggle })
 *     — бутон data-testid="ambience-toggle" (aria-pressed=running, текст „Атмосфера: вкл/изкл");
 *       за всеки слой <label> + <input type="range" data-testid="ambience-<id>" min=0 max=100
 *       value=Math.round(levels[id]*100)>; input → onLevel(id, value/100); toggle → onToggle().
 *       Идемпотентен рендер.
 */
export function renderAmbience(container, props) {
  throw new Error('not implemented — виж synth-structure.md и таска, който владее този файл');
}
