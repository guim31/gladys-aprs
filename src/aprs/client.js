// -----------------------------------------------------------------------------
// APRS-IS client, receive only.
//
// Protocol (aprs-is.net, aprsc): a TCP connection to port 14580, then one
// login line `user <CALL> pass -1 vers <software> <version> filter <filter>`.
// The passcode -1 makes an unverified, receive-only connection: nothing this
// client writes after the login is ever relayed to the radio network, and it
// writes nothing anyway. The server answers `# logresp <CALL> unverified,
// server <NAME>`, then sends one APRS packet per line, and a comment line
// (`# aprsc ...`) about every 20 seconds as a keepalive.
//
// The connection is watched: no line for `idleTimeout` (the keepalives
// included) means a dead link, which is closed and opened again. Reconnections
// wait longer each time (5 s, 10 s, 20 s... up to 5 min), and start over at
// 5 s once a connection has lasted.
// -----------------------------------------------------------------------------

import net from 'node:net';
import { EventEmitter } from 'node:events';

export const DEFAULT_TIMINGS = {
  connectTimeout: 15_000,
  loginTimeout: 20_000,
  idleTimeout: 90_000,
  retryMin: 5_000,
  retryMax: 5 * 60_000,
  stableAfter: 60_000,
};

// A line longer than this is not APRS (512 bytes at most): the buffer is cut.
const MAX_LINE = 2048;

export class AprsIsError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code; // 'unreachable' | 'timeout' | 'refused' | 'closed'
  }
}

/** The login line. Never contains a secret: the passcode is always -1. */
export function loginLine({ login, version, filter }) {
  return `user ${login} pass -1 vers gladys-aprs ${version}${filter ? ` filter ${filter}` : ''}\r\n`;
}

/**
 * Opens one connection, logs in and resolves with the server name, or
 * rejects with an AprsIsError. Lines after the login go to `onLine`.
 * @returns {Promise<{ server: string, socket: net.Socket }>}
 */
export function openSession({
  host,
  port,
  login,
  version,
  filter,
  onLine,
  timings = DEFAULT_TIMINGS,
  connect = net.createConnection,
}) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let buffer = '';
    const socket = connect({ host, port });
    socket.setEncoding('utf8');
    socket.setNoDelay?.(true);
    socket.setKeepAlive?.(true, 60_000);

    const fail = (error) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        socket.destroy();
        reject(error);
      }
    };
    let timer = setTimeout(
      () => fail(new AprsIsError('timeout', `no answer from ${host}:${port}`)),
      timings.connectTimeout,
    );

    socket.once('connect', () => {
      clearTimeout(timer);
      timer = setTimeout(
        () => fail(new AprsIsError('timeout', `no login answer from ${host}:${port}`)),
        timings.loginTimeout,
      );
      socket.write(loginLine({ login, version, filter }));
    });

    socket.on('data', (chunk) => {
      buffer += chunk;
      if (buffer.length > MAX_LINE && !buffer.includes('\n')) {
        buffer = '';
      }
      let index;
      while ((index = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, index).replace(/\r$/, '');
        buffer = buffer.slice(index + 1);
        if (!settled) {
          const match = line.match(/^# logresp (\S+) (\S+?),? server (\S+)/i);
          if (match) {
            settled = true;
            clearTimeout(timer);
            resolve({ server: match[3], socket });
          } else if (/^# .*(not allowed|denied|invalid|full)/i.test(line)) {
            fail(new AprsIsError('refused', line.slice(2, 120)));
          }
          continue;
        }
        onLine(line);
      }
    });

    socket.on('error', (err) => {
      fail(new AprsIsError('unreachable', `${host}:${port}: ${err.code ?? err.message}`));
    });
    socket.on('close', () => {
      fail(new AprsIsError('closed', `${host}:${port} closed the connection`));
    });
  });
}

/**
 * A connection kept open: logs in, watches the keepalives, reconnects.
 * Events: `up` ({ server }), `down` (AprsIsError), `line` (string).
 */
export class AprsIsLink extends EventEmitter {
  constructor({ host, port, login, version, filter, timings, connect, now = () => Date.now() }) {
    super();
    this.options = { host, port, login, version, filter, connect };
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.now = now;
    this.running = false;
    this.socket = null;
    this.retryDelay = this.timings.retryMin;
    this.retryTimer = null;
    this.idleTimer = null;
    // Bumped by stop(): a session opened before it is dropped, not adopted.
    this.generation = 0;
  }

  start() {
    if (this.running) {
      return;
    }
    this.running = true;
    this.#open();
  }

  stop() {
    this.running = false;
    this.generation += 1;
    clearTimeout(this.retryTimer);
    clearTimeout(this.idleTimer);
    this.retryTimer = null;
    this.socket?.destroy();
    this.socket = null;
  }

  async #open() {
    if (!this.running) {
      return;
    }
    const generation = this.generation;
    let session;
    try {
      session = await openSession({
        ...this.options,
        timings: this.timings,
        onLine: (line) => {
          if (generation === this.generation) {
            this.#alive();
            this.emit('line', line);
          }
        },
      });
    } catch (err) {
      if (generation === this.generation) {
        this.#retry(err);
      }
      return;
    }
    if (!this.running || generation !== this.generation) {
      session.socket.destroy();
      return;
    }
    const openedAt = this.now();
    this.socket = session.socket;
    this.#alive();
    session.socket.once('close', () => {
      if (this.socket !== session.socket) {
        return;
      }
      this.socket = null;
      clearTimeout(this.idleTimer);
      if (this.now() - openedAt >= this.timings.stableAfter) {
        this.retryDelay = this.timings.retryMin;
      }
      this.#retry(new AprsIsError('closed', 'the APRS-IS server closed the connection'));
    });
    this.emit('up', { server: session.server });
  }

  #alive() {
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      // No keepalive: the link is dead without a TCP error (NAT, Wi-Fi...).
      this.socket?.destroy();
    }, this.timings.idleTimeout);
    this.idleTimer.unref?.();
  }

  #retry(err) {
    if (!this.running) {
      return;
    }
    this.emit('down', err);
    const delay = this.retryDelay;
    this.retryDelay = Math.min(this.timings.retryMax, this.retryDelay * 2);
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.#open(), delay);
    this.retryTimer.unref?.();
  }
}
