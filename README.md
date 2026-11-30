# trve notes

Eine moderne, minimalistische Web-App (PWA) für Posaunistinnen und Posaunisten: kostenlose Noten finden, als Bibliothek verwalten und bei Probe oder Auftritt freihändig umblättern. Läuft offline, braucht kein Konto, und alle Daten bleiben auf deinem Gerät.

![Bibliothek](docs/screenshots/bibliothek.jpg)

| Notenansicht (Tablet, Doppelseite) | Melodie für Posaune gesetzt | Handy, dunkles Design |
| --- | --- | --- |
| ![Notenansicht](docs/screenshots/notenansicht-tablet.jpg) | ![Entdecken](docs/screenshots/entdecken.jpg) | ![Handy](docs/screenshots/handy-dunkel.jpg) |

## Funktionen

**Bibliothek**
- PDFs und Bilder importieren: Dateiauswahl, Drag & Drop, „Teilen → trve notes“ (Android) oder „Öffnen mit“ (Desktop)
- Notenblätter mit der Kamera fotografieren, mehrere Seiten zu einem Stück zusammenfassen, Fotos automatisch aufbereiten (Schatten weg, mehr Kontrast)
- Titel und Komponist werden aus den PDF-Metadaten bzw. dem Dateinamen übernommen, doppelte Dateien erkannt
- Suche (auch ohne Akzente, „saens“ findet „Saëns“), Filter nach Genre/Schlagwort, Favoriten, Sortierung, Raster- und Listenansicht
- „Weiter üben“: zuletzt gespielte Stücke mit Seite, auf der du aufgehört hast

**Notenansicht**
- Schnelles Blättern: Die nächsten Seiten werden im Hintergrund vorbereitet
- Tippen links/rechts, Wischen, Pfeiltasten und **Bluetooth-Fußpedale** (AirTurn, PageFlip, Donner …); eigene Pedal-Tasten lassen sich anlernen
- **Halbe Seiten blättern**: zuerst die obere Hälfte der nächsten Seite zeigen
- **Ränder automatisch zuschneiden**, damit die Noten so groß wie möglich sind
- Einzelseite, Doppelseite (automatisch im Querformat) oder fortlaufendes Scrollen
- Zwei-Finger-Zoom und Doppeltippen zum Vergrößern
- Papier Weiß, Sepia oder **Nacht** (helle Noten auf Schwarz für dunkle Bühnen)
- Bildschirm bleibt an, Vollbild, Lesezeichen für Etüdenhefte und Sammlungen
- Metronom mit Tap-Tempo, Taktbetonung und stillem Blink-Modus; Tempo pro Stück speicherbar

**Setlists**
- Stücke für Probe oder Konzert in die richtige Reihenfolge ziehen
- Beim Spielen geht es nach der letzten Seite direkt mit dem nächsten Stück weiter

**Kostenlose Noten entdecken**
- Liederbuch mit 36 gemeinfreien deutschen Liedern – Advent & Weihnachten (Stille Nacht, O du fröhliche, Tochter Zion, Macht hoch die Tür …), Volks- & Kinderlieder (Der Mond ist aufgegangen, Kein schöner Land, Die Gedanken sind frei …) und Choräle. Für Posaune gesetzt, in bläserfreundlichen Tonarten, offline verfügbar
- Tausende traditionelle Melodien von [thesession.org](https://thesession.org), automatisch in Posaunen-Lage gesetzt: Bassschlüssel, Tenorschlüssel oder Violinschlüssel in B (Brass Band), transponierbar, mit Posaunenklang zum Anhören
- Generierte Übungen: Naturtonbindungen in allen sieben Zügen, lange Töne, Dur-Tonleitern in allen Tonarten, chromatische Tonleiter
- Zugtabelle: welche Naturtöne in welchem Zug liegen
- Geprüfte Links zu legalen PDF-Quellen (IMSLP, Mutopia Project, 8notes) und Klassikern der Posaunenliteratur

**Daten & Sicherung**
- Alles liegt lokal im Browser (IndexedDB); dauerhafter Speicher wird angefragt
- Sicherung aller Noten und Setlists als ZIP-Datei, Wiederherstellung auf jedem Gerät

## Bedienung im Notenmodus

| Aktion | Touch | Tastatur / Pedal |
| --- | --- | --- |
| Weiter | rechts tippen oder nach links wischen | → ↓ Bild↓ Leertaste Enter |
| Zurück | links tippen oder nach rechts wischen | ← ↑ Bild↑ ⇧+Leertaste |
| Menü ein/aus | Mitte tippen | – |
| Zoom | zwei Finger oder Doppeltippen in der Mitte | Strg + Mausrad |
| Erste/letzte Seite | Seitenleiste unten | Pos1 / Ende |
| Vollbild / Papier / Metronom | Menü | F / N / M |

## Als App installieren

- **iPhone/iPad (Safari):** Teilen → „Zum Home-Bildschirm“
- **Android (Chrome):** Menü → „App installieren“ (danach erscheint trve notes im Teilen-Menü für PDFs)
- **Computer (Chrome/Edge):** Installieren-Symbol in der Adressleiste

Nach dem ersten Öffnen funktioniert die App komplett offline.

## Entwicklung

Voraussetzung: Node.js 22.12 oder neuer (empfohlen: 24, siehe `.nvmrc`).

```bash
npm install
npm run dev      # Entwicklungsserver auf http://localhost:5173
npm test         # Unit-Tests (Vitest)
npm run build    # Typprüfung + Produktions-Build nach dist/
npm run preview  # Produktions-Build lokal ansehen (inkl. Service Worker)
```

Technik: React 19, TypeScript, Vite, [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) (Workbox, eigener Service Worker in `src/sw.ts`), Dexie (IndexedDB), pdf.js (Legacy-Build für ältere iPads), abcjs (Notensatz und Wiedergabe), fflate (ZIP), Lucide-Icons.

Projektstruktur:

```
src/
  lib/          Datenbank, Import, PDF/Bild-Rendering, Zuschnitt, ABC-Notensatz, Liederbuch, Übungen, Backup
  features/
    library/    Bibliothek, Import, Bearbeiten
    viewer/     Notenansicht, Gesten, Metronom, Lesezeichen
    setlists/   Setlists
    discover/   Liederbuch, Folk-Melodien, Übungen, PDF-Quellen
    settings/   Einstellungen und Sicherung
  sw.ts         Service Worker (Offline, Share Target)
tests/          Unit-Tests
```

## Veröffentlichen auf GitHub Pages

Die App läuft unter **https://notes.fredie.io**. Der Workflow `.github/workflows/deploy.yml` testet und baut jeden Push; Pushes auf den Standard-Branch werden automatisch veröffentlicht.

Einmalige Einrichtung:

1. **GitHub → Settings → Pages → Build and deployment → Source:** „GitHub Actions“.
2. **Custom domain:** `notes.fredie.io` eintragen und speichern. Sobald die DNS-Prüfung grün ist, **Enforce HTTPS** aktivieren.
3. **DNS (Cloudflare):** `CNAME notes → friewerts.github.io`, Proxy-Status **DNS only** (graue Wolke). Sonst kann GitHub die Domain nicht prüfen und kein HTTPS-Zertifikat ausstellen.

Die Datei `public/CNAME` legt fest, dass die App unter der Domain-Wurzel (`/`) gebaut wird. Ohne sie baut der Workflow für `https://<benutzer>.github.io/<repo>/`. Für andere Hosts den Pfad per `BASE_PATH` setzen (Standard: `/`).

## Datenschutz

trve notes hat keinen Server, kein Konto und kein Tracking. Noten, Setlists und Einstellungen werden ausschließlich im Browser gespeichert. Netzwerkzugriffe gibt es nur, wenn du im Bereich „Entdecken“ nach Melodien suchst (thesession.org) oder eine Melodie anhörst (Posaunenklang von paulrosen.github.io).

## Danksagung

[pdf.js](https://mozilla.github.io/pdf.js/) (Apache 2.0), [abcjs](https://www.abcjs.net/) (MIT), [Dexie](https://dexie.org/) (Apache 2.0), [fflate](https://github.com/101arrowz/fflate) (MIT), [Lucide](https://lucide.dev/) (ISC), die Schriften Inter und Instrument Serif (SIL OFL) sowie die Community von [thesession.org](https://thesession.org). Die Testnoten in den Screenshots stammen aus dem [Mutopia Project](https://www.mutopiaproject.org/) (gemeinfrei).
