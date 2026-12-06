/**
 * Spotify Authorization Code + PKCE, изцяло в браузъра (без secret, без сървър).
 * Собственик: таск „auth". ДОГОВОР (сигнатурите са замразени — консуматорите ги мокват):
 *
 *   createAuth({ clientId, scopes, redirectUri, storage, fetchImpl, cryptoImpl, locationImpl })
 *     → {
 *         login():            Promise<void>    — генерира verifier/state, пази ги, пренасочва към /authorize
 *         handleRedirect():   Promise<boolean> — ако URL-ът носи ?code= (и state съвпада): разменя за токени,
 *                                                чисти query-то от адреса (history.replaceState), връща true
 *         getAccessToken({ forceRefresh } = {}): Promise<string|null>
 *                                              — валиден access token; обновява го през refresh_token,
 *                                                ако изтича до 60 с (или forceRefresh); null = не си влязъл
 *         isLoggedIn():       boolean
 *         logout():           void             — трие сесията от storage
 *       }
 *
 * storage = обект с getItem/setItem/removeItem (localStorage в живота, Map-обвивка в тестовете).
 * Ключове: STORAGE_PREFIX + 'auth' → JSON { access_token, refresh_token, expires_at(ms epoch) }
 *          STORAGE_PREFIX + 'pkce' → JSON { verifier, state } (живее само между login и handleRedirect)
 */
export function createAuth(options) {
  throw new Error('not implemented — виж synth-structure.md и таска, който владее този файл');
}
