# APRS

Folge **APRS**-Stationen des Amateurfunks in Gladys: dem Tracker eines Autos, einem Handfunkgerät,
einer Wetterstation, einem Digipeater. Die Integration liest das weltweite **APRS-IS**-Netz, das
die Pakete weiterleitet, die Tausende Empfangsstationen (Igates) hören.

**Nur Empfang: Es wird nie etwas gesendet.** Die Integration meldet sich ohne Passcode
(`pass -1`) bei APRS-IS an, was das Netz nur zum Zuhören erlaubt. Um einer Station zu folgen,
brauchst du weder Funkgerät noch Lizenz; um einen Tracker zu betreiben, schon.

## Was du bekommst

Ein Gerät pro gehörter Station, benannt nach ihrem Rufzeichen mit SSID (`F4ABC-9`). Eine Station
bekommt nur die Funktionen, die sie bereits gemeldet hat:

- **Position** (Breite, Länge, als Text), **Entfernung von zu Hause** (km) und **Zu Hause**, wenn
  dein Gladys-Haus einen Standort hat;
- **Geschwindigkeit** (km/h), **Kurs** (Grad) und **Höhe** (m) einer mobilen Station;
- **Letztes Paket** (Datum und Uhrzeit) und **Kommentar** (Kommentar oder Status der Station);
- **Letzte Nachricht**: die letzte APRS-Nachricht an die Station (`F1XYZ: Text`);
- bei einer Wetterstation: **Temperatur**, **Luftfeuchtigkeit**, **Luftdruck** (hPa), **Wind**,
  **Windböe** (km/h), **Windrichtung**, **Regen (letzte Stunde)** und **Regen (24 h)**.

Meldet eine Station etwas Neues (ihre erste Geschwindigkeit, eine erste Nachricht), bekommt ihr
Gerät die Funktion dazu: Gladys bietet im Tab Entdecken an, es zu aktualisieren.

## Konfiguration

1. Installiere die Integration und öffne ihre Konfiguration.
2. **Zu verfolgende Rufzeichen**: die Rufzeichen mit SSID, durch Kommas getrennt, zum Beispiel
   `F4ABC-9, F4ABC-13`. Ein Platzhalter folgt allen Rufzeichen mit demselben Anfang: `F4ABC*` (F4ABC-9, F4ABC-13… und auch F4ABCD); `F4ABC` allein ist nur SSID 0. Höchstens
   20 Einträge, mindestens 3 Zeichen vor einem `*` und insgesamt 50 Stationen.
3. **Dein Rufzeichen** (optional): die Anmeldung bei APRS-IS. Leer wird das anonyme `N0CALL`
   verwendet.
4. **APRS-IS-Server**: standardmäßig `rotate.aprs2.net:14580`, ein für dich gewählter Server des
   Netzes. `euro.aprs2.net`, `noam.aprs2.net`, `asia.aprs2.net`… wählen eine Region.
5. **Gladys-Haus** und **Radius des Zuhauses**: Die Entfernung wird vom Standort des Hauses
   gemessen (Einstellungen → Häuser); eine Station ist innerhalb des Radius zu Hause (standardmäßig
   200 m).
6. **Sprache der Namen und Texte**: Funktionsnamen, Sätze, Uhrzeiten.
7. Klicke auf **Verbindung testen** und öffne den Tab **Entdecken**, sobald die Stationen gehört
   wurden (ein Tracker sendet alle 1 bis 30 Minuten), und füge sie hinzu.

## Aktionen

- **Verbindung testen**: meldet sich mit deinen Rufzeichen beim APRS-IS-Server an und nennt den
  Server, der geantwortet hat.

## Szenen

Auslöser:

- **APRS-Station kommt nach Hause** und **APRS-Station verlässt das Zuhause**: Die letzte Position
  hat den Radius überschritten (die erste Position nach einem Start ist eine Referenz, keine
  Bewegung). Variablen: Station, Zeit, Entfernung.
- **APRS-Nachricht empfangen**: eine Nachricht an ein verfolgtes Rufzeichen, nur einmal, auch
  wenn der Absender sie wiederholt. Variablen: Station, Rufzeichen des Absenders, Text, Zeit.

Lass die Station leer, um auf alle verfolgten Stationen zu reagieren.

Aktion **Zustand einer APRS-Station abfragen**: ein Satz wie „F4ABC-9 ist 12,3 km von zu Hause
entfernt, letztes Paket um 14:05.“ sowie Position, Entfernung, Geschwindigkeit, Temperatur,
Kommentar, letzte Nachricht und ein aprs.fi-Link, für eine Nachricht oder eine Bedingung. Entfernung
und Geschwindigkeit sind -1, wenn sie unbekannt sind, die Temperatur -100.

Die Werte der Geräte (Entfernung, zu Hause, Temperatur…) funktionieren auch in den üblichen
Bedingungen und Auslösern „Gerätezustand“ der Szenen.

## Dashboard

Widget **APRS-Stationen**: jede verfolgte Station mit ihrer Entfernung oder „Zu Hause“ und der
Zeit ihres letzten Pakets. Tippe auf eine Station für ihre Details (Position, Geschwindigkeit,
Wetter, Kommentar, letzte Nachricht) und ihre Seite auf aprs.fi; eine Einstellung blendet die
aprs.fi-Links aus.

## Grenzen

- **Nur Empfang**: Die Integration kann bewusst weder Nachrichten noch Positionen senden.
- APRS-IS überträgt nur, was ein Igate gehört hat: Ein Tracker außerhalb der Reichweite aller
  Igates bleibt stumm, und seine letzte Position bleibt die zuletzt bekannte.
- Nach einem Neustart kommen die Werte mit dem nächsten Paket jeder Station zurück.
- Objekte und Items (Relais, von einer Station angekündigte Ereignisse) werden nicht verfolgt.
- Am echten APRS-IS-Netz getestet, ohne eigenen Tracker: Rückmeldungen im Forum sind willkommen.

## Fehlerbehebung

- **Kein Gerät im Tab Entdecken**: Die Stationen wurden seit dem Start nicht gehört. Prüfe sie
  auf [aprs.fi](https://aprs.fi/) (gleiches Rufzeichen, gleiche SSID) und warte auf ihr nächstes
  Paket.
- **„Der APRS-IS-Server ist nicht erreichbar“**: Die Integration versucht es selbst erneut, im
  Abstand von 5 Sekunden bis 5 Minuten. Prüfe, ob Gladys das Internet auf Port 14580 erreicht,
  oder wähle einen anderen Server.
- **Ein Platzhalter wird ignoriert**: Er braucht mindestens 3 Zeichen vor dem `*`.
- Ausführliche Protokolle: Setze `LOG_LEVEL=debug` für die Integration.
