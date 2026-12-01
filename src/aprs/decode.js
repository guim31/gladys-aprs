// -----------------------------------------------------------------------------
// One APRS-IS line -> a plain packet the hub understands, or null.
//
// The APRS decoding itself (uncompressed, compressed and Mic-E positions,
// weather, status, messages) is js-aprs-fap, a port of the Perl Ham::APRS::FAP
// parser (MIT). Its units: km/h for the speed, meters for the altitude, and in
// `wx` degrees Celsius, m/s for the wind, hPa, mm of rain — some as strings.
// This module only keeps what Gladys shows, checks every value is plausible,
// and never throws: a line it cannot read is ignored.
//
// Objects and items (`;` and `)` packets) are dropped: their position is the
// one of the thing announced (a repeater, a balloon), not of the station that
// sent them. Third-party packets (`}`) too, for the same reason.
// -----------------------------------------------------------------------------

import fap from 'js-aprs-fap';

const parser = new fap.aprsParser();

const MAX_TEXT = 250;

// Telemetry definitions travel as messages a station sends to itself.
const TELEMETRY_MESSAGE = /^(PARM|UNIT|EQNS|BITS)\./;

const finite = (value) => {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return typeof number === 'number' && Number.isFinite(number) ? number : null;
};

const within = (value, min, max) => (value !== null && value >= min && value <= max ? value : null);

const round = (value, digits) => {
  if (value === null) {
    return null;
  }
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

function cleanText(value) {
  if (typeof value !== 'string') {
    return '';
  }
  // Control characters and the replacement character of broken UTF-8.
  return (
    value
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f�]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, MAX_TEXT)
  );
}

/**
 * Mic-E comments start with a radio type code (`>` Kenwood TH-D7, `]` TM-D700,
 * `` ` `` and `'` for others) and may end with its suffix (`=`, `^`, `_x`...).
 */
function cleanMicEComment(comment) {
  return comment
    .replace(/^[>\]`']/, '')
    .replace(/(_.|[=^~])$/, '')
    .trim();
}

function weatherOf(wx) {
  if (!wx || typeof wx !== 'object') {
    return null;
  }
  const weather = {
    temperature: round(within(finite(wx.temp), -80, 70), 1),
    humidity: within(finite(wx.humidity), 0, 100),
    pressure: round(within(finite(wx.pressure), 800, 1100), 1),
    wind_speed: round(within(finite(wx.wind_speed), 0, 120), 1),
    wind_gust: round(within(finite(wx.wind_gust), 0, 120), 1),
    wind_direction: within(finite(wx.wind_direction), 0, 360),
    rain_1h: round(within(finite(wx.rain_1h), 0, 500), 1),
    rain_24h: round(within(finite(wx.rain_24h), 0, 2000), 1),
  };
  // m/s -> km/h, as Gladys shows wind speeds.
  for (const key of ['wind_speed', 'wind_gust']) {
    if (weather[key] !== null) {
      weather[key] = round(weather[key] * 3.6, 1);
    }
  }
  if (weather.wind_direction !== null) {
    weather.wind_direction = Math.round(weather.wind_direction) % 360;
  }
  return Object.values(weather).some((value) => value !== null) ? weather : null;
}

function positionOf(packet) {
  const latitude = within(finite(packet.latitude), -90, 90);
  const longitude = within(finite(packet.longitude), -180, 180);
  // 0,0 is the "no fix" of many trackers.
  if (latitude === null || longitude === null || (latitude === 0 && longitude === 0)) {
    return null;
  }
  return { latitude: round(latitude, 5), longitude: round(longitude, 5) };
}

/**
 * @param {string} line one line of APRS-IS, without its line break
 * @returns {null | {
 *   from: string,
 *   position: { latitude: number, longitude: number } | null,
 *   speed: number | null, course: number | null, altitude: number | null,
 *   comment: string, weather: object | null,
 *   message: { to: string, text: string, id: string } | null,
 * }}
 */
export function decodeLine(line) {
  if (typeof line !== 'string' || line === '' || line.startsWith('#')) {
    return null;
  }
  let packet;
  try {
    packet = parser.parseaprs(line);
  } catch {
    return null;
  }
  if (!packet || packet.resultCode || typeof packet.sourceCallsign !== 'string') {
    return null;
  }
  if (packet.objectname !== undefined || packet.itemname !== undefined) {
    return null;
  }
  // A third-party packet (`}`) carries another station's packet: the decoder
  // gives its position to the igate or digipeater that forwarded it.
  if (typeof packet.body === 'string' && packet.body.startsWith('}')) {
    return null;
  }
  const from = packet.sourceCallsign.trim().toUpperCase();
  if (!from) {
    return null;
  }

  if (packet.type === 'message') {
    const to = typeof packet.destination === 'string' ? packet.destination.trim() : '';
    const text = cleanText(packet.message);
    if (
      !to ||
      !text ||
      packet.messageAck !== undefined ||
      packet.messageReject !== undefined ||
      TELEMETRY_MESSAGE.test(text) ||
      to.toUpperCase() === from
    ) {
      return null;
    }
    return {
      from,
      position: null,
      speed: null,
      course: null,
      altitude: null,
      comment: '',
      weather: null,
      message: { to: to.toUpperCase(), text, id: String(packet.messageId ?? '') },
    };
  }

  const position = positionOf(packet);
  const weather = weatherOf(packet.wx);
  let comment = cleanText(packet.type === 'status' ? packet.status : packet.comment);
  if (packet.format === 'mice') {
    comment = cleanMicEComment(comment);
  }
  // A course of 0 means "unknown" in the APRS position formats (360 is north).
  const course = within(finite(packet.course), 1, 360);
  const result = {
    from,
    position,
    speed: position ? round(within(finite(packet.speed), 0, 2000), 1) : null,
    course: position && course !== null ? Math.round(course) % 360 : null,
    altitude: position ? round(within(finite(packet.altitude), -500, 50000), 0) : null,
    comment,
    weather,
    message: null,
  };
  if (!position && !weather && !comment) {
    return null;
  }
  return result;
}
