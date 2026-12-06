/**
 * Мрежата от бутони-сцени в #scenes. Собственик: таск „scene-grid".
 * ДОГОВОР:
 *
 *   renderSceneGrid(container, { scenes, activeId, busyId, onSelect })
 *     — рисува по един <button class="scene" type="button" data-scene="<id>" data-testid="scene-<id>">
 *       с <span class="scene__icon"> и <span class="scene__label">;
 *       aria-pressed="true" само на activeId; class "scene--busy" на busyId (докато заявката лети);
 *       class "scene--unmapped" при playlistUri '' (ВСЕ ПАК кликаем — app решава какво да покаже);
 *       клик → onSelect(scene). Повторно извикване ПРЕРИСУВА (идемпотентно, без дублиране на listener-и).
 */
const latest = new WeakMap();

export function renderSceneGrid(container, props) {
  latest.set(container, props);
  const { scenes, activeId, busyId } = props;
  const doc = container.ownerDocument;

  const buttons = scenes.map((scene) => {
    const btn = doc.createElement('button');
    btn.type = 'button';
    btn.className = 'scene';
    if (scene.id === busyId) btn.classList.add('scene--busy');
    if (scene.playlistUri === '') btn.classList.add('scene--unmapped');
    btn.dataset.scene = scene.id;
    btn.setAttribute('data-testid', `scene-${scene.id}`);
    btn.setAttribute('aria-pressed', scene.id === activeId ? 'true' : 'false');

    const icon = doc.createElement('span');
    icon.className = 'scene__icon';
    icon.textContent = scene.icon;
    const label = doc.createElement('span');
    label.className = 'scene__label';
    label.textContent = scene.label;
    btn.append(icon, label);
    return btn;
  });
  container.replaceChildren(...buttons);

  if (container.dataset.sceneGridBound) return;
  container.dataset.sceneGridBound = 'true';
  container.addEventListener('click', (event) => {
    const btn = event.target.closest('[data-scene]');
    if (!btn || !container.contains(btn)) return;
    const current = latest.get(container);
    const scene = current.scenes.find((s) => s.id === btn.dataset.scene);
    if (scene) current.onSelect(scene);
  });
}
