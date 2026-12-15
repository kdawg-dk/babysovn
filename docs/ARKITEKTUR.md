# Babysøvn – arkitektur

En lille PWA uden framework og uden byggetrin: ES-moduler i `js/`, én `styles.css`, `index.html` og `sw.js` (offline).
Data deles i familien via Firebase (Firestore). Alt kan uploades som det er til Cloudflare Pages.

## Dataflow
1. `sync.js` henter og lytter på familiens data og lægger dem i `S` (state.js). **Kun sync.js ændrer `S`.**
2. Ændringer laves af handlinger (`js/acts-*.js` → `actions.js`/`editor.js` osv.), som gemmer via `sync.js`
   (Firestore-transaktioner, så to telefoner kan ændre samtidig).
3. Når data eller skærmens tilstand ændres, kaldes `render()` (bus.js) → `render.js` tegner den aktuelle skærm.
4. Beregninger er rene funktioner uden browser: `model.js` → `metrics.js`/`stats.js` → `forecast.js`. De kan testes i Node.

## Adgang
- Nye familier kræver en invitation (`invites/{kode}`), som bruges i samme skrivning, som opretter familien
  (`createFamily` i sync.js). "Skift familiekode" er tilladt for medlemmer (`rotatedFrom`).
- Admin er én Google-konto i `firestore.rules` (`isAdmin`). Admin kan liste familier og invitationer, fjerne enheder og
  slette familier, men ikke læse søvndata (dagene slettes efter dato uden at blive læst).

## Ændringshistorik
- Hver ændring via `modifyDay` gemmes i `families/{fid}/history/{dato for ændringen}` som `{ t, k, by, dev, label, big,
  before }`, hvor `before` er dagen, som den var (samme form som i databasen). Højst 200 pr. dag, slettes efter 7 dage.
- Gendannelse sætter dagen tilbage til `before` via `modifyDay` og gemmes derfor selv i historikken.

## Tilstand
- `S` – familiens data (dage, indstillinger, planer, enheder). Kun `sync.js` skriver.
- `rt` – skærmens tilstand (åbent ark, valgt dag, redigering). Skrives af handlinger og ark.
- `ui` – valg på denne telefon (periode, tema, vibration), gemt i localStorage.

## Moduler
| Lag | Moduler |
|---|---|
| Grundlag | `version.js`, `util.js`, `bus.js`, `state.js` |
| Data og synkronisering | `sync.js` (gemmer også hver ændring i historikken), `history.js` (tekst, oprydning og gendan-plan, rene), `history-sheet.js` (arket Seneste ændringer), `adjust.js`, `backup.js` (CSV, rene funktioner), `backup-ui.js` |
| Beregninger (rene) | `model.js`, `metrics.js`, `stats.js`, `forecast.js` |
| Skærme | `render.js`, `screen-now.js`, `screen-days.js`, `screen-insights.js`, `screen-settings.js`, `screen-start.js`, `tiles.js`, `lists.js`, `views.js` |
| Ark og vælgere | `editor.js` (tilstand og handlinger), `editor-rules.js` (regler, rene), `editor-view.js` (arkenes HTML), `picker.js`, `plans.js`, `forecast-sheet.js` |
| Handlinger | `main.js` (samler), `acts-now.js`, `acts-editor.js`, `acts-days.js`, `acts-insights.js`, `acts-settings.js`, `acts-plans.js`, `actions.js` |
| Rapport | `report.js` (CSV, gem/del, udskrift), `report-html.js` (rapporten), `report-opts.js` |
| Bevægelse | `gestures.js`, `orbmotion.js`, `back.js` |
| Adminpanel (separat side) | `admin/index.html`, `admin/admin.js` – eget Firebase-login (Google), ikke en del af appens offline-cache |

Hver fil starter med én linje om, hvad den indeholder.

## Sådan tilføjer man …
- **En knap/handling:** giv elementet `data-act="navn"` og læg funktionen i det områdes `js/acts-*.js`.
  `main.js` stopper med en fejl, hvis navnet allerede findes.
- **En indstilling:** standardværdi i `DEF` (state.js) eller `RHYTHM_DEF` (forecast.js), feltet i `screen-settings.js`
  og gem-funktionen i `SETTING_FIELDS` (main.js).
- **En ny fil i js/:** skriv den også i offline-listen i `sw.js` (strukturtesten fejler ellers).
- **CSS:** i det nummererede afsnit i `styles.css`, som den hører til (indholdsfortegnelse øverst) – ikke nederst.
  Hjælpeklasser står sidst. Strukturtesten fejler ved død CSS og ved samme selektor to gange i ét afsnit.

## Tid
- Tider gemmes som millisekunder. Klokkeslæt regnes i lokal tid.
- På dage med skift mellem sommer- og vintertid har døgnet 23 eller 25 timer: "midnat + 20 timer" er ikke kl. 20.
  Forslagsmodellen bruger `fcMin`/`fcMs`, Indstillinger `fmtMin`, og testene `wallAt(dag, timer, minutter)`.

## Test
`cd babysovn-tests && npm test` kører alt (se README.md dér). Ved refaktorering skal referencetestene
(`golden*`, `visual_golden.py`) og skærm-øjebliksbillederne være uændrede – gem dem kun på ny (`--save`), når en ændring
af appen er tilsigtet.

## Udgivelse
Hæv tallet i `js/version.js`, kør testene, og upload mappen `babysovn` til Cloudflare Pages.
