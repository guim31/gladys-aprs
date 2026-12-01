// -----------------------------------------------------------------------------
// The SDK's fake Gladys, the app wired as in production, a fake APRS-IS server
// and a test clock. Every test of the hub starts here.
// -----------------------------------------------------------------------------

import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { createAprsIs, settle } from './fakeAprsIs.js';

// A located Gladys house (Paris, fictional).
export const HOUSE = {
  id: 'h1',
  name: 'Home',
  selector: 'home',
  latitude: 48.8566,
  longitude: 2.3522,
};

export const SELECTOR = 'test-integration';

export const deviceId = (callsign) => `ext:${SELECTOR}:station:${callsign}`;

export async function createWorld({
  config = { callsigns: 'F4ZZA-9, F4ZZB*, F4ZZE-WX' },
  houses = [HOUSE],
  devices = [],
  aprs = createAprsIs(),
  clock = { now: Date.parse('2026-12-01T08:43:00Z') },
  timings,
  clientTimings,
} = {}) {
  const gladys = createFakeGladys({ config, houses, devices });
  const app = registerHandlers(gladys, {
    connect: aprs.connect,
    now: () => clock.now,
    timings,
    clientTimings,
  });
  await gladys.connect();
  await app.ready;
  await settle();
  return { gladys, app, aprs, clock, hub: app.hub };
}

/** Adds every discovered device in Gladys, as the user would. */
export async function addAll(world) {
  for (const device of world.gladys.fake.discoveredDevices) {
    await world.gladys.fake.deviceCreated(device);
  }
  await settle();
}
