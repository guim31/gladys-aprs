// -----------------------------------------------------------------------------
// APRS decoding: reference frames of the APRS 1.01 specification (positions
// uncompressed, compressed and Mic-E, weather, status, messages), and lines
// captured on APRS-IS on 2026-12-01 (callsigns anonymized).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodeLine } from '../src/aprs/decode.js';
import { fixtureLines } from './helpers/fakeAprsIs.js';

test('uncompressed position (spec chapter 8)', () => {
  const p = decodeLine('F4ZZA>APRS,TCPIP*,qAC,T2TEST:!4903.50N/07201.75W-Test 001234');
  assert.deepEqual(p.position, { latitude: 49.05833, longitude: -72.02917 });
  assert.equal(p.from, 'F4ZZA');
  assert.equal(p.comment, 'Test 001234');
  assert.equal(p.speed, null);
  assert.equal(p.weather, null);
});

test('uncompressed position with course, speed (knots -> km/h) and altitude (feet -> m)', () => {
  const p = decodeLine('F4ZZA-9>APRS:!4903.50N/07201.75W>088/036/A=001234 on the road');
  assert.equal(p.course, 88);
  assert.equal(p.speed, 66.7); // 36 knots
  assert.equal(p.altitude, 376); // 1234 ft
  assert.equal(p.comment, 'on the road');
});

test('compressed position (spec chapter 9)', () => {
  const p = decodeLine('F4ZZA-9>APRS,TCPIP*:=/5L!!<*e7>7P[');
  assert.equal(p.position.latitude, 49.5);
  assert.equal(p.position.longitude, -72.75);
  assert.equal(p.course, 88);
  assert.equal(p.speed, 67.1);
});

test('Mic-E position (spec chapter 10), radio type code removed from the comment', () => {
  const p = decodeLine('F4ZZA-9>T2TW8U,WIDE1-1:`(_fn"Oj/]Mobile');
  assert.equal(p.position.latitude, 42.7975);
  assert.equal(p.position.longitude, -12.129);
  assert.equal(p.speed, 37);
  assert.equal(p.course, 251);
  assert.equal(p.comment, 'Mobile');
});

test('weather with position (spec chapter 12): units for Gladys', () => {
  const p = decodeLine(
    'F4ZZE-13>APRS:@092345z4903.50N/07201.75W_090/005g010t068r001p010P020h55b10132',
  );
  assert.ok(p.position);
  assert.deepEqual(p.weather, {
    temperature: 20, // 68 °F
    humidity: 55,
    pressure: 1013.2,
    wind_speed: 7.9, // 5 mph (8 km/h), from the 2.2 m/s of the decoder
    wind_gust: 16.2, // 10 mph
    wind_direction: 90,
    rain_1h: 0.3,
    rain_24h: 2.5,
  });
  // The wind is not the speed of the station.
  assert.equal(p.speed, null);
  assert.equal(p.course, null);
});

test('positionless weather report', () => {
  const p = decodeLine('F4ZZE-13>APRS:_10090556c220s004g005t077r000p000P000h50b09900wRSW');
  assert.equal(p.position, null);
  assert.equal(p.weather.temperature, 25);
  assert.equal(p.weather.wind_direction, 220);
  assert.equal(p.weather.pressure, 990);
});

test('status report', () => {
  const p = decodeLine('F4ZZA>APRS:>Net Control Center');
  assert.equal(p.comment, 'Net Control Center');
  assert.equal(p.position, null);
});

test('message to a station; acks, rejects and telemetry definitions are dropped', () => {
  const p = decodeLine('F4ZZJ>APRS,TCPIP*::F4ZZA-9  :Hello from the club{12');
  assert.deepEqual(p.message, { to: 'F4ZZA-9', text: 'Hello from the club', id: '12' });
  assert.equal(decodeLine('F4ZZJ>APRS::F4ZZA-9  :ack12'), null);
  assert.equal(decodeLine('F4ZZJ>APRS::F4ZZA-9  :rej12'), null);
  assert.equal(decodeLine('F4ZZA-9>APRS::F4ZZA-9  :PARM.Volt,Temp'), null);
});

test('objects and items are not the position of their sender', () => {
  assert.equal(decodeLine('F4ZZA>APRS:;LEADER   *092345z4903.50N/07201.75W>088/036'), null);
  assert.equal(decodeLine('F4ZZA>APRS:)AID #2!4903.50N/07201.75WA'), null);
});

test('unreadable lines are ignored without throwing', () => {
  for (const line of [
    '',
    'garbage',
    '# aprsc 3.0.2',
    'F4ZZA>APRS:',
    'F4ZZA>APRS:!9999.99N/99999.99W-',
    '>>>:::',
    'F4ZZA>APRS:`',
    'F4ZZA>APRS:!0000.00N/00000.00E-no fix',
    `F4ZZA>APRS:!4903.50N/07201.75W-${'x'.repeat(5000)}`,
    'F4ZZA>APRS:@092345z4903.50N/07201.75W_.../...g...t...',
  ]) {
    const p = decodeLine(line);
    if (p !== null) {
      assert.ok(p.comment.length <= 250);
    }
  }
  assert.equal(decodeLine('F4ZZA>APRS:!0000.00N/00000.00E-'), null);
});

test('every line captured on APRS-IS decodes as expected', () => {
  const packets = fixtureLines()
    .map((line) => decodeLine(line))
    .filter(Boolean);
  const of = (call) => packets.filter((p) => p.from === call);

  // aprsdroid, uncompressed with course, speed, altitude.
  const [car] = of('F4ZZA-9');
  assert.deepEqual(car.position, { latitude: 46.738, longitude: 0.4105 });
  assert.equal(car.course, 57);
  assert.equal(car.speed, 87); // 47 knots
  assert.equal(car.altitude, 148);
  assert.equal(car.comment, 'https://aprsdroid.org/');

  // Mic-E with a comment and the altitude stripped.
  const [mice] = of('F4ZZB-9');
  assert.ok(mice.position);
  assert.ok(mice.comment.startsWith('On the road'), mice.comment);
  assert.ok(of('F4ZZC-14').every((p) => p.position && p.comment === ''));

  // Compressed (LoRa), with a UTF-8 comment.
  const [lora] = of('F4ZZD-7');
  assert.ok(lora.position);
  assert.match(lora.comment, /Füße/);

  // Weather stations.
  const [wx] = of('F4ZZE-WX');
  assert.equal(wx.weather.temperature, -9.4); // 15 °F
  assert.equal(wx.weather.humidity, 92);
  assert.equal(wx.weather.pressure, 1035.2);
  assert.equal(wx.weather.wind_direction, 146);
  assert.equal(of('F4ZZF-13')[0].weather.temperature, 0.6);
  // "..." means no wind sensor.
  const [partial] = of('F4ZZG-4');
  assert.equal(partial.weather.wind_speed, null);
  assert.equal(partial.weather.wind_direction, null);
  assert.equal(partial.weather.temperature, -5.6);

  // The telemetry definition and the reject are not messages.
  assert.deepEqual(of('F4ZZH-3'), []);
  assert.deepEqual(of('F4ZZJ'), []);
});

test('a third-party packet is not the position of the igate that forwarded it', () => {
  assert.equal(
    decodeLine(
      'F4ZZA>APRS,IGATE*,TCPIP:}F4ZZB-9>APRS,TCPIP,F4ZZA*:!4903.50N/07201.75W>000/000 inner',
    ),
    null,
  );
});
