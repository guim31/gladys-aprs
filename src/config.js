// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

export const DEFAULT_SERVER = 'rotate.aprs2.net:14580';
export const DEFAULT_PORT = 14580;

// The login of a receive-only client: APRS-IS accepts any callsign with the
// passcode -1, and marks the connection "unverified" (it may not transmit).
export const DEFAULT_LOGIN = 'N0CALL';

export const DEFAULT_CONFIG = {
  callsigns: '',
  my_callsign: '',
  server: DEFAULT_SERVER,
  house: '',
  home_radius: 200,
  language: 'fr',
};

// Bounds of the number fields (the manifest declares the same, see the tests).
export const LIMITS = {
  home_radius: { min: 20, max: 50000 },
};

// A wildcard as wide as `F*` would pour thousands of stations into Gladys.
export const MAX_PATTERNS = 20;
export const MIN_WILDCARD_PREFIX = 3;

// A callsign with an optional SSID: `F4ABC`, `F4ABC-9`, `DB0TGO-14`. APRS-IS
// also carries alphanumeric SSIDs (`F4ABC-WX`), up to 9 characters in all.
const CALLSIGN = /^[A-Z0-9]{1,9}(-[A-Z0-9]{1,2})?$/;
const WILDCARD = /^[A-Z0-9][A-Z0-9-]*\*$/;

/**
 * One entry of the tracked list, upper-cased, or null when it is not a
 * callsign: `f4abc-9` -> `F4ABC-9`, `F4ABC*` stays a wildcard.
 * @param {string} raw
 * @returns {string | null}
 */
export function normalizeCallsign(raw) {
  const text = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (CALLSIGN.test(text) && text.length <= 9) {
    return text;
  }
  if (WILDCARD.test(text) && text.length - 1 >= MIN_WILDCARD_PREFIX && text.length <= 10) {
    return text;
  }
  return null;
}

/**
 * The tracked list: entries separated by commas, semicolons or spaces.
 * @param {unknown} raw
 * @returns {{ patterns: string[], invalid: string[], dropped: string[] }}
 */
export function parseCallsigns(raw) {
  const entries = typeof raw === 'string' ? raw.split(/[\s,;]+/).filter(Boolean) : [];
  const patterns = [];
  const invalid = [];
  for (const entry of entries) {
    const callsign = normalizeCallsign(entry);
    if (callsign === null) {
      invalid.push(entry.slice(0, 20));
    } else if (!patterns.includes(callsign)) {
      patterns.push(callsign);
    }
  }
  return {
    patterns: patterns.slice(0, MAX_PATTERNS),
    invalid,
    dropped: patterns.slice(MAX_PATTERNS),
  };
}

/**
 * `host`, `host:port`, or what a user may paste (`aprs://host:port/`). Returns
 * null when it is not a usable host name.
 * @param {unknown} raw
 * @returns {{ host: string, port: number } | null}
 */
export function parseServer(raw) {
  let text = typeof raw === 'string' ? raw.trim() : '';
  if (text === '') {
    text = DEFAULT_SERVER;
  }
  text = text.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/\/.*$/, '');
  const match = text.match(/^([A-Za-z0-9.-]+)(?::(\d{1,5}))?$/);
  if (!match || match[1].startsWith('.') || match[1].startsWith('-')) {
    return null;
  }
  const port = match[2] === undefined ? DEFAULT_PORT : Number(match[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return null;
  }
  return { host: match[1].toLowerCase(), port };
}

const text = (value) => (typeof value === 'string' ? value.trim() : '');

function integer(value, key) {
  const number = typeof value === 'string' ? Number(value.replace(',', '.')) : value;
  if (typeof number !== 'number' || !Number.isFinite(number)) {
    return DEFAULT_CONFIG[key];
  }
  const { min, max } = LIMITS[key];
  return Math.min(max, Math.max(min, Math.round(number)));
}

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const { patterns, invalid, dropped } = parseCallsigns(source.callsigns);
  const login = normalizeCallsign(source.my_callsign);
  return {
    patterns,
    invalidCallsigns: invalid,
    droppedCallsigns: dropped,
    login: login && !login.endsWith('*') ? login : DEFAULT_LOGIN,
    server: parseServer(source.server),
    house: text(source.house),
    homeRadius: integer(source.home_radius ?? DEFAULT_CONFIG.home_radius, 'home_radius'),
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}

/** True when there is something to follow, on a usable server. */
export function isConfigured(config) {
  return config.patterns.length > 0 && config.server !== null;
}

/** Does a callsign match one tracked entry (exact, or a `PREFIX*` wildcard)? */
export function matchesPattern(callsign, pattern) {
  return pattern.endsWith('*') ? callsign.startsWith(pattern.slice(0, -1)) : callsign === pattern;
}

/** Does a callsign match the tracked list? */
export function isTracked(callsign, patterns) {
  return patterns.some((pattern) => matchesPattern(callsign, pattern));
}

/**
 * The server-side filter (APRS-IS filter guide): `b/` passes the packets sent
 * by these callsigns, `g/` the messages addressed to them. Both take `*`.
 */
export function filterOf(patterns) {
  const list = patterns.join('/');
  return `b/${list} g/${list}`;
}
