# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-01

### Added

- Follow amateur radio APRS stations through APRS-IS, receive only (passcode -1, nothing is
  transmitted): callsigns with their SSID, `PREFIX*` wildcards, choice of server.
- One device per station heard: position, distance from home, at home, speed, course, altitude,
  last packet, comment, last message received; temperature, humidity, pressure, wind, gusts, wind
  direction and rain for a weather station.
- Scene triggers "APRS station arrives home", "APRS station leaves home" and "APRS message
  received"; scene action "Get the state of an APRS station".
- Dashboard widget "APRS stations", with aprs.fi links.
- "Test the connection" button, and texts in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-aprs/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-aprs/releases/tag/v1.0.0
