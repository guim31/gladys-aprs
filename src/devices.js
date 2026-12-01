// -----------------------------------------------------------------------------
// APRS station -> Gladys device, and station view -> feature states.
//
// One Gladys device per station heard, keyed on its callsign with its SSID
// (`F4ABC-9`): APRS has no other identity, and a callsign is personal and
// lasting. A wildcard in the configuration (`F4ABC*`) gives one device per
// station that matches it.
//
// A station only gets the features it has reported (a fixed digipeater has no
// speed, a car no temperature): the set grows with the packets, and the
// features of the device already added to Gladys are kept, so a restart never
// shrinks it. Distance and "at home" need a located Gladys house.
//
// Couples chosen among those the Gladys front knows (test/gladys-rules.test.js):
// - position, last packet, comment, last message: text/text (no latitude or
//   longitude couple exists);
// - distance from home: distance-sensor/decimal in km; altitude in m;
// - at home: presence-sensor/binary, a state scenes can test and trigger on;
// - speed and wind: speed-sensor/decimal in km/h; course and wind direction:
//   angle-sensor/integer in degrees;
// - temperature, humidity, pressure (hPa), rain: their own sensors; the rain
//   of the last hour in mm/h, of the last 24 h in mm/day.
//
// Feature keys are forever: never renamed.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CAT,
  DEVICE_FEATURE_TYPES as TYPE,
  DEVICE_FEATURE_UNITS as UNIT,
} from '@gladysassistant/integration-sdk';
import { formatPosition, formatTime, NAMES } from './texts.js';

export const DEVICE_TYPE = 'station';

export const MAX_DISTANCE_KM = 20_040; // half the Earth's circumference

const text = { category: CAT.TEXT, type: TYPE.TEXT.TEXT, min: 0, max: 0 };
const decimal = (category, unit, min, max) => ({
  category,
  type: TYPE.SENSOR.DECIMAL,
  unit,
  min,
  max,
});
const degrees = { category: CAT.ANGLE_SENSOR, type: TYPE.SENSOR.INTEGER, unit: UNIT.DEGREE };

// In the order of the device page. `home` features need a located house.
export const FEATURES = [
  { key: 'position', ...text },
  {
    key: 'distance_home',
    home: true,
    ...decimal(CAT.DISTANCE_SENSOR, UNIT.KM, 0, MAX_DISTANCE_KM),
  },
  {
    key: 'at_home',
    home: true,
    category: CAT.PRESENCE_SENSOR,
    type: TYPE.SENSOR.BINARY,
    min: 0,
    max: 1,
  },
  { key: 'speed', ...decimal(CAT.SPEED_SENSOR, UNIT.KILOMETER_PER_HOUR, 0, 2000) },
  { key: 'course', ...degrees, min: 0, max: 359 },
  { key: 'altitude', ...decimal(CAT.DISTANCE_SENSOR, UNIT.M, -500, 50000) },
  { key: 'temperature', ...decimal(CAT.TEMPERATURE_SENSOR, UNIT.CELSIUS, -80, 70) },
  { key: 'humidity', ...decimal(CAT.HUMIDITY_SENSOR, UNIT.PERCENT, 0, 100) },
  { key: 'pressure', ...decimal(CAT.PRESSURE_SENSOR, UNIT.HECTO_PASCAL, 800, 1100) },
  { key: 'wind_speed', ...decimal(CAT.SPEED_SENSOR, UNIT.KILOMETER_PER_HOUR, 0, 432) },
  { key: 'wind_gust', ...decimal(CAT.SPEED_SENSOR, UNIT.KILOMETER_PER_HOUR, 0, 432) },
  { key: 'wind_direction', ...degrees, min: 0, max: 359 },
  {
    key: 'rain_1h',
    ...decimal(CAT.PRECIPITATION_SENSOR, UNIT.MILLIMETER_PER_HOUR, 0, 500),
  },
  {
    key: 'rain_24h',
    ...decimal(CAT.PRECIPITATION_SENSOR, UNIT.MILLIMETER_PER_DAY, 0, 2000),
  },
  { key: 'last_heard', ...text },
  { key: 'comment', ...text },
  { key: 'last_message', ...text },
];

export const FEATURE_KEYS = FEATURES.map((f) => f.key);
export const WEATHER_KEYS = [
  'temperature',
  'humidity',
  'pressure',
  'wind_speed',
  'wind_gust',
  'wind_direction',
  'rain_1h',
  'rain_24h',
];

export function deviceIds(gladys, callsign) {
  return gladys.externalIds(DEVICE_TYPE, callsign);
}

/** The feature key of a feature external id (`...:station:F4ABC-9:speed` -> `speed`). */
export function featureKeyOf(externalId) {
  return externalId.slice(externalId.lastIndexOf(':') + 1);
}

/** The callsign of a device external id, or null. */
export function callsignOf(gladys, externalId) {
  const prefix = gladys.externalId(`${DEVICE_TYPE}:`);
  if (typeof externalId !== 'string' || !externalId.startsWith(prefix)) {
    return null;
  }
  const rest = externalId.slice(prefix.length);
  return rest.includes(':') ? rest.slice(0, rest.indexOf(':')) : rest;
}

/**
 * The feature keys a station has: those it reported (`station.keys`, which
 * also holds the features of its device already added in Gladys, home ones
 * included: a house read later or not at all never shrinks it), the home ones
 * with a position and a house, and always the last packet.
 */
export function featureKeysOf(station, { hasHouse }) {
  const keys = new Set(station.keys);
  keys.add('last_heard');
  if (hasHouse && keys.has('position')) {
    keys.add('distance_home');
    keys.add('at_home');
  }
  return FEATURE_KEYS.filter((key) => keys.has(key));
}

/**
 * @param {object} gladys
 * @param {object} station the hub's station record
 * @param {{ language: string, hasHouse: boolean }} options
 */
export function buildDevice(gladys, station, { language, hasHouse }) {
  const names = NAMES[language] ?? NAMES.en;
  const ids = deviceIds(gladys, station.callsign);
  const wanted = new Set(featureKeysOf(station, { hasHouse }));
  const features = FEATURES.filter((f) => wanted.has(f.key)).map(({ key, home, ...fields }) => {
    void home;
    return {
      name: names[key],
      external_id: ids.feature(key),
      selector: ids.feature(key),
      read_only: true,
      has_feedback: false,
      ...fields,
    };
  });
  return {
    name: station.callsign,
    external_id: ids.device,
    selector: ids.device,
    model: station.keys.has('temperature') ? 'APRS weather station' : 'APRS station',
    // Pushed by APRS-IS as the packets arrive: never polled.
    should_poll: false,
    features,
  };
}

/**
 * The states of a view, for the features the Gladys device has (`keys`).
 * @returns {{ device_feature_external_id: string, state?: number, text?: string }[]}
 */
export function buildStates(gladys, view, { language, keys }) {
  const ids = deviceIds(gladys, view.callsign);
  const states = [];
  const add = (key, value) => {
    if (!keys.has(key) || value === null || value === undefined) {
      return;
    }
    if (typeof value === 'string') {
      if (value !== '') {
        states.push({ device_feature_external_id: ids.feature(key), text: value });
      }
      return;
    }
    states.push({ device_feature_external_id: ids.feature(key), state: value });
  };

  if (view.position) {
    add('position', formatPosition(view.position));
  }
  if (view.distanceKm !== null) {
    add('distance_home', Math.round(view.distanceKm * 10) / 10);
  }
  if (view.atHome !== null) {
    add('at_home', view.atHome ? 1 : 0);
  }
  add('speed', view.speed);
  add('course', view.course);
  add('altitude', view.altitude);
  for (const key of WEATHER_KEYS) {
    add(key, view.weather[key]);
  }
  if (view.lastHeard !== null) {
    add('last_heard', formatTime(view.lastHeard, language, null));
  }
  add('comment', view.comment);
  if (view.lastMessage) {
    add('last_message', `${view.lastMessage.from}: ${view.lastMessage.text}`.slice(0, 250));
  }
  return states;
}
