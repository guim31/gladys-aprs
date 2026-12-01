// -----------------------------------------------------------------------------
// A fake APRS-IS server, in memory: `connect()` stands for net.createConnection
// and returns a socket-like object the server side drives. No network.
//
// The server answers the login line like aprsc 3.0.2 (`# logresp <CALL>
// unverified, server T2TEST`), unless told to refuse it or to stay silent, and
// records every login line it received.
// -----------------------------------------------------------------------------

import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';

/** The lines of a fixture captured on APRS-IS (callsigns anonymized). */
export function fixtureLines(name = 'live-2026-12-01.txt') {
  return readFileSync(new URL(`../fixtures/aprs-is/${name}`, import.meta.url), 'utf8')
    .split('\n')
    .map((line) => line.replace(/\r$/, ''))
    .filter(Boolean);
}

class FakeSocket extends EventEmitter {
  constructor(server) {
    super();
    this.server = server;
    this.destroyed = false;
    this.written = [];
  }

  setEncoding() {}
  setNoDelay() {}
  setKeepAlive() {}

  write(data) {
    this.written.push(data);
    if (data.startsWith('user ')) {
      this.server.logins.push(data);
      queueMicrotask(() => this.server.answerLogin(this, data));
    }
    return true;
  }

  /** Server side: send text (one or more lines, CRLF like aprsc). */
  push(text) {
    if (!this.destroyed) {
      this.emit('data', text);
    }
  }

  destroy() {
    if (this.destroyed) {
      return;
    }
    this.destroyed = true;
    queueMicrotask(() => this.emit('close'));
  }
}

export function createAprsIs({ mode = 'ok', server = 'T2TEST' } = {}) {
  const fake = {
    mode, // 'ok' | 'refuse' | 'silent' | 'unreachable'
    server,
    logins: [],
    sockets: [],
    connects: 0,
    connect() {
      fake.connects += 1;
      const socket = new FakeSocket(fake);
      fake.sockets.push(socket);
      queueMicrotask(() => {
        if (fake.mode === 'unreachable') {
          socket.emit(
            'error',
            Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }),
          );
          socket.destroy();
          return;
        }
        socket.push('# aprsc 3.0.2-g7b3beb4\r\n');
        socket.emit('connect');
      });
      return socket;
    },
    answerLogin(socket, line) {
      const call = line.split(' ')[1];
      if (fake.mode === 'ok') {
        socket.push(`# logresp ${call} unverified, server ${fake.server}\r\n`);
      } else if (fake.mode === 'refuse') {
        socket.push('# Login by user not allowed\r\n');
      }
    },
    /** The socket of the live session (the last one still open). */
    get live() {
      return [...fake.sockets].reverse().find((s) => !s.destroyed) ?? null;
    },
    /** Sends lines to every open socket. */
    send(...lines) {
      for (const socket of fake.sockets.filter((s) => !s.destroyed)) {
        socket.push(lines.map((l) => `${l}\r\n`).join(''));
      }
    },
    /** The server drops the connection. */
    drop() {
      for (const socket of fake.sockets) {
        socket.destroy();
      }
    },
  };
  return fake;
}

/** Lets the queued microtasks, timers of 0 ms and promises run. */
export async function settle(rounds = 10) {
  for (let i = 0; i < rounds; i += 1) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}
