/**
 * СИЙД: началното състояние на сцените, с което приложението се отваря на ВСЯКО устройство,
 * преди потребителят да е пипал нещо. Лежи ПОД localStorage: потребителските промени
 * (нови сцени, други плейлисти, изтривания) се пазят отгоре и го застъпват, „Нулирай сцените"
 * връща точно до него.
 *
 * Формата е същата като storage ключа `dnd-synth.scenes`: { overrides, custom }.
 * Снимка на настройките на потребителя от 06.12.2026. Обновява се на ръка (копие от storage).
 */
export const SEED = {
  overrides: {
    'tavern':         { playlistUri: 'spotify:playlist:4VXc0bpeqUVgHqTqNcO5ks' },
    'travel':         { playlistUri: 'spotify:playlist:314GRwl6tg6qyh33ac8aqv' },
    'mystery':        { playlistUri: 'spotify:playlist:7vYB5I9FlzvKWP9bWrsGvD' },
    'combat':         { playlistUri: 'spotify:playlist:13dTuapzLhkoKkY9kakDRM' },
    'intense-combat': { playlistUri: 'spotify:playlist:10oAACpAjQADZUP9VL2rvy' },
    'boss':           { playlistUri: 'spotify:playlist:6oDoHB1ORtOgQZtd0lSLpS' },
    'victory':        { playlistUri: 'spotify:playlist:5I9x4sW7nNkQM29k8sUoUC' },
    'sad':            { playlistUri: 'spotify:playlist:7coSrBwX6VlEg6Fiogohum' },
    'camp':           { playlistUri: 'spotify:playlist:3Mj4KgXSruvhHvsllw392U' },
    'custom-mxc3u51uh8b4': { playlistUri: 'spotify:playlist:1IBABCQwpSG0FAURqNlj78' },
    'custom-mxc3yn141m9g': { playlistUri: 'spotify:playlist:3Mj4KgXSruvhHvsllw392U' },
  },
  custom: [
    // id-тата са същите като в storage на устройството, от което е снимката — така там не се дублират.
    { id: 'custom-mxc3u51uh8b4', label: 'City/market', icon: '🏠', playlistUri: '', custom: true },
    { id: 'custom-mxc3yn141m9g', label: 'Campfire',    icon: '🔥', playlistUri: '', custom: true },
  ],
};

/** Празен сийд — за тестове и за „чисто" приложение. */
export const NO_SEED = { overrides: {}, custom: [] };
