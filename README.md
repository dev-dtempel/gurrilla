<img src="assets/icon.svg" width="96" height="96" alt="">

# Gurrilla

**Die Tauben haben die Dächer von Krümelstadt besetzt. Du hast eine Brötchenkanone.**

Gurrilla ist ein kleines Schießbudenspiel für den Browser: neunzig Sekunden Abendrot, ein
Stadtpanorama zum Umschauen und jede Menge aufsässige Tauben. Keine kommt zu Schaden. Wer ein
Brötchen in den Schnabel bekommt, ist satt und purzelt zufrieden vom Dach.

![Eine Runde Gurrilla: Tauben über den Dächern von Krümelstadt](docs/screenshot.jpg)

*English: Gurrilla is a cheerful ninety-second shooting gallery for the browser, written in
[Blood](https://github.com/anomalyco/blood) and compiled to WebAssembly. Feed the rebellious pigeons
bread rolls until they are full. Open `dist/index.html` to play. The game speaks German, the code
speaks English.*

## Spielen

`dist/index.html` herunterladen und doppelklicken. Mehr braucht es nicht: Das ganze Spiel steckt in
dieser einen Datei, läuft ohne Internet und schickt nichts irgendwohin. Die Bestenliste liegt nur im
eigenen Browser.

| | Maus und Tastatur | Finger |
| --- | --- | --- |
| Brötchen werfen | linke Maustaste | tippen |
| Nachladen | rechte Maustaste, `R` oder Leertaste | Brötchenleiste antippen |
| Umschauen | Maus an den Rand, `A`/`D` oder Pfeiltasten | wischen |
| Pause | `Esc` oder `P` | Pausenknopf |
| Ton an/aus | `M` | Schild auf dem Startbild |
| Vollbild | `F` | |

### Wer sitzt da?

| Taube | Was sie bringt |
| --- | --- |
| Straßentaube | 10, 20 oder 40 Krümel: je weiter weg, desto mehr |
| Kronkorken-Taube | trägt einen Helm und braucht zwei Brötchen, zählt dafür doppelt |
| Brieftaube | hat es eilig und schenkt fünf Sekunden |
| Friedenstaube | nicht füttern: kostet 50 Krümel |
| General Gurr | kommt zum Schluss und hat großen Hunger |

Wer viermal hintereinander trifft, steigert seine Serie bis auf ×5. Ein Fehlwurf setzt sie zurück.
Auch die Stadt selbst hat Überraschungen: Kirchturmuhr, Brotkorb, Wetterkatze und Wäscheleine
reagieren auf Brötchen.

## Selbst bauen

Nötig ist [Blood](https://github.com/anomalyco/blood) 0.0.27 samt Clang ab Version 16 und `wasm-ld`.
Liegen die beiden nicht im Pfad, sagen `BLOOD_CC` und `BLOOD_WASM_LD`, wo sie sind.

```sh
blood build gurrilla --target wasm32-unknown-unknown --emit cdylib -o dist/gurrilla.wasm
blood run pack.main        # schreibt dist/index.html
```

Prüfen (die Tests der Seite laufen mit Node.js ab Version 22, zu installieren ist dafür nichts):

```sh
blood check && blood lint && blood test
node --test web/tests/*.test.mjs
```

## Wie es gebaut ist

Regeln, Zeichnungen, Schrift und Musik sind Blood. JavaScript malt nur, was das WebAssembly-Modul
ihm als Zeichenliste reicht, spielt Klänge ab und gibt Eingaben weiter.

| Ordner | Inhalt |
| --- | --- |
| `pkg/rules` | die Runde: Tauben, Trefferprüfung, Punkte, Zeit; ohne Grafik und ohne Zufall von außen |
| `pkg/flock` | Tauben, Kanone, Visier und Effekte |
| `pkg/scene` | Krümelstadt vom Himmel bis zum Fachwerk, vom Abendrot bis zur Nacht |
| `pkg/letter` | die Schrift des Spiels |
| `pkg/tune` | Titelwalzer und Rundenpolka samt der kleinen Kapelle, die sie spielt |
| `pkg/draw` | die Zeichenliste und die Farben |
| `app` | Bildschirme, Bedienung, Bestenliste und die Schnittstelle nach außen |
| `web` | die Seite, die das Modul lädt |
| `sfx` | die Klänge und ihre Quellen |
| `tools/pack` | packt alles in eine HTML-Datei |
| `tools/preview` | rendert Bilder des Spiels ohne Browser |

Die Schnittstelle zwischen Modul und Seite beschreibt [docs/host-api.md](docs/host-api.md).

## Mitmachen

Ideen, Fehlerberichte und Beiträge sind willkommen. [CONTRIBUTING.md](CONTRIBUTING.md) sagt, wie es
geht.

## Lizenz

Code, Zeichnungen, Schrift und Musik stehen unter der [MIT-Lizenz](LICENSE). Die Klänge stammen aus
CC0-Aufnahmen; [sfx/CREDITS.md](sfx/CREDITS.md) nennt alle Quellen. Hinweise zu mitgelieferten
Teilen anderer stehen in [THIRD-PARTY.md](THIRD-PARTY.md).

Entstanden in [T3 Code](https://t3.codes).
