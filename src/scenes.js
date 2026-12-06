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
import { STORAGE_PREFIX } from './config.js';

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

const ID_RE = /^[A-Za-z0-9]{22}$/;
const URI_RE = /^spotify:playlist:([A-Za-z0-9]{22})$/;
const URL_RE = /^https:\/\/open\.spotify\.com\/(?:intl-[a-z]{2,}(?:-[A-Za-z]+)?\/)?playlist\/([A-Za-z0-9]{22})\/?(?:[?#].*)?$/;

export function parsePlaylistRef(text) {
  if (typeof text !== 'string') return null;
  const t = text.trim();
  const m = URI_RE.exec(t) || URL_RE.exec(t);
  if (m) return `spotify:playlist:${m[1]}`;
  return ID_RE.test(t) ? `spotify:playlist:${t}` : null;
}

function emptyState() {
  return { overrides: {}, custom: [] };
}

function readState(storage) {
  try {
    const raw = storage.getItem(STORAGE_PREFIX + 'scenes');
    if (!raw) return emptyState();
    const data = JSON.parse(raw);
    return {
      overrides: data && typeof data.overrides === 'object' && data.overrides ? data.overrides : {},
      custom: data && Array.isArray(data.custom) ? data.custom : [],
    };
  } catch {
    return emptyState();
  }
}

export function createSceneStore({ storage } = {}) {
  // Копие в паметта: ако storage хвърля, регистърът работи за сесията.
  let state = readState(storage);

  const persist = () => {
    try {
      storage.setItem(STORAGE_PREFIX + 'scenes', JSON.stringify(state));
    } catch {
      /* частен прозорец / пълен storage — остава в паметта */
    }
  };

  const list = () => [...DEFAULT_SCENES, ...state.custom].map((scene) => ({
    ...scene,
    playlistUri: state.overrides[scene.id]?.playlistUri ?? scene.playlistUri ?? '',
  }));
  const get = (id) => list().find((s) => s.id === id);

  return {
    list,
    get,
    setPlaylist(id, uriOrNull) {
      if (!get(id)) throw new Error(`Непозната сцена: ${id}`);
      if (uriOrNull) state.overrides[id] = { playlistUri: uriOrNull };
      else delete state.overrides[id];
      persist();
    },
    addScene({ label, icon } = {}) {
      const name = typeof label === 'string' ? label.trim() : '';
      if (!name) throw new Error('Името на сцената е празно');
      let id;
      do {
        id = 'custom-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      } while (get(id));
      const scene = { id, label: name, icon: icon || '🎵', playlistUri: '', custom: true };
      state.custom.push(scene);
      persist();
      return { ...scene };
    },
    removeScene(id) {
      if (!state.custom.some((s) => s.id === id)) {
        throw new Error(`Не може да се изтрие сцена: ${id}`);
      }
      state.custom = state.custom.filter((s) => s.id !== id);
      delete state.overrides[id];
      persist();
    },
    reset() {
      state = emptyState();
      try {
        storage.removeItem(STORAGE_PREFIX + 'scenes');
      } catch {
        /* вж. persist */
      }
    },
  };
}
