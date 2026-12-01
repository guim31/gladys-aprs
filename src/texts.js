// -----------------------------------------------------------------------------
// Every text the container produces, in the four languages of the Gladys
// interface (German says "du", Spanish "usted"). Picked with the `language`
// field of the configuration: a device integration and its scene actions do
// not receive the user's language (a widget does).
// -----------------------------------------------------------------------------

// Feature names (frozen at the device creation in Gladys).
export const NAMES = {
  en: {
    position: 'Position',
    distance_home: 'Distance from home',
    at_home: 'At home',
    speed: 'Speed',
    course: 'Course',
    altitude: 'Altitude',
    last_heard: 'Last packet',
    comment: 'Comment',
    last_message: 'Last message',
    temperature: 'Temperature',
    humidity: 'Humidity',
    pressure: 'Pressure',
    wind_speed: 'Wind',
    wind_gust: 'Wind gust',
    wind_direction: 'Wind direction',
    rain_1h: 'Rain (last hour)',
    rain_24h: 'Rain (24 h)',
  },
  fr: {
    position: 'Position',
    distance_home: 'Distance de la maison',
    at_home: 'À la maison',
    speed: 'Vitesse',
    course: 'Cap',
    altitude: 'Altitude',
    last_heard: 'Dernier paquet',
    comment: 'Commentaire',
    last_message: 'Dernier message',
    temperature: 'Température',
    humidity: 'Humidité',
    pressure: 'Pression',
    wind_speed: 'Vent',
    wind_gust: 'Rafale',
    wind_direction: 'Direction du vent',
    rain_1h: 'Pluie (dernière heure)',
    rain_24h: 'Pluie (24 h)',
  },
  de: {
    position: 'Position',
    distance_home: 'Entfernung von zu Hause',
    at_home: 'Zu Hause',
    speed: 'Geschwindigkeit',
    course: 'Kurs',
    altitude: 'Höhe',
    last_heard: 'Letztes Paket',
    comment: 'Kommentar',
    last_message: 'Letzte Nachricht',
    temperature: 'Temperatur',
    humidity: 'Luftfeuchtigkeit',
    pressure: 'Luftdruck',
    wind_speed: 'Wind',
    wind_gust: 'Windböe',
    wind_direction: 'Windrichtung',
    rain_1h: 'Regen (letzte Stunde)',
    rain_24h: 'Regen (24 h)',
  },
  es: {
    position: 'Posición',
    distance_home: 'Distancia de casa',
    at_home: 'En casa',
    speed: 'Velocidad',
    course: 'Rumbo',
    altitude: 'Altitud',
    last_heard: 'Último paquete',
    comment: 'Comentario',
    last_message: 'Último mensaje',
    temperature: 'Temperatura',
    humidity: 'Humedad',
    pressure: 'Presión',
    wind_speed: 'Viento',
    wind_gust: 'Ráfaga',
    wind_direction: 'Dirección del viento',
    rain_1h: 'Lluvia (última hora)',
    rain_24h: 'Lluvia (24 h)',
  },
};

// Widget badge and `status` output of the scene action.
export const PRESENCE_LABELS = {
  en: { home: 'At home', away: 'Away', unknown: 'Unknown' },
  fr: { home: 'À la maison', away: 'Absent', unknown: 'Inconnu' },
  de: { home: 'Zu Hause', away: 'Unterwegs', unknown: 'Unbekannt' },
  es: { home: 'En casa', away: 'Fuera', unknown: 'Desconocido' },
};

// Connection status shown in the Configuration screen (multi-language).
export const STATUS_TEXT = {
  en: {
    not_configured: 'Enter at least one callsign to follow.',
    invalid_server: 'The APRS-IS server address is not valid (host or host:port).',
    unreachable: 'The APRS-IS server cannot be reached. Retrying.',
    refused: 'The APRS-IS server refused the connection. Retrying.',
  },
  fr: {
    not_configured: 'Saisissez au moins un indicatif à suivre.',
    invalid_server: "L'adresse du serveur APRS-IS n'est pas valide (hôte ou hôte:port).",
    unreachable: 'Le serveur APRS-IS est injoignable. Nouvelle tentative en cours.',
    refused: 'Le serveur APRS-IS a refusé la connexion. Nouvelle tentative en cours.',
  },
  de: {
    not_configured: 'Gib mindestens ein Rufzeichen ein, dem gefolgt werden soll.',
    invalid_server: 'Die Adresse des APRS-IS-Servers ist ungültig (Host oder Host:Port).',
    unreachable: 'Der APRS-IS-Server ist nicht erreichbar. Neuer Versuch läuft.',
    refused: 'Der APRS-IS-Server hat die Verbindung abgelehnt. Neuer Versuch läuft.',
  },
  es: {
    not_configured: 'Introduzca al menos un indicativo que seguir.',
    invalid_server: 'La dirección del servidor APRS-IS no es válida (host o host:puerto).',
    unreachable: 'No se puede acceder al servidor APRS-IS. Reintentando.',
    refused: 'El servidor APRS-IS rechazó la conexión. Reintentando.',
  },
};

export const INIT_FAILED = {
  en: 'The integration could not start: see its logs.',
  fr: "L'intégration n'a pas pu démarrer : consultez ses journaux.",
  de: 'Die Integration konnte nicht starten: Sieh dir ihre Protokolle an.',
  es: 'La integración no pudo iniciarse: consulte sus registros.',
};

// "Test the connection" button.
export const TEST_TEXT = {
  en: {
    ok: (server, count) =>
      `Connected to APRS-IS (server ${server}), receive only. ${count} station(s) heard so far.`,
  },
  fr: {
    ok: (server, count) =>
      `Connecté à APRS-IS (serveur ${server}), en réception seule. ${count} station(s) entendue(s) pour l'instant.`,
  },
  de: {
    ok: (server, count) =>
      `Mit APRS-IS verbunden (Server ${server}), nur Empfang. Bisher ${count} Station(en) gehört.`,
  },
  es: {
    ok: (server, count) =>
      `Conectado a APRS-IS (servidor ${server}), solo recepción. ${count} estación(es) recibida(s) hasta ahora.`,
  },
};

// Failures of actions and scene actions: thrown, shown in red by Gladys.
export const ACTION_ERRORS = {
  en: {
    not_configured: 'Enter at least one callsign to follow first.',
    invalid_server: 'The APRS-IS server address is not valid (host or host:port).',
    unreachable: 'The APRS-IS server cannot be reached: check the address and the network.',
    refused: 'The APRS-IS server refused the connection.',
    unknown_station: 'This station is not followed by the APRS integration.',
  },
  fr: {
    not_configured: "Saisissez d'abord au moins un indicatif à suivre.",
    invalid_server: "L'adresse du serveur APRS-IS n'est pas valide (hôte ou hôte:port).",
    unreachable: "Le serveur APRS-IS est injoignable : vérifiez l'adresse et le réseau.",
    refused: 'Le serveur APRS-IS a refusé la connexion.',
    unknown_station: "Cette station n'est pas suivie par l'intégration APRS.",
  },
  de: {
    not_configured: 'Gib zuerst mindestens ein Rufzeichen ein, dem gefolgt werden soll.',
    invalid_server: 'Die Adresse des APRS-IS-Servers ist ungültig (Host oder Host:Port).',
    unreachable: 'Der APRS-IS-Server ist nicht erreichbar: Prüfe Adresse und Netzwerk.',
    refused: 'Der APRS-IS-Server hat die Verbindung abgelehnt.',
    unknown_station: 'Dieser Station folgt die APRS-Integration nicht.',
  },
  es: {
    not_configured: 'Introduzca primero al menos un indicativo que seguir.',
    invalid_server: 'La dirección del servidor APRS-IS no es válida (host o host:puerto).',
    unreachable: 'No se puede acceder al servidor APRS-IS: compruebe la dirección y la red.',
    refused: 'El servidor APRS-IS rechazó la conexión.',
    unknown_station: 'La integración APRS no sigue esta estación.',
  },
};

/** The four languages of one entry of a table, as Gladys wants a message. */
export function messageOf(table, key) {
  return Object.fromEntries(
    Object.entries(table).map(([language, texts]) => [language, texts[key]]),
  );
}

const LOCALES = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };

/**
 * `14:05` today, `30/11 14:05` before (in the TZ of Gladys). With `now` null,
 * always with the day: a feature state stays on screen for days.
 */
export function formatTime(time, language, now) {
  const date = new Date(time);
  if (!Number.isFinite(time) || Number.isNaN(date.getTime())) {
    return '';
  }
  const locale = LOCALES[language] ?? 'en-GB';
  const clock = date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const day = (d) => d.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
  return now !== null && day(date) === day(new Date(now)) && now - time < 86_400_000
    ? clock
    : `${day(date)} ${clock}`;
}

/** `4.2 km` / `4,2 km` / `350 m`. */
export function formatDistance(km, language) {
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  const value = km < 100 ? Math.round(km * 10) / 10 : Math.round(km);
  return `${language === 'en' ? String(value) : String(value).replace('.', ',')} km`;
}

/** `48.85661, 2.35222`: the format map sites and Gladys users paste. */
export function formatPosition(position) {
  return `${position.latitude.toFixed(5)}, ${position.longitude.toFixed(5)}`;
}

export const SENTENCES = {
  en: {
    never: (name) => `${name} has not been heard since the integration started.`,
    at_home: (name) => `${name} is at home`,
    away: (name, distance) => `${name} is ${distance} from home`,
    located: (name) => `${name} sent a position`,
    no_position: (name) => `${name} sent no position`,
    time: (time) => `, last packet at ${time}.`,
  },
  fr: {
    never: (name) => `${name} n'a pas été entendu depuis le démarrage de l'intégration.`,
    at_home: (name) => `${name} est à la maison`,
    away: (name, distance) => `${name} est à ${distance} de la maison`,
    located: (name) => `${name} a envoyé une position`,
    no_position: (name) => `${name} n'a envoyé aucune position`,
    time: (time) => `, dernier paquet à ${time}.`,
  },
  de: {
    never: (name) => `${name} wurde seit dem Start der Integration nicht gehört.`,
    at_home: (name) => `${name} ist zu Hause`,
    away: (name, distance) => `${name} ist ${distance} von zu Hause entfernt`,
    located: (name) => `${name} hat eine Position gesendet`,
    no_position: (name) => `${name} hat keine Position gesendet`,
    time: (time) => `, letztes Paket um ${time}.`,
  },
  es: {
    never: (name) => `${name} no se ha recibido desde el inicio de la integración.`,
    at_home: (name) => `${name} está en casa`,
    away: (name, distance) => `${name} está a ${distance} de casa`,
    located: (name) => `${name} envió una posición`,
    no_position: (name) => `${name} no envió ninguna posición`,
    time: (time) => `, último paquete a las ${time}.`,
  },
};

/** "F4ABC-9 is 12.3 km from home, last packet at 14:05." */
export function stationSentence(view, language, now) {
  const s = SENTENCES[language] ?? SENTENCES.en;
  if (view.lastHeard === null) {
    return s.never(view.name);
  }
  let sentence;
  if (view.atHome === true) {
    sentence = s.at_home(view.name);
  } else if (view.distanceKm !== null) {
    sentence = s.away(view.name, formatDistance(view.distanceKm, language));
  } else if (view.position) {
    sentence = s.located(view.name);
  } else {
    sentence = s.no_position(view.name);
  }
  return sentence + s.time(formatTime(view.lastHeard, language, now));
}
