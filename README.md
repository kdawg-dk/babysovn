# Babysøvn

PWA til at registrere babyens søvn – deles i familien via Firebase og ligger på Cloudflare Pages.

| Mappe | Indhold |
|---|---|
| `babysovn/` | Selve appen (det, der lægges på nettet). Ingen byggetrin. |
| `babysovn-tests/` | Tests (`npm install` og `npm test`, eller `npm run test:quick` uden browsertests). |
| `docs/` | `VEJLEDNING.md` (opsætning og brug), `ARKITEKTUR.md` (kodens opbygning) og `firestore.rules` (sikkerhedsregler til Firebase). |

## Cloudflare Pages (automatisk udgivelse fra GitHub)
- **Framework preset:** None
- **Build command:** (tom)
- **Build output directory:** `babysovn`
- **Root directory:** (tom)

Hver gang der pushes til `main`, lægger Cloudflare den nye version ud.

## Ny version
1. Ret koden i `babysovn/`, og hæv tallet i `babysovn/js/version.js`.
2. Kør testene i `babysovn-tests/`.
3. Push til `main`.

Ændres `docs/firestore.rules`, skal reglerne også indsættes i Firebase → Firestore → Rules (med din Google-adresse i `isAdmin`).

Den visuelle reference (`babysovn-tests/golden/visual/`) ligger ikke i repoet, fordi den afhænger af browser og skrifttyper
på maskinen. Den laves ved første kørsel af testene; kør den gerne på den nuværende version, før koden ændres.

> Repoet er privat: testene indeholder rigtige søvndata (`babysovn-tests/golden/`).
