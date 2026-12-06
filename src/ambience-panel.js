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

const latest = new WeakMap();

export function renderAmbience(container, props) {
  latest.set(container, props);
  const { layers, levels, running } = props;
  const doc = container.ownerDocument;

  const toggle = doc.createElement('button');
  toggle.type = 'button';
  toggle.className = 'ambience__toggle';
  toggle.setAttribute('data-testid', 'ambience-toggle');
  toggle.setAttribute('aria-pressed', running ? 'true' : 'false');
  toggle.textContent = running ? 'Атмосфера: вкл' : 'Атмосфера: изкл';

  const list = doc.createElement('div');
  list.className = 'ambience__layers';
  for (const layer of layers) {
    const row = doc.createElement('label');
    row.className = 'ambience__layer';
    const text = doc.createElement('span');
    text.textContent = layer.label;
    const range = doc.createElement('input');
    range.type = 'range';
    range.min = '0';
    range.max = '100';
    range.step = '1';
    range.value = String(Math.round((levels?.[layer.id] ?? 0) * 100));
    range.dataset.layer = layer.id;
    range.setAttribute('data-testid', `ambience-${layer.id}`);
    row.append(text, range);
    list.append(row);
  }
  container.replaceChildren(toggle, list);

  if (container.dataset.ambienceBound) return;
  container.dataset.ambienceBound = 'true';
  container.addEventListener('click', (event) => {
    const btn = event.target.closest('.ambience__toggle');
    if (btn && container.contains(btn)) latest.get(container).onToggle();
  });
  container.addEventListener('input', (event) => {
    const range = event.target.closest('input[data-layer]');
    if (range && container.contains(range)) {
      latest.get(container).onLevel(range.dataset.layer, Number(range.value) / 100);
    }
  });
}
