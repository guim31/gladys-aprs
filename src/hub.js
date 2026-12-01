// -----------------------------------------------------------------------------
// The APRS hub: the APRS-IS link, the stations heard, their Gladys devices and
// states, the scene events, the widget nudges and the connection status.
//
// Everything arrives pushed by APRS-IS (one packet per line): the devices are
// published with should_poll: false, and onPoll only re-sends what is known.
// Only changed values are published, with a heartbeat every 12 h at most so
// the front never shows "no recent value" for a parked car or a quiet station.
//
// A station is followed when its callsign matches the configured list (exact
// or `PREFIX*`); a message is kept when it is addressed to such a callsign.
// The server filter already does this selection; the hub checks it again, as
// a server is free to send more.
// -----------------------------------------------------------------------------

import { readFileSync } from 'node:fs';
import { createLogger } from '@gladysassistant/integration-sdk';
import { AprsIsError, AprsIsLink, DEFAULT_TIMINGS, openSession } from './aprs/client.js';
import { decodeLine } from './aprs/decode.js';
import { filterOf, isConfigured, isTracked } from './config.js';
import {
  buildDevice,
  buildStates,
  callsignOf,
  deviceIds,
  featureKeyOf,
  FEATURE_KEYS,
  WEATHER_KEYS,
} from './devices.js';
import {
  ACTION_ERRORS,
  formatTime,
  INIT_FAILED,
  messageOf,
  STATUS_TEXT,
  TEST_TEXT,
} from './texts.js';

const logger = createLogger({ name: 'aprs-hub' });

const VERSION = (() => {
  try {
    const manifest = JSON.parse(
      readFileSync(new URL('../gladys-assistant-integration.json', import.meta.url), 'utf8'),
    );
    return String(manifest.version);
  } catch {
    return '1';
  }
})();

// Scene trigger keys (manifest `scene_triggers`).
export const TRIGGERS = {
  arrival: 'home_arrival',
  departure: 'home_departure',
  message: 'message_received',
};

export const WIDGET_KEY = 'stations';

// A wildcard can match a crowd: beyond this, new stations are ignored.
export const MAX_STATIONS = 50;

export const DEFAULT_HUB_TIMINGS = {
  heartbeatCheck: 30 * 60_000,
  heartbeat: 11.5 * 60 * 60_000, // checked every 30 min: at most 12 h
  widgetGap: 10_000, // requestWidgetRefresh is dropped beyond one call per 10 s
  messageMemory: 30 * 60_000, // a message sent again (no ack) fires once
  houseRefresh: 60 * 60_000,
};

const EARTH_RADIUS_KM = 6371.0088;

/** Great-circle distance in kilometers. */
export function haversineKm(a, b) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLon = rad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) * Math.cos(rad(b.latitude)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

/** Throws the four languages of an ACTION_ERRORS entry (red in Gladys). */
export function fail(key) {
  throw new ActionFailure(messageOf(ACTION_ERRORS, key));
}

function newStation(callsign) {
  return {
    callsign,
    keys: new Set(),
    position: null,
    speed: null,
    course: null,
    altitude: null,
    comment: '',
    weather: Object.fromEntries(WEATHER_KEYS.map((key) => [key, null])),
    lastHeard: null,
    lastMessage: null,
    atHome: null,
  };
}

export class Hub {
  constructor({ gladys, timings, clientTimings, connect, now }) {
    this.gladys = gladys;
    this.timings = { ...DEFAULT_HUB_TIMINGS, ...timings };
    this.clientTimings = clientTimings;
    this.connect = connect;
    this.now = now ?? (() => Date.now());
    this.config = null;
    this.stations = new Map();
    this.house = null;
    this.link = null;
    this.server = null;
    this.problem = null;
    this.reported = undefined;
    this.lastDevicesSignature = null;
    this.publishFailing = false;
    this.messages = new Map();
    this.lastWidgetRefresh = 0;
    this.widgetTimer = null;
    this.timers = [];
    this.queue = Promise.resolve();
    this.stopped = false;
    this.overflowWarned = false;
    this.everUp = false;
  }

  // --- lifecycle -------------------------------------------------------------

  async start(config) {
    this.config = config;
    this.#restoreStations();
    await this.#readHouse();
    this.#every(this.timings.heartbeatCheck, () =>
      this.#serialized(async () => {
        // A refused publication of the devices is sent again here.
        await this.publishDevices();
        await this.publishAllStates({ heartbeat: this.timings.heartbeat });
      }),
    );
    this.#every(this.timings.houseRefresh, () => this.#serialized(() => this.#refreshHouse()));
    await this.#serialized(() => this.publishDevices({ force: true }));
    await this.#serialized(() => this.publishAllStates());
    this.#connect();
  }

  /** Gladys restarted: it may have lost what was published. */
  async resync(config) {
    await this.reconfigure(config);
  }

  async reconfigure(config) {
    const previous = this.config;
    this.config = config;
    const linkChanged =
      !previous ||
      JSON.stringify([previous.patterns, previous.login, previous.server]) !==
        JSON.stringify([config.patterns, config.login, config.server]);
    for (const callsign of [...this.stations.keys()]) {
      if (!isTracked(callsign, config.patterns) && !this.#createdDevice(callsign)) {
        this.stations.delete(callsign);
      }
    }
    await this.#readHouse();
    await this.#serialized(async () => {
      this.#updateHome();
      await this.publishDevices({ force: true });
      await this.publishAllStates();
    });
    if (linkChanged) {
      this.#connect();
    }
    this.refreshWidget({ now: true });
  }

  stop() {
    this.stopped = true;
    this.link?.stop();
    this.link = null;
    for (const timer of this.timers) {
      clearInterval(timer);
    }
    this.timers = [];
    clearTimeout(this.widgetTimer);
  }

  #every(period, fn) {
    const timer = setInterval(() => {
      Promise.resolve(fn()).catch((err) => logger.debug(`Timer task failed: ${err.message}`));
    }, period);
    timer.unref?.();
    this.timers.push(timer);
  }

  /** One publication at a time: states, devices and events keep their order. */
  #serialized(fn) {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => {});
    return run;
  }

  // --- APRS-IS link ----------------------------------------------------------

  #connect() {
    this.link?.stop();
    this.link = null;
    this.server = null;
    if (!this.config.server) {
      this.#reportStatus('invalid_server');
      return;
    }
    if (!isConfigured(this.config)) {
      this.#reportStatus('not_configured');
      return;
    }
    if (this.config.invalidCallsigns.length > 0) {
      logger.warn(`Ignored entries, not callsigns: ${this.config.invalidCallsigns.join(', ')}`);
    }
    if (this.config.droppedCallsigns.length > 0) {
      logger.warn(
        `Only 20 entries are followed: ${this.config.droppedCallsigns.join(', ')} ignored`,
      );
    }
    const link = new AprsIsLink({
      host: this.config.server.host,
      port: this.config.server.port,
      login: this.config.login,
      version: VERSION,
      filter: filterOf(this.config.patterns),
      timings: this.clientTimings,
      connect: this.connect,
      now: this.now,
    });
    link.on('up', ({ server }) => this.#up(server));
    link.on('down', (err) => this.#down(err));
    link.on('line', (line) => this.handleLine(line));
    this.link = link;
    link.start();
  }

  #up(server) {
    this.server = server;
    this.everUp = true;
    const { host, port } = this.config.server;
    logger.info(
      `${this.problem ? 'Back on' : 'Connected to'} APRS-IS ${host}:${port} (server ${server}), following ${this.config.patterns.join(', ')}`,
    );
    this.problem = null;
    this.#reportStatus(null);
  }

  #down(err) {
    this.server = null;
    const code = err instanceof AprsIsError && err.code === 'refused' ? 'refused' : 'unreachable';
    if (this.problem === null) {
      // One line per outage, not one per attempt.
      logger.warn(
        `${this.everUp ? 'APRS-IS link lost' : 'Cannot reach APRS-IS'}: ${err.message}. Reconnecting.`,
      );
    } else {
      logger.debug(`APRS-IS still down: ${err.message}`);
    }
    this.problem = code;
    this.#reportStatus(code);
  }

  /** One line of APRS-IS (exported for the tests through the hub). */
  handleLine(line) {
    const packet = decodeLine(line);
    if (!packet) {
      return;
    }
    if (packet.message) {
      if (isTracked(packet.message.to, this.config.patterns)) {
        this.#serialized(() => this.#applyMessage(packet)).catch((err) =>
          logger.debug(`Message not handled: ${err.message}`),
        );
      }
      return;
    }
    if (isTracked(packet.from, this.config.patterns)) {
      this.#serialized(() => this.#applyPacket(packet)).catch((err) =>
        logger.debug(`Packet not handled: ${err.message}`),
      );
    }
  }

  // --- stations --------------------------------------------------------------

  /** The station of a callsign, created on first sight (null beyond the cap). */
  #station(callsign) {
    let station = this.stations.get(callsign);
    if (!station) {
      if (this.stations.size >= MAX_STATIONS) {
        if (!this.overflowWarned) {
          this.overflowWarned = true;
          logger.warn(
            `More than ${MAX_STATIONS} stations match the callsigns: ${callsign} and the next are ignored. Narrow the wildcards.`,
          );
        }
        return null;
      }
      station = newStation(callsign);
      this.stations.set(callsign, station);
      logger.info(`New APRS station heard: ${callsign}`);
    }
    return station;
  }

  async #applyPacket(packet) {
    const station = this.#station(packet.from);
    if (!station) {
      return;
    }
    const before = station.keys.size;
    station.lastHeard = this.now();
    if (packet.position) {
      station.position = packet.position;
      station.keys.add('position');
      // Speed and course belong to this position: a fixed station has none.
      station.speed = packet.speed;
      station.course = packet.course;
      if (packet.speed !== null) station.keys.add('speed');
      if (packet.course !== null) station.keys.add('course');
      if (packet.altitude !== null) {
        station.altitude = packet.altitude;
        station.keys.add('altitude');
      }
    }
    if (packet.weather) {
      for (const key of WEATHER_KEYS) {
        if (packet.weather[key] !== null) {
          station.weather[key] = packet.weather[key];
          station.keys.add(key);
        }
      }
    }
    if (packet.comment) {
      station.comment = packet.comment;
      station.keys.add('comment');
    }
    logger.debug(`Packet from ${station.callsign}`);
    const homeChanged = this.#updateStationHome(station);
    if (station.keys.size !== before || this.lastDevicesSignature === null) {
      await this.publishDevices();
    }
    await this.#publish(this.#statesOf(station));
    // The event after the states: a scene it starts reads the new "at home".
    if (homeChanged.event) {
      await this.#sceneEvent(homeChanged.event, station, {
        time: formatTime(station.lastHeard, this.config.language, this.now()),
        distance_km: Math.round(this.view(station).distanceKm * 10) / 10,
      });
    }
    if (homeChanged.changed || station.keys.size !== before) {
      this.refreshWidget();
    }
  }

  async #applyMessage(packet) {
    const { to, text, id } = packet.message;
    const now = this.now();
    for (const [key, time] of this.messages) {
      if (now - time > this.timings.messageMemory) {
        this.messages.delete(key);
      }
    }
    // A message with an id is sent again until acknowledged: one event. One
    // without an id ("73", "OK") may be repeated on purpose: one minute only.
    const key = `${packet.from}>${to}:${id}:${text}`;
    const seen = this.messages.get(key);
    if (seen !== undefined && (id !== '' || now - seen < 60_000)) {
      return;
    }
    this.messages.set(key, now);
    const station = this.#station(to);
    if (!station) {
      return;
    }
    const before = station.keys.size;
    station.lastMessage = { from: packet.from, text, time: now };
    station.keys.add('last_message');
    logger.debug(`Message from ${packet.from} to ${to}`);
    if (station.keys.size !== before || this.lastDevicesSignature === null) {
      await this.publishDevices();
    }
    await this.#publish(this.#statesOf(station));
    await this.#sceneEvent(TRIGGERS.message, station, {
      from: packet.from,
      text,
      time: formatTime(now, this.config.language, now),
    });
    this.refreshWidget();
  }

  /** The stations of the devices already added in Gladys, with their features. */
  #restoreStations() {
    for (const device of this.gladys.devices ?? []) {
      const callsign = callsignOf(this.gladys, device.external_id);
      if (!callsign || this.stations.has(callsign)) {
        continue;
      }
      const station = newStation(callsign);
      for (const feature of device.features ?? []) {
        const key = featureKeyOf(feature.external_id);
        if (FEATURE_KEYS.includes(key)) {
          station.keys.add(key);
        }
      }
      this.stations.set(callsign, station);
    }
  }

  #createdDevice(callsign) {
    const id = deviceIds(this.gladys, callsign).device;
    return (this.gladys.devices ?? []).find((device) => device.external_id === id) ?? null;
  }

  /** The station of a device external id (any device of this integration). */
  stationOf(externalId) {
    const callsign = callsignOf(this.gladys, externalId);
    return callsign ? (this.stations.get(callsign) ?? null) : null;
  }

  /** What the devices, the widget and the scene action show of a station. */
  view(station) {
    const created = this.#createdDevice(station.callsign);
    const distanceKm =
      station.position && this.house ? haversineKm(station.position, this.house) : null;
    return {
      callsign: station.callsign,
      name: created?.name || station.callsign,
      position: station.position,
      distanceKm,
      atHome: station.atHome,
      status: station.atHome === null ? 'unknown' : station.atHome ? 'home' : 'away',
      speed: station.speed,
      course: station.course,
      altitude: station.altitude,
      weather: station.weather,
      comment: station.comment,
      lastHeard: station.lastHeard,
      lastMessage: station.lastMessage,
    };
  }

  // --- home ------------------------------------------------------------------

  async #readHouse() {
    let houses;
    try {
      houses = await this.gladys.getHouses();
    } catch (err) {
      logger.warn(`Cannot read the Gladys houses (${err.message}): retried later`);
      return;
    }
    const located = (houses ?? []).filter(
      (house) => typeof house.latitude === 'number' && typeof house.longitude === 'number',
    );
    const wanted = this.config.house.toLowerCase();
    const house =
      (wanted && located.find((h) => String(h.name).toLowerCase() === wanted)) || located[0];
    if (wanted && house && String(house.name).toLowerCase() !== wanted) {
      logger.warn(`No located Gladys house named "${this.config.house}", using "${house.name}"`);
    }
    this.house = house
      ? { name: house.name, latitude: house.latitude, longitude: house.longitude }
      : null;
  }

  async #refreshHouse() {
    const before = JSON.stringify(this.house);
    await this.#readHouse();
    if (JSON.stringify(this.house) !== before) {
      this.#updateHome();
      await this.publishDevices();
      await this.publishAllStates();
    }
  }

  #updateHome() {
    for (const station of this.stations.values()) {
      this.#updateStationHome(station, { initial: true });
    }
  }

  /**
   * Recomputes "at home", and says which event the change is: arrival or
   * departure. A station at home only leaves beyond 1.25 times the radius, so
   * a parked tracker on the edge does not flap with the GPS jitter. The first
   * position after a start, a house change or a configuration change is a
   * reference, not a move (`initial`).
   * @returns {{ changed: boolean, event: string | null }}
   */
  #updateStationHome(station, { initial = false } = {}) {
    const previous = station.atHome;
    if (!station.position || !this.house) {
      station.atHome = null;
    } else {
      const meters = haversineKm(station.position, this.house) * 1000;
      const radius = this.config.homeRadius;
      station.atHome = previous === true && !initial ? meters <= radius * 1.25 : meters <= radius;
    }
    const changed = previous !== station.atHome;
    const event =
      !initial && changed && previous !== null && station.atHome !== null
        ? station.atHome
          ? TRIGGERS.arrival
          : TRIGGERS.departure
        : null;
    return { changed, event };
  }

  async #sceneEvent(key, station, data) {
    const event = {
      device: deviceIds(this.gladys, station.callsign).device,
      station: this.view(station).name,
      ...data,
    };
    logger.debug(`Scene event ${key} for ${station.callsign}`);
    try {
      await this.gladys.publishSceneEvent(key, event);
    } catch (err) {
      logger.warn(`Scene event ${key} refused by Gladys (${err.message})`);
    }
  }

  // --- Gladys publishing -----------------------------------------------------

  /** The discovered devices; only sent again when their structure changed. */
  async publishDevices({ force = false } = {}) {
    const hasHouse = this.house !== null;
    const devices = [...this.stations.values()]
      .sort((a, b) => a.callsign.localeCompare(b.callsign))
      .map((station) =>
        buildDevice(this.gladys, station, { language: this.config.language, hasHouse }),
      );
    const signature = JSON.stringify(devices);
    if (!force && signature === this.lastDevicesSignature) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.lastDevicesSignature = signature;
    } catch (err) {
      logger.warn(`Devices not accepted by Gladys (${err.message}), sent again next time`);
    }
  }

  /** The states of one station, for the features its Gladys device has. */
  #statesOf(station) {
    const created = this.#createdDevice(station.callsign);
    if (!created) {
      return [];
    }
    const keys = new Set((created.features ?? []).map((f) => featureKeyOf(f.external_id)));
    return buildStates(this.gladys, this.view(station), {
      language: this.config.language,
      keys,
    });
  }

  async publishAllStates(options) {
    const states = [...this.stations.values()].flatMap((station) => this.#statesOf(station));
    await this.#publish(states, options);
  }

  async #publish(states, options) {
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, options);
      if (this.publishFailing) {
        this.publishFailing = false;
        logger.info('Gladys accepts the states again');
      }
    } catch (err) {
      if (!this.publishFailing) {
        this.publishFailing = true;
        logger.warn(`States not accepted by Gladys (${err.message}), sent again next time`);
      } else {
        logger.debug(`States still refused (${err.message})`);
      }
    }
  }

  /** A device was added in Gladys: all its states, and the widget. */
  async onDeviceCreated(device) {
    await this.#serialized(async () => {
      const station = this.stationOf(device?.external_id);
      if (station) {
        this.gladys.forgetPublishedStates?.(device.external_id);
        await this.#publish(this.#statesOf(station));
      }
    });
    this.refreshWidget({ now: true });
  }

  /** onPoll fallback (the devices say should_poll: false). */
  async poll(device) {
    const station = this.stationOf(device?.external_id);
    if (station) {
      await this.#serialized(() => this.#publish(this.#statesOf(station)));
    }
  }

  async scan() {
    await this.#serialized(() => this.publishDevices({ force: true }));
  }

  /** requestWidgetRefresh, at most once every 10 s (later calls are merged). */
  refreshWidget({ now = false } = {}) {
    if (this.stopped) {
      return;
    }
    const wait = this.lastWidgetRefresh + this.timings.widgetGap - this.now();
    // `now` is only a wish: the core drops a nudge within 10 s of the last.
    void now;
    if (wait <= 0) {
      clearTimeout(this.widgetTimer);
      this.widgetTimer = null;
      this.lastWidgetRefresh = this.now();
      Promise.resolve(this.gladys.requestWidgetRefresh(WIDGET_KEY)).catch(() => {});
      return;
    }
    if (!this.widgetTimer) {
      this.widgetTimer = setTimeout(() => {
        this.widgetTimer = null;
        this.refreshWidget();
      }, wait);
      this.widgetTimer.unref?.();
    }
  }

  // --- connection status -----------------------------------------------------

  async #reportStatus(code) {
    if (this.reported === code) {
      return;
    }
    this.reported = code;
    try {
      if (code === null) {
        await this.gladys.setConnectionStatus(true);
      } else {
        await this.gladys.setConnectionStatus(false, messageOf(STATUS_TEXT, code));
      }
    } catch (err) {
      this.reported = undefined;
      logger.debug(`Connection status not sent (${err.message})`);
    }
  }

  async reportInitFailed() {
    await this.gladys.setConnectionStatus(false, INIT_FAILED).catch(() => {});
  }

  // --- "Test the connection" button -------------------------------------------

  async testReport() {
    const config = this.config;
    if (!config.server) {
      fail('invalid_server');
    }
    if (!isConfigured(config)) {
      fail('not_configured');
    }
    let session;
    try {
      session = await openSession({
        host: config.server.host,
        port: config.server.port,
        login: config.login,
        version: VERSION,
        filter: filterOf(config.patterns),
        timings: { ...DEFAULT_TIMINGS, ...this.clientTimings },
        connect: this.connect,
        onLine: () => {},
      });
    } catch (err) {
      logger.info(`Connection test failed: ${err.message}`);
      fail(err.code === 'refused' ? 'refused' : 'unreachable');
    }
    session.socket.destroy();
    logger.info(`Connection test passed (server ${session.server})`);
    const heard = [...this.stations.values()].filter((s) => s.lastHeard !== null).length;
    return Object.fromEntries(
      Object.entries(TEST_TEXT).map(([language, t]) => [language, t.ok(session.server, heard)]),
    );
  }
}
