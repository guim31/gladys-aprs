# APRS for Gladys Assistant

Follow amateur radio **APRS** stations in [Gladys Assistant](https://gladysassistant.com): the
tracker of a car, a hand-held radio, a weather station. The integration reads the worldwide
**APRS-IS** network and **only listens: nothing is ever transmitted** (login with the passcode
`-1`, which APRS-IS only allows to receive).

## What it does

- One device per station heard (callsign with its SSID, `F4ABC*` wildcards allowed): position,
  distance from home, at home, speed, course, altitude, last packet, comment, last message
  received, and for a weather station temperature, humidity, pressure, wind, gusts, wind
  direction and rain.
- Scene triggers: a station arrives home, leaves home, an APRS message is addressed to a followed
  callsign. Scene action: the state of a station as a sentence and values.
- Dashboard widget: the followed stations, their distance and last packet, with aprs.fi links.
- APRS decoding of uncompressed, compressed and Mic-E positions, weather reports, status and
  messages; unreadable packets are ignored. Reconnection with a growing wait, and the keepalives
  of the server are watched.

User documentation: [English](docs/en.md), [Français](docs/fr.md), [Deutsch](docs/de.md),
[Español](docs/es.md).

## Requirements

- Gladys Assistant 5.1.0 or later, with Internet access (APRS-IS, TCP port 14580).
- A located Gladys house for the distance and "at home" (Settings → Houses).
- No radio, no licence and no account: APRS-IS is public.

## Installation

In Gladys, **Integrations → Install from GitHub**, then enter
`https://github.com/guim31/gladys-aprs`. Open the configuration, enter the callsigns to follow and
click **Test the connection**. The stations appear in the **Discovery** tab once heard.

## Limits

- Receive only, by design: no message nor position can be sent.
- APRS-IS only carries what an igate has heard; objects and items are not followed.
- At most 20 entries and 50 stations; a wildcard needs 3 characters before the `*`.
- Tested against the live APRS-IS network, without a tracker of our own: feedback welcome.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run against the SDK's fake Gladys and an in-memory APRS-IS server, with lines captured
on APRS-IS (callsigns anonymized) and reference frames of the APRS 1.01 specification. See
[CLAUDE.md](CLAUDE.md) for the architecture and the rules of the project.

## Credits

- APRS decoding: [js-aprs-fap](https://github.com/KD0NKS/js-aprs-fap) by KD0NKS (MIT), a port of
  the Perl [Ham::APRS::FAP](https://metacpan.org/pod/Ham::APRS::FAP) parser by OH7LZB and OH2KKU.
- APRS is a registered trademark of APRS Software and Bob Bruninga, WB4APR (SK). APRS-IS is run
  by volunteers ([aprs2.net](https://www.aprs2.net/)); please keep the filter narrow.
- Inspired by the Home Assistant [APRS integration](https://www.home-assistant.io/integrations/aprs/)
  (Apache 2.0).

Not affiliated with APRS Software, APRS-IS or aprs.fi.

## License

[Apache-2.0](LICENSE).
