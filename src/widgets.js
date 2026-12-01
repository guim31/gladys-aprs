// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `stations`.
//
// Every followed station on one card, in a `card-list`: the name given in
// Gladys, the distance from home (or the position) and the time of the last
// packet, the presence as a colored badge when a Gladys house is located.
// Tapping a station opens the detail panel of the core: speed, altitude,
// weather, comment, last message, and a link to its page on aprs.fi (the
// reference APRS map), which a setting hides.
//
// In a `card-list`, a `date` replaces the subtitle (core front, v5.2.0): the
// time is written in the subtitle instead.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { WIDGET_KEY } from './hub.js';
import { formatDistance, formatPosition, formatTime, NAMES, PRESENCE_LABELS } from './texts.js';

export { WIDGET_KEY };

// A `list` card-list shows 8 items at most.
export const MAX_ITEMS = 8;

export const TEXT = {
  empty: {
    en: 'No followed station heard since the integration started.',
    fr: "Aucune station suivie n'a été entendue depuis le démarrage de l'intégration.",
    de: 'Seit dem Start der Integration wurde keine verfolgte Station gehört.',
    es: 'No se ha recibido ninguna estación seguida desde el inicio de la integración.',
  },
  more: {
    en: '%d more station(s) not shown.',
    fr: '%d autre(s) station(s) non affichée(s).',
    de: '%d weitere Station(en) nicht angezeigt.',
    es: '%d estación(es) más no mostrada(s).',
  },
  never: {
    en: 'Not heard yet',
    fr: 'Pas encore entendue',
    de: 'Noch nicht gehört',
    es: 'Aún no recibida',
  },
  map: { en: 'aprs.fi', fr: 'aprs.fi', de: 'aprs.fi', es: 'aprs.fi' },
};

const BADGE_COLORS = {
  home: WIDGET_COLORS.SUCCESS,
  away: WIDGET_COLORS.WARNING,
};

const pick = (table, language) => table[language] ?? table.en;

/** The aprs.fi page of one or more stations (`a/` = the "any" search). */
export function aprsFiUrl(callsigns) {
  return `https://aprs.fi/#!call=${callsigns.map((c) => `a%2F${encodeURIComponent(c)}`).join('%2C')}`;
}

const number = (value, language) =>
  language === 'en' ? String(value) : String(value).replace('.', ',');

function detail(view, language) {
  // French typography: a space before the colon.
  const line = (label, value) => `${label}${language === 'fr' ? ' : ' : ': '}${value}`;
  const names = NAMES[language];
  const lines = [];
  if (view.position) lines.push(line(names.position, formatPosition(view.position)));
  if (view.speed !== null) lines.push(line(names.speed, `${number(view.speed, language)} km/h`));
  if (view.course !== null) lines.push(line(names.course, `${view.course}°`));
  if (view.altitude !== null) lines.push(line(names.altitude, `${view.altitude} m`));
  const w = view.weather;
  if (w.temperature !== null) {
    lines.push(line(names.temperature, `${number(w.temperature, language)} °C`));
  }
  if (w.humidity !== null) lines.push(line(names.humidity, `${w.humidity} %`));
  if (w.pressure !== null) lines.push(line(names.pressure, `${number(w.pressure, language)} hPa`));
  if (w.wind_speed !== null) {
    const direction = w.wind_direction === null ? '' : ` (${w.wind_direction}°)`;
    lines.push(line(names.wind_speed, `${number(w.wind_speed, language)} km/h${direction}`));
  }
  if (w.rain_24h !== null) lines.push(line(names.rain_24h, `${number(w.rain_24h, language)} mm`));
  if (view.comment) lines.push(line(names.comment, view.comment));
  if (view.lastMessage) {
    lines.push(line(names.last_message, `${view.lastMessage.from}: ${view.lastMessage.text}`));
  }
  return lines.join('\n').slice(0, 2000);
}

/**
 * @param {object} hub
 * @param {{ language?: string, settings?: object }} request
 */
export function buildContent(hub, { language = 'en', settings = {} } = {}) {
  const lang = NAMES[language] ? language : 'en';
  const showLinks = settings?.show_map_links !== false;
  const views = [...hub.stations.values()]
    .map((station) => hub.view(station))
    .sort((a, b) => a.name.localeCompare(b.name, lang));
  if (views.length === 0) {
    return {
      ttl_seconds: 300,
      components: [{ type: 'text', variant: 'body', text: pick(TEXT.empty, lang) }],
    };
  }
  const now = hub.now();
  const items = views.slice(0, MAX_ITEMS).map((view) => {
    const where =
      view.atHome === true
        ? PRESENCE_LABELS[lang].home
        : view.distanceKm !== null
          ? formatDistance(view.distanceKm, lang)
          : '';
    const time =
      view.lastHeard === null ? pick(TEXT.never, lang) : formatTime(view.lastHeard, lang, now);
    const item = {
      title: view.name.slice(0, 60),
      subtitle: [where, time].filter(Boolean).join(' · '),
    };
    if (view.status !== 'unknown') {
      item.badge = { text: PRESENCE_LABELS[lang][view.status], color: BADGE_COLORS[view.status] };
    }
    const description = detail(view, lang);
    if (description) {
      item.description = description;
    }
    if (showLinks) {
      item.links = [{ url: aprsFiUrl([view.callsign]), label: pick(TEXT.map, lang) }];
    }
    return item;
  });
  const components = [{ type: 'card-list', display: 'list', items }];
  if (views.length > MAX_ITEMS) {
    components.push({
      type: 'text',
      variant: 'caption',
      text: pick(TEXT.more, lang).replace('%d', String(views.length - MAX_ITEMS)),
    });
  }
  // The hub nudges the widget on new stations, moves home and messages: the
  // TTL refreshes the distances and times.
  return { ttl_seconds: 120, components };
}

export const WIDGETS = {
  [WIDGET_KEY]: {
    get(hub, request) {
      return buildContent(hub, request ?? {});
    },
  },
};
