// -----------------------------------------------------------------------------
// Configuration parsing, and the content of the dashboard widget.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import {
  filterOf,
  isTracked,
  normalizeConfig,
  parseCallsigns,
  parseServer,
} from '../src/config.js';
import { loginLine } from '../src/aprs/client.js';
import { WIDGET_KEY } from '../src/widgets.js';
import { fixtureLines, settle } from './helpers/fakeAprsIs.js';
import { createWorld } from './helpers/world.js';

process.env.TZ = 'UTC';

test('callsigns: upper-cased, separated by commas, semicolons or spaces, deduplicated', () => {
  assert.deepEqual(parseCallsigns('f4abc-9, F4ABC-13;f1xyz*  F4ABC-9'), {
    patterns: ['F4ABC-9', 'F4ABC-13', 'F1XYZ*'],
    invalid: [],
    dropped: [],
  });
  const many = Array.from({ length: 22 }, (_, i) => `F4AA${String.fromCharCode(65 + i)}`);
  assert.deepEqual(parseCallsigns(many.join(',')).dropped, ['F4AAU', 'F4AAV']);
  // Too wide a wildcard, a bad SSID, punctuation: refused, and reported.
  assert.deepEqual(parseCallsigns('F*, F4*, F4ABC-123, F4/ABC, DB0TGO-14, F4ABC-WX').patterns, [
    'DB0TGO-14',
    'F4ABC-WX',
  ]);
  assert.deepEqual(parseCallsigns(undefined), { patterns: [], invalid: [], dropped: [] });
});

test('matching: exact callsign, or every callsign of a wildcard', () => {
  assert.ok(isTracked('F4ABC-9', ['F4ABC*']));
  assert.ok(isTracked('F4ABC', ['F4ABC*']));
  assert.ok(!isTracked('F4ABC-9', ['F4ABC']), 'no SSID means SSID 0 only');
  assert.ok(!isTracked('F4AB', ['F4ABC*']));
});

test('server: host or host:port, the default when empty, nothing else', () => {
  assert.deepEqual(parseServer(''), { host: 'rotate.aprs2.net', port: 14580 });
  assert.deepEqual(parseServer('euro.aprs2.net'), { host: 'euro.aprs2.net', port: 14580 });
  assert.deepEqual(parseServer('aprs://Euro.APRS2.net:10152/'), {
    host: 'euro.aprs2.net',
    port: 10152,
  });
  assert.equal(parseServer('host:99999'), null);
  assert.equal(parseServer('user:pw@host'), null);
  assert.equal(parseServer('-bad'), null);
});

test('login: the passcode is always -1, the default login N0CALL', () => {
  const config = normalizeConfig({ callsigns: 'F4ABC-9', my_callsign: 'F4ABC*' });
  assert.equal(config.login, 'N0CALL');
  assert.equal(
    loginLine({ login: config.login, version: '1.0.0', filter: filterOf(config.patterns) }),
    'user N0CALL pass -1 vers gladys-aprs 1.0.0 filter b/F4ABC-9 g/F4ABC-9\r\n',
  );
  assert.equal(normalizeConfig({ home_radius: '5' }).homeRadius, 20);
  assert.equal(normalizeConfig({ language: 'it' }).language, 'fr');
});

test('the widget lists the stations, with their details and aprs.fi links', async (t) => {
  const world = await createWorld();
  t.after(() => world.app.stop());
  const empty = await world.gladys.fake.widgetGet(WIDGET_KEY, { settings: {}, language: 'fr' });
  assert.equal(empty.success, true);
  assert.match(empty.data.content.components[0].text, /Aucune station/);

  world.aprs.send(...fixtureLines());
  await settle(20);
  const ack = await world.gladys.fake.widgetGet(WIDGET_KEY, { settings: {}, language: 'fr' });
  assert.equal(ack.success, true);
  const content = ack.data.content;
  assert.deepEqual(validateWidgetContent(content), []);
  const [list] = content.components;
  assert.equal(list.type, 'card-list');
  assert.deepEqual(
    list.items.map((i) => i.title),
    ['F4ZZA-9', 'F4ZZB-9', 'F4ZZE-WX'],
  );
  const car = list.items[0];
  assert.match(car.subtitle, /^276 km · 08:43$/);
  assert.equal(car.badge.text, 'Absent');
  assert.match(car.description, /Vitesse : 87 km\/h/);
  assert.equal(car.links[0].url, 'https://aprs.fi/#!call=a%2FF4ZZA-9');
  assert.match(list.items[2].description, /Température : -10 °C/);

  const hidden = await world.gladys.fake.widgetGet(WIDGET_KEY, {
    settings: { show_map_links: false },
    language: 'en',
  });
  assert.ok(hidden.data.content.components[0].items.every((i) => i.links === undefined));
});
