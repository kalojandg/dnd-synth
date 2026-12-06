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
export function renderSceneGrid(container, props) {
  throw new Error('not implemented — виж synth-structure.md и таска, който владее този файл');
}
