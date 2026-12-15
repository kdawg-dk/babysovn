# Tests for Babysøvn

Mappen ligger ved siden af app-mappen `babysovn`, så den **ikke** bliver lagt på Netlify.

## Kør testene

```
npm install
npm test
```

Det kører:

- **stats.test.mjs** – enhedstests af beregningerne (søvn, vågentid, frasortering, amning, lur/nat, sommertid).
- **backup.test.mjs** – enhedstests af CSV-læsning og indlæsningsplanen (formater, dubletter, overlap, tidligere format).
- **oracle.test.mjs** – uafhængig kontrol: beregningerne regnes igen minut for minut på tilfældige data og sammenlignes med appen. Også 400 tilfældigt ødelagte CSV-filer.
- **snapshot.test.js** – beviser at en ændring ikke ændrer noget: HTML på 12 skærme, CSV og rapport sammenlignes tegn for tegn med en gemt optagelse (`snapshot.json`). Gem en ny optagelse med `node snapshot.test.js --save`, når en ændring er tilsigtet.
- **monkey.test.js** – tilfældige tryk i hele appen med tiden spolet frem. Efter hvert tryk kontrolleres, at data er gyldige.
- **integration.test.js** – hele appen med to simulerede telefoner, der deler samme database.
- **rejoin.test.js** – at en telefon genforbinder sig selv og aldrig mister koden.
- **features-*.test.js** – funktionstests pr. område: `features-days` (Dage, lister og redigering), `features-now` (Nu: cirklen, felter, beskeder, nattens start og morgenen), `features-insights` (Indsigt, statistik, rapport og forslag) og `features-app` (indstillinger, familie, synkronisering, sikkerhedskopi, tilbage-knap og ark). Samme fælles opsætning øverst i hver fil.
- **edge.test.js** – sommertid, tomme data, indsprøjtning, to års data, pauser og samtidig redigering.
- **browser_test.py** – den rigtige app i Chromium med rigtige moduler og service worker, også på Galaxy Z Fold-størrelser (sammenfoldet og foldet ud) (kører kun, hvis Playwright er installeret). Gemmer skærmbilleder i `screenshots/`.

Firebase erstattes af en simuleret database (`mock.js` og `fbmock.js`), så testene aldrig rører jeres rigtige data.

## Hvis app-mappen ligger et andet sted

```
APP=/sti/til/babysovn npm test
```

## Sikring ved refaktorering (fra version 78)
- **Referencetests (golden):** `golden.test.mjs` (beregninger: forslag, statistik og dage) og `golden_browser.py` (rapport, CSV, sikkerhedskopi og skærmenes tekst i en rigtig browser) kører på rigtige data i `golden/data.json`, låst fast i tid. Resultatet skal være identisk med referencen i `golden/`. Gem kun en ny reference (`--save`), når en ændring af appen er tilsigtet.
- **Skærm-øjebliksbilleder:** `snapshot.test.js` sammenligner med `snapshot.json`. Ved refaktorering må den ikke gemmes på ny (`--save`) – det ville skjule forskelle.
- **Struktur:** `structure.test.mjs` fejler, hvis offline-listen i `sw.js` mangler en fil eller nævner en, der ikke findes, eller hvis et modul ikke bruges.
- **Testsamleren** (`bundle.js`) bruger esbuild: den følger importerne (ingen håndskrevet rækkefølge), og hvert modul beholder sit eget scope.
- **Klokkeslæt i tests:** brug `wallAt(T, timer, minutter)` i stedet for `T + timer*H`. På dage med skift mellem sommer- og vintertid har døgnet 23 eller 25 timer, og så er "midnat + 20 timer" ikke kl. 20.
- **Handlinger:** hvert område har sine handlinger (data-act) i `js/acts-*.js`; `main.js` samler dem og fejler, hvis et navn bruges to steder.
- **Hurtig kørsel:** `npm run test:quick` kører alt undtagen browsertestene (ca. 2 min). Brug den undervejs; kør `npm test` (ca. 6 min) før udgivelse. Kørslen viser tiden pr. testsæt, så langsomme tests kan findes.
- **Tid i tests:** brug aldrig to kald til `seed()` (eller `Date.now()`) til det samme – data og kontrol skal bygge på samme tidspunkt. Sikkerhedskopien gemmer hele minutter, så sammenlign tider med op til 60 s afvigelse.
