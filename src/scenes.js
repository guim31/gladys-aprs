// -----------------------------------------------------------------------------
// Scene actions (manifest `scene_actions`, Gladys 5.1+).
//
// `get_station`: where is this station, and what did it last say? A ready-made
// sentence for a message or a voice answer, and the raw values for conditions
// (`at_home`, `distance_km`, `temperature`...). Read from what APRS-IS already
// pushed: no request, instant. -1 means unknown for the distance and the
// speed, -100 for the temperature.
// -----------------------------------------------------------------------------

import { fail } from './hub.js';
import { aprsFiUrl } from './widgets.js';
import { formatPosition, formatTime, PRESENCE_LABELS, stationSentence } from './texts.js';

const orUnknown = (value) => (value === null || value === undefined ? -1 : value);

export const SCENE_ACTIONS = {
  async get_station(hub, { fields = {} }) {
    const language = hub.config?.language ?? 'fr';
    const station = hub.stationOf(fields.device);
    if (!station) {
      fail('unknown_station');
    }
    const view = hub.view(station);
    const now = hub.now();
    return {
      sentence: stationSentence(view, language, now),
      station: view.name,
      status: (PRESENCE_LABELS[language] ?? PRESENCE_LABELS.en)[view.status],
      at_home: view.atHome === true,
      distance_km: view.distanceKm === null ? -1 : Math.round(view.distanceKm * 10) / 10,
      position: view.position ? formatPosition(view.position) : '',
      speed_kmh: orUnknown(view.speed),
      // -1 °C is a real temperature: -100 (below the decoded range) is unknown.
      temperature: view.weather.temperature ?? -100,
      last_heard: view.lastHeard === null ? '' : formatTime(view.lastHeard, language, now),
      comment: view.comment,
      last_message: view.lastMessage ? `${view.lastMessage.from}: ${view.lastMessage.text}` : '',
      map_url: aprsFiUrl([view.callsign]),
    };
  },
};
