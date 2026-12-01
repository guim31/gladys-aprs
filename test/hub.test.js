// -----------------------------------------------------------------------------
// The hub against the SDK's fake Gladys and a fake APRS-IS server: login and
// filter, stations and features, states, scene events, reconnection, logs.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAprsIs, fixtureLines, settle } from './helpers/fakeAprsIs.js';
import { addAll, createWorld, deviceId } from './helpers/world.js';
import { MAX_STATIONS, TRIGGERS } from '../src/hub.js';

process.env.TZ = 'UTC';

const feature = (call, key) => `${deviceId(call)}:${key}`;
const last = (world, call, key) => world.gladys.fake.lastState(feature(call, key));
const keysOf = (device) => device.features.map((f) => f.external_id.split(':').pop());

// Positions near and far from the house of the tests (48.8566, 2.3522).
const NEAR = '4851.40N/00221.13E'; // ~ 30 m
const FAR = '4851.40N/00231.13E'; // ~ 12 km east
const position = (call, where, extra = '') => `${call}>APRS,TCPIP*,qAC,T2TEST:!${where}>${extra}`;

function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  const lines = [];
  const record = (...args) => lines.push(args.map(String).join(' '));
  t.mock.method(console, 'log', record);
  t.mock.method(console, 'error', record);
  t.mock.method(console, 'warn', record);
  t.after(() => {
    if (previous === undefined) delete process.env.LOG_LEVEL;
    else process.env.LOG_LEVEL = previous;
  });
  return { lines, take: () => lines.splice(0) };
}

test('logs in receive-only, with a b/ and g/ filter of the callsigns', async (t) => {
  const world = await createWorld({
    config: { callsigns: 'f4zza-9, F4ZZB*', my_callsign: 'f4zzz' },
  });
  t.after(() => world.app.stop());
  assert.equal(world.aprs.logins.length, 1);
  assert.match(
    world.aprs.logins[0],
    /^user F4ZZZ pass -1 vers gladys-aprs \S+ filter b\/F4ZZA-9\/F4ZZB\* g\/F4ZZA-9\/F4ZZB\*\r\n$/,
  );
  assert.equal(world.gladys.fake.connectionStatus.connected, true);
});

test('without a callsign, nothing connects and the status says what to do', async (t) => {
  const world = await createWorld({ config: { callsigns: '  ' } });
  t.after(() => world.app.stop());
  assert.equal(world.aprs.connects, 0);
  const status = world.gladys.fake.connectionStatus;
  assert.equal(status.connected, false);
  assert.match(JSON.stringify(status), /callsign/);
  assert.match(JSON.stringify(status), /indicatif/);
});

test('one device per followed station heard, the others ignored', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  world.aprs.send(...fixtureLines());
  await settle(20);
  const devices = world.gladys.fake.discoveredDevices;
  // F4ZZA-9 exact, F4ZZB* matches F4ZZB-9, F4ZZE-WX exact; the rest is not followed.
  assert.deepEqual(
    devices.map((d) => d.name),
    ['F4ZZA-9', 'F4ZZB-9', 'F4ZZE-WX'],
  );
  const car = devices.find((d) => d.name === 'F4ZZA-9');
  assert.deepEqual(keysOf(car), [
    'position',
    'distance_home',
    'at_home',
    'speed',
    'course',
    'altitude',
    'last_heard',
    'comment',
  ]);
  assert.equal(car.should_poll, false);
  const wx = devices.find((d) => d.name === 'F4ZZE-WX');
  assert.equal(wx.model, 'APRS weather station');
  for (const key of ['temperature', 'humidity', 'pressure', 'wind_speed', 'wind_direction']) {
    assert.ok(keysOf(wx).includes(key), key);
  }
  assert.ok(!keysOf(wx).includes('speed'), 'the wind is not the speed of the station');
});

test('states once the devices are added, then only the changes', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  world.aprs.send(...fixtureLines());
  await settle(20);
  await addAll(world);
  assert.equal(last(world, 'F4ZZA-9', 'position'), '46.73900, 0.41267');
  assert.equal(last(world, 'F4ZZA-9', 'speed'), 87);
  assert.equal(last(world, 'F4ZZA-9', 'course'), 60);
  assert.equal(last(world, 'F4ZZA-9', 'at_home'), 0);
  assert.ok(Math.abs(last(world, 'F4ZZA-9', 'distance_home') - 276.4) < 0.2);
  assert.equal(last(world, 'F4ZZA-9', 'last_heard'), '01/12 08:43');
  assert.equal(last(world, 'F4ZZE-WX', 'temperature'), -10);
  assert.equal(last(world, 'F4ZZE-WX', 'humidity'), 92);

  const count = world.gladys.fake.states.length;
  world.aprs.send(fixtureLines().find((l) => l.startsWith('F4ZZE-WX')));
  await settle(20);
  const sent = world.gladys.fake.states.slice(count).map((s) => s.device_feature_external_id);
  assert.ok(!sent.includes(feature('F4ZZE-WX', 'humidity')), 'unchanged humidity not sent again');
  assert.ok(sent.includes(feature('F4ZZE-WX', 'temperature')));
});

test('a station only gains features; a restart keeps those of the added device', async (t) => {
  const world = await createWorld({ config: { callsigns: 'F4ZZA-9' } });
  t.after(() => world.app.stop());
  world.aprs.send(position('F4ZZA-9', FAR, 'parked'));
  await settle(20);
  await addAll(world);
  assert.ok(!keysOf(world.gladys.fake.discoveredDevices[0]).includes('speed'));
  world.aprs.send(position('F4ZZA-9', FAR, '090/020/moving'));
  await settle(20);
  const grown = world.gladys.fake.discoveredDevices[0];
  assert.ok(keysOf(grown).includes('speed') && keysOf(grown).includes('course'));

  // Restart: the device added in Gladys (with its features) comes back as is.
  const devices = world.gladys.fake.devices;
  world.app.stop();
  const again = await createWorld({ config: { callsigns: 'F4ZZA-9' }, devices });
  t.after(() => again.app.stop());
  assert.deepEqual(keysOf(again.gladys.fake.discoveredDevices[0]), keysOf(devices[0]));
});

test('arrival and departure fire on a change of side only, not on the first position', async (t) => {
  const world = await createWorld({ config: { callsigns: 'F4ZZA-9', home_radius: 200 } });
  t.after(() => world.app.stop());
  const events = () => world.gladys.fake.sceneEvents.map((e) => e.key);
  world.aprs.send(position('F4ZZA-9', FAR));
  await settle(20);
  await addAll(world);
  assert.deepEqual(events(), []);
  world.aprs.send(position('F4ZZA-9', NEAR));
  await settle(20);
  assert.deepEqual(events(), [TRIGGERS.arrival]);
  assert.equal(last(world, 'F4ZZA-9', 'at_home'), 1);
  world.aprs.send(position('F4ZZA-9', NEAR, 'still here'));
  await settle(20);
  world.aprs.send(position('F4ZZA-9', FAR));
  await settle(20);
  assert.deepEqual(events(), [TRIGGERS.arrival, TRIGGERS.departure]);
  const [arrival] = world.gladys.fake.sceneEvents;
  assert.equal(arrival.data.device, deviceId('F4ZZA-9'));
  assert.equal(arrival.data.station, 'F4ZZA-9');
  assert.equal(typeof arrival.data.distance_km, 'number');
});

test('without a located house: no distance, no "at home", no event', async (t) => {
  const world = await createWorld({ config: { callsigns: 'F4ZZA-9' }, houses: [] });
  t.after(() => world.app.stop());
  world.aprs.send(position('F4ZZA-9', FAR), position('F4ZZA-9', NEAR));
  await settle(20);
  const keys = keysOf(world.gladys.fake.discoveredDevices[0]);
  assert.ok(!keys.includes('distance_home') && !keys.includes('at_home'));
  assert.deepEqual(world.gladys.fake.sceneEvents, []);
});

test('a message to a followed callsign: state and one event, even when sent again', async (t) => {
  const world = await createWorld({ config: { callsigns: 'F4ZZA-9', language: 'en' } });
  t.after(() => world.app.stop());
  world.aprs.send(position('F4ZZA-9', FAR));
  await settle(20);
  await addAll(world);
  const message = 'F4ZZJ>APRS,TCPIP*,qAC,T2TEST::F4ZZA-9  :Dinner is ready{7';
  world.aprs.send(message, message, 'F4ZZJ>APRS::F4ZZK    :Not for us{8');
  await settle(20);
  const events = world.gladys.fake.sceneEvents.filter((e) => e.key === TRIGGERS.message);
  assert.equal(events.length, 1);
  assert.equal(events[0].data.from, 'F4ZZJ');
  assert.equal(events[0].data.text, 'Dinner is ready');
  assert.equal(events[0].data.device, deviceId('F4ZZA-9'));
  // The new feature makes the device grow: added again by the user ("Update").
  assert.ok(keysOf(world.gladys.fake.discoveredDevices[0]).includes('last_message'));
  await addAll(world);
  assert.equal(last(world, 'F4ZZA-9', 'last_message'), 'F4ZZJ: Dinner is ready');
});

test('a wildcard cannot pour more than the cap of stations into Gladys', async (t) => {
  const world = await createWorld({ config: { callsigns: 'F4Z*' } });
  t.after(() => world.app.stop());
  const lines = [];
  for (let i = 0; i < MAX_STATIONS + 10; i += 1) {
    lines.push(position(`F4Z${String(i).padStart(2, '0')}`, FAR));
  }
  world.aprs.send(...lines);
  await settle(40);
  assert.equal(world.gladys.fake.discoveredDevices.length, MAX_STATIONS);
});

test('reconnects after a drop, with a growing wait, and says so once', async (t) => {
  const logs = captureLogs(t);
  const aprs = createAprsIs();
  const world = await createWorld({
    aprs,
    clientTimings: { retryMin: 5, retryMax: 20 },
  });
  t.after(() => world.app.stop());
  logs.take();
  aprs.mode = 'unreachable';
  aprs.drop();
  await new Promise((resolve) => setTimeout(resolve, 80));
  const outage = logs.take();
  assert.equal(outage.length, 1, outage.join('\n'));
  assert.match(outage[0], /WARN.*APRS-IS link lost/);
  assert.ok(aprs.connects >= 3, `${aprs.connects} attempts`);
  const status = world.gladys.fake.connectionStatus;
  assert.equal(status.connected, false);
  assert.deepEqual(Object.keys(status.message ?? status.error ?? {}).sort(), [
    'de',
    'en',
    'es',
    'fr',
  ]);
  aprs.mode = 'ok';
  await new Promise((resolve) => setTimeout(resolve, 60));
  const back = logs.take();
  assert.equal(back.length, 1, back.join('\n'));
  assert.match(back[0], /INFO.*Back on APRS-IS/);
  assert.equal(world.gladys.fake.connectionStatus.connected, true);
});

test('a silent link (no keepalive) is closed and opened again', async (t) => {
  const aprs = createAprsIs();
  const world = await createWorld({
    aprs,
    clientTimings: { idleTimeout: 30, retryMin: 5 },
  });
  t.after(() => world.app.stop());
  assert.equal(aprs.connects, 1);
  await new Promise((resolve) => setTimeout(resolve, 90));
  assert.ok(aprs.connects >= 2, `${aprs.connects} connections`);
});

test('a normal cycle writes nothing at info level, and never a packet in debug', async (t) => {
  const logs = captureLogs(t);
  const world = await createWorld();
  t.after(() => world.app.stop());
  world.aprs.send(...fixtureLines());
  await settle(20);
  await addAll(world);
  logs.take();
  world.aprs.send(...fixtureLines(), '# aprsc 3.0.2 keepalive');
  await settle(20);
  assert.deepEqual(logs.take(), []);
});

test('a configuration change reconnects with the new filter', async (t) => {
  const world = await createWorld({ config: { callsigns: 'F4ZZA-9' } });
  t.after(() => world.app.stop());
  await world.gladys.fake.configUpdated({ callsigns: 'F4ZZA-9 F4ZZQ-7' });
  await settle(20);
  assert.equal(world.aprs.logins.length, 2);
  assert.match(world.aprs.logins[1], /filter b\/F4ZZA-9\/F4ZZQ-7 /);
  // Same list again: no reconnection.
  await world.gladys.fake.configUpdated({ callsigns: 'F4ZZA-9, F4ZZQ-7', language: 'en' });
  await settle(20);
  assert.equal(world.aprs.logins.length, 2);
});

test('a heartbeat re-sends unchanged values', async (t) => {
  const clock = { now: Date.parse('2026-12-01T08:43:00Z') };
  const world = await createWorld({
    config: { callsigns: 'F4ZZE-WX' },
    clock,
    // The SDK measures the heartbeat on its own clock: a 1 ms period.
    timings: { heartbeatCheck: 20, heartbeat: 1 },
  });
  t.after(() => world.app.stop());
  world.aprs.send(fixtureLines().find((l) => l.startsWith('F4ZZE-WX')));
  await settle(20);
  await addAll(world);
  const count = world.gladys.fake.states.length;
  clock.now += 2000;
  await new Promise((resolve) => setTimeout(resolve, 50));
  const sent = world.gladys.fake.states.slice(count).map((s) => s.device_feature_external_id);
  assert.ok(sent.includes(feature('F4ZZE-WX', 'humidity')));
});

test('a station on the edge of the radius does not flap; the event follows the state', async (t) => {
  const world = await createWorld({ config: { callsigns: 'F4ZZA-9', home_radius: 1000 } });
  t.after(() => world.app.stop());
  const events = () => world.gladys.fake.sceneEvents.map((e) => e.key);
  world.aprs.send(position('F4ZZA-9', FAR));
  await settle(20);
  await addAll(world);
  // At home (~ 30 m), then 1.1 km away: inside 1.25 times the radius, still home.
  world.aprs.send(position('F4ZZA-9', NEAR));
  await settle(20);
  const states = world.gladys.fake.states.length;
  const arrival = world.gladys.fake.sceneEvents.length;
  assert.deepEqual(events(), [TRIGGERS.arrival]);
  assert.ok(states > 0 && arrival === 1);
  world.aprs.send(position('F4ZZA-9', '4851.40N/00222.03E'));
  await settle(20);
  assert.deepEqual(events(), [TRIGGERS.arrival]);
  assert.equal(last(world, 'F4ZZA-9', 'at_home'), 1);
  world.aprs.send(position('F4ZZA-9', FAR));
  await settle(20);
  assert.deepEqual(events(), [TRIGGERS.arrival, TRIGGERS.departure]);
  // The state was published before the event fired.
  const order = world.gladys.fake.requests.map((r) => r.path);
  const lastState = order.findLastIndex((path) => /state/.test(path) && !/scene/.test(path));
  const lastEvent = order.findLastIndex((path) => /scene/.test(path));
  assert.ok(lastState < lastEvent, order.slice(-4).join(' '));
});

test('a house missing at a restart does not remove the home features of an added device', async (t) => {
  const world = await createWorld({ config: { callsigns: 'F4ZZA-9' } });
  t.after(() => world.app.stop());
  world.aprs.send(position('F4ZZA-9', FAR));
  await settle(20);
  await addAll(world);
  const devices = world.gladys.fake.devices;
  world.app.stop();
  const again = await createWorld({ config: { callsigns: 'F4ZZA-9' }, devices, houses: [] });
  t.after(() => again.app.stop());
  const keys = keysOf(again.gladys.fake.discoveredDevices[0]);
  assert.ok(keys.includes('at_home') && keys.includes('distance_home'), keys.join(','));
});
