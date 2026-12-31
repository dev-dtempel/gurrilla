# Mitmachen

Schön, dass du da bist. Fehlerberichte, Ideen und Pull Requests sind willkommen, auf Deutsch oder
Englisch.

## Loslegen

1. [Blood](https://github.com/anomalyco/blood) 0.0.27 samt Clang ab Version 16 und `wasm-ld` sowie
   Node.js ab Version 22 installieren.
2. Das Spiel bauen:

   ```sh
   blood build gurrilla --target wasm32-unknown-unknown --emit cdylib -o dist/gurrilla.wasm
   blood run pack.main
   ```

3. `dist/index.html` im Browser öffnen.

## Bilder ohne Browser

```sh
npm install --prefix tools/preview
node tools/preview/shots.mjs dist/gurrilla.wasm bilder            # spielt eine Runde, alle Bildschirme
node tools/preview/render.mjs preview.flock.main tauben.png 1600 1000
node tools/preview/render.mjs preview.scene.main stadt.png
```

## Vor einem Pull Request

```sh
blood check
blood lint
blood test
node --test web/tests/*.test.mjs
```

`dist/index.html` gehört ins Repository, damit alle ohne Bauen spielen können. Baue und packe sie nach
jeder Änderung neu; ein Test vergleicht sie mit den Quellen in `web/`.

Neues Verhalten braucht einen Test. `app/balance_tests.blood` lässt einen Roboter ganze Runden
spielen: Wenn er nach deiner Änderung andere Dienstgrade erreicht, hat sich die Schwierigkeit
verschoben.

## Grafik, Klang und Namen

- Zeichnungen entstehen im Code (`pkg/flock`, `pkg/scene`) aus den Farben in `pkg/draw/palette.blood`.
- Klänge müssen unter [CC0](https://creativecommons.org/publicdomain/zero/1.0/) stehen. Trage jede
  Quelle in [sfx/CREDITS.md](sfx/CREDITS.md) ein.
- Bitte keine Figuren, Bilder, Klänge, Musik oder Namen aus anderen Spielen. Gurrilla lebt von
  eigenen Ideen.
- Im Spiel kommt kein Tier zu Schaden. Tauben werden satt, sonst nichts.

Mit einem Beitrag erklärst du dich einverstanden, dass er unter der [MIT-Lizenz](LICENSE) erscheint.
