/**
 * Регистърът на сцените: кой бутон → кой плейлист. Собственик: таск „scenes".
 * ДОГОВОР:
 *
 *   DEFAULT_SCENES: Scene[]   — Scene = { id, label, icon, playlistUri, custom? }  (playlistUri '' = несвързана;
 *                               custom: true само за добавените от потребителя — те могат да се трият)
 *   parsePlaylistRef(text)    → 'spotify:playlist:<id>' | null
 *       приема: spotify:playlist:ID | https://open.spotify.com/playlist/ID[?si=…] | голо ID (22 base62 знака)
 *   createSceneStore({ storage })
 *     → {
 *         list():                     Scene[]   — DEFAULT_SCENES + потребителските, с приложените застъпвания
 *         get(id):                    Scene|undefined
 *         setPlaylist(id, uriOrNull): void      — пази в storage; null/'' = развързва
 *         addScene({ label, icon }):  Scene     — потребителска сцена; id се ГЕНЕРИРА ('custom-' + уникален
 *                                                 суфикс), custom: true, playlistUri ''; празен label → хвърля
 *         removeScene(id):            void      — само потребителски; дефолтните не се трият
 *         reset():                    void      — трие всички застъпвания И потребителските сцени
 *       }
 *
 * storage ключ: STORAGE_PREFIX + 'scenes' → JSON { overrides: { [id]: { playlistUri } }, custom: Scene[] }
 */
export const DEFAULT_SCENES = [
  { id: 'tavern',         label: 'Кръчма',       icon: '🍺', playlistUri: '' },
  { id: 'travel',         label: 'Пътуване',     icon: '🧭', playlistUri: '' },
  { id: 'mystery',        label: 'Мистерия',     icon: '🕯️', playlistUri: '' },
  { id: 'combat',         label: 'Бой',          icon: '⚔️', playlistUri: '' },
  { id: 'intense-combat', label: 'Тежък бой',    icon: '🔥', playlistUri: '' },
  { id: 'boss',           label: 'Бос',          icon: '💀', playlistUri: '' },
  { id: 'victory',        label: 'Победа',       icon: '🏆', playlistUri: '' },
  { id: 'sad',            label: 'Тъга',         icon: '🌧️', playlistUri: '' },
  { id: 'camp',           label: 'Лагер',        icon: '🏕️', playlistUri: '' },
];

export function parsePlaylistRef(text) {
  throw new Error('not implemented — виж synth-structure.md и таска, който владее този файл');
}

export function createSceneStore(options) {
  throw new Error('not implemented — виж synth-structure.md и таска, който владее този файл');
}
