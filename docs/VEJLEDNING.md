# Babysøvn – sådan kommer I i gang

Babysøvn er en selvstændig app (en såkaldt PWA), som I lægger på jeres egen gratis hjemmeside og installerer på hjemmeskærmen på både iPhone og Android. Jeres data ligger i jeres egen gratis Firebase-database fra Google og synkroniseres med det samme mellem jeres telefoner. Appen virker også uden net; så synkroniseres registreringerne, når telefonen er online igen.

Opsætningen tager cirka 20 minutter og skal kun gøres én gang. Det kræver en computer og en Google-konto.

## Trin 1: Opret et Firebase-projekt

1. Gå til https://console.firebase.google.com og log ind med jeres Google-konto.
2. Klik **Opret et projekt** (Create a project), og kald det fx `babysovn`.
3. Google Analytics er ikke nødvendigt, så det kan slås fra.
4. Vent til projektet er klar, og klik **Fortsæt**.

Den gratis plan (Spark) er rigeligt til appen og kræver intet betalingskort.

## Trin 2: Tilføj en web-app og kopiér nøglerne

1. På projektets forside klikker I på ikonet **</>** (Web).
2. Giv appen et navn, fx `Babysøvn`. Sæt **ikke** flueben i Firebase Hosting.
3. Klik **Registrer app**. Nu vises en kodeblok med `firebaseConfig = { apiKey: ..., authDomain: ..., ... }`.
4. Åbn filen **firebase-config.js** fra denne mappe i en teksteditor (Notesblok på Windows, TextEdit på Mac i "almindelig tekst").
5. Erstat hver `INDSÆT_HER`-værdi med de tilsvarende værdier fra Firebase, og gem filen.

Det er helt i orden, at disse nøgler ligger i appen. De er ikke hemmelige; det er sikkerhedsreglerne i trin 4, der beskytter jeres data.

## Trin 3: Slå login til

1. Gå til **Build → Authentication** i menuen til venstre, og klik **Kom i gang** (Get started).
2. Under fanen **Sign-in method** vælger I **Anonymous** og slår den til. Gem.

I skal ikke oprette brugere eller adgangskoder. Hver telefon får automatisk sit eget id, og I forbindes via en familiekode.

## Trin 4: Opret databasen og indsæt sikkerhedsreglerne

1. Gå til **Build → Firestore Database**, og klik **Opret database** (Create database).
2. Vælg en placering i Europa, fx **eur3 (europe-west)**.
3. Vælg **Produktionstilstand** (production mode) og klik **Opret**.
4. Gå til fanen **Regler** (Rules). Slet det, der står, og indsæt hele indholdet af filen **firestore.rules** fra denne mappe.
5. Klik **Udgiv** (Publish).

Reglerne sørger for, at kun telefoner, der er med i jeres familie, kan læse og skrive jeres data.

## Trin 5: Læg appen på nettet (gratis med Netlify)

1. Gå til https://app.netlify.com og opret en gratis konto.
2. Vælg **Add new site → Deploy manually**.
3. Træk hele mappen **babysovn** (med index.html, app.js, ikoner osv.) ind i feltet.
4. Efter få sekunder får I en adresse som `https://noget-tilfældigt.netlify.app`. Under **Site configuration → Change site name** kan I ændre den til fx `vores-babysovn`.

Tilbage i Firebase: Gå til **Authentication → Settings → Authorized domains**, klik **Add domain**, og tilføj jeres Netlify-adresse (uden `https://`), fx `vores-babysovn.netlify.app`.

## Trin 6: Installér på telefonerne

**iPhone:** Åbn adressen i **Safari**, tryk på Del-knappen (firkanten med pilen), og vælg **Føj til hjemmeskærm**.

**Android:** Åbn adressen i **Chrome**, tryk på menuen (⋮), og vælg **Installer app** eller **Føj til startskærm**.

Åbn derefter appen fra ikonet på hjemmeskærmen. Det er vigtigt at bruge ikonet og ikke browseren, fordi den installerede app gemmer sin forbindelse for sig selv.

## Trin 7: Forbind jeres telefoner

1. På den første telefon: skriv barnets navn og tryk **Opret familie**. Appen viser nu en familiekode som `ABCD-EFGH-JKLM`.
2. Tryk **Del med partner** og send koden, fx via SMS.
3. På den anden telefon: installér appen (trin 6), åbn den fra hjemmeskærmen, indtast koden og tryk **Deltag**.

Nu ser I begge det samme, og alt, hvad den ene registrerer, dukker op hos den anden med det samme. Koden kan altid findes under **Indstillinger → Familiekode**, hvor den kan kopieres eller deles. Gem den også et sikkert sted, fx i Noter: den er nøglen til jeres data. Hvis en telefon mister forbindelsen, forbinder den sig selv igen med den gemte kode.

## Adgang med invitationer og adminpanel (fra version 87)
Kun dem, du inviterer, kan oprette en ny familie. At forbinde en telefon til en *eksisterende* familie med
familiekoden virker som før.

**Engangsopsætning i Firebase**
1. **Authentication → Sign-in method → Google:** slå til (vælg din e-mail som support-e-mail) og gem.
2. **Authentication → Settings → Authorized domains:** står jeres app-adresse (fx `babysovn.pages.dev`) der ikke, så tilføj den.
3. **Firestore Database → Rules:** indsæt hele indholdet af `firestore.rules` (fra mappen `docs`). Erstat
   `DIN-GMAIL@gmail.com` med din egen Google-adresse og tryk **Publish**.
4. Upload appen som sædvanlig, og åbn **`<jeres app-adresse>/admin/`**. Log ind med Google.

**Inviter nogen:** skriv hvem (fx "Mormor") og evt. e-mail, tryk **Opret invitation** og **Send mail**. Mailen har
appens adresse og koden (INV-XXXX-XXXX). Koden kan kun bruges én gang og kan trækkes tilbage, indtil den er brugt.

**Adminpanelet viser** familier (kode, babynavn, hvem der inviterede, enheder og hvornår de sidst var i brug) og
invitationer. Du kan fjerne en enhed og slette en familie (bekræftes med familiekoden). Søvndata vises ikke.

**Tjekliste efter udgivelse** (reglerne kan kun afprøves i den rigtige Firebase):
- [ ] Adminpanelet viser familier og invitationer, når du er logget ind med din Google-konto.
- [ ] Logget ind med en anden Google-konto: "Ingen adgang".
- [ ] På en anden telefon (eller i et privat vindue): **Opret familie** uden kode giver en besked; en forkert kode afvises.
- [ ] Med en invitation oprettes familien; i panelet står invitationen som brugt; samme kode igen afvises.
- [ ] Jeres egen app virker som før (registrér en lur og slet den igen), også på telefon nr. 2.
- [ ] **Skift familiekode** (Indstillinger) virker stadig.

## Seneste ændringer og gendan (fra version 88)
Alle ændringer gemmes i 7 dage med dagen, som den var før – fra begge telefoner. Er noget slettet eller rettet ved en
fejl: **Indstillinger → Seneste ændringer**. Tryk **Gendan til før** ved en ændring, eller gendan alt, som det var for
5, 10, 20, 30 minutter eller 1 time siden. En gendannelse kommer selv på listen og kan fortrydes på samme måde.

At slette en nat eller lur (også ved swipe) og at gemme en nat med opvågninger som lur kræver nu en bekræftelse, der
siger, hvad der fjernes. Knappen virker først efter et øjeblik, så et dobbelttryk ikke kan bekræfte ved et uheld.

**Opdatér reglerne i Firebase FØR du uploader version 88:** indsæt hele `firestore.rules` igen (med din Google-adresse
i `isAdmin`) og tryk **Publish**. De nye regler tillader historikken (`history`). Uden dem virker appen som før, men
ændringerne gemmes ikke, og arket viser en besked om det.

## Vågentid i forslaget (fra version 89)
"Forslag til lur og puttetid" viser **Vågen indtil nu** og **Vågen i dag i alt** (forventet fra op for dagen til
putning med planen), og hvad der er typisk de seneste 14 dage. Det regnes som "Vågentid om dagen" i Indsigt: tiden
minus lurenes søvn (korte opvågninger i en lur under 15 min tæller som søvn).

### Tilsigtet vågentid (fra version 90)
Indstillinger → Dagsrytme → **Tilsigtet vågentid** (standard: Fra; 8–13 t i trin på 15 min; hjælpeteksten viser
det typiske de seneste 14 dage). Med et mål lægger forslaget planen, så den samlede vågentid i dag rammer målet:
forskellen til jeres typiske vinduer fordeles på de vågenvinduer, der er tilbage (også sidste før natten), i forhold
til deres længde. Rammerne gælder stadig (korteste/længste vindue, sidste vindue mindst/højst, putning
tidligst/senest); kan målet ikke nås inden for dem, vælges det tætteste, og "Derfor" siger hvorfor.
Står den på Fra, regner forslaget præcis som før.

## Version 91: rettelser efter kodegennemgangen
- "Skift familiekode" tager nu putteritual, trøsteplan og ændringshistorik med til den nye kode, og den gamle kode
  ryddes helt (også historik og planer).
- Dobbeltregistreringer, der lægges sammen, beholder "udeladt fra tallene".
- Service workeren gemmer aldrig adminpanelet som appens forside (før kunne appen vise adminpanelet uden net,
  efter et besøg på /admin/ på samme telefon).
- "Fjern enhed" hedder nu "Fjern fra listen" i adminpanelet, og teksterne siger, at kun "Skift familiekode" lukker en
  telefon ude.
- Sikkerheds-headers i `_headers` (ingen indlejring i fremmede sider, nosniff, referrer, permissions, HSTS).
- Skrifttyperne (Figtree og Fraunces) ligger i appen: ingen forespørgsler til Google, og de virker uden net.
- Fejl, som ingen fanger, giver en kort besked, og den seneste fejl står nederst i Indstillinger (til fejlfinding).
- Tilgængelighed: ark er modale dialoger med fokus på overskriften, gruppeoverskrifter i Indstillinger er h2,
  versionsteksten og "væk ham" har tilstrækkelig kontrast.
- Bevidste valg: zoom er stadig slået fra (appen skal opføre sig som en app), og bevægelsen i cirklen vises også,
  når telefonen har "reducer bevægelse" slået til.

Cloudflare udgiver automatisk, når en ny version skubbes til GitHub (`main`).

## Dobbeltregistreringer

Appen beskytter mod, at I begge registrerer det samme:

- Hvis den anden telefon har registreret noget inden for de sidste 2 minutter, spørger appen, før den registrerer igen.
- Hvis I alligevel når at trykke samtidig (fx uden net), lægges registreringer, der er startet inden for 2 minutter af hinanden, automatisk sammen, så snart telefonerne synkroniserer. Det samme gælder dobbelte opvågninger.
- Et ekstra tryk på den samme telefon inden for 3 sekunder ignoreres, så et utilsigtet dobbelttryk ikke afslutter søvnen.

## Op for dagen

Om morgenen, fra 2 timer før jeres nattetid slutter, står der "Hold cirklen nede for op for dagen" under den store knap. Hold cirklen nede i 1,5 sekund, så afsluttes natten. Et kort tryk registrerer som normalt en opvågning. Slipper man midt i, sker der ingenting. Resten af natten gør et langt tryk ingenting, så natten ikke kan afsluttes ved en fejl kl. 3.

## Sikkerhedskopi og gendannelse

**Hent en sikkerhedskopi:** Indstillinger → Data → Sikkerhedskopi → **Hent sikkerhedskopi**. Du får én CSV-fil med alle data: lure, nætter, opvågninger, amninger og dagsnoter. Gem den et sikkert sted, fx i Filer, Google Drev eller en mail til dig selv. Appen viser, hvornår der sidst er hentet en kopi fra telefonen. Én gang om måneden er rigeligt.

**Gendan på en ny telefon eller med en ny kode:** Installér appen, skriv barnets navn på opstartsskærmen, og tryk **Opret familie fra sikkerhedskopi**. Vælg filen, se forhåndsvisningen, og tryk **Opret og indlæs**. Appen opretter en ny familie med en ny kode, og alle data lægges ind. Del derefter den nye kode med din partner.

**Indlæs i den nuværende familie:** Indstillinger → Data → Sikkerhedskopi → **Indlæs sikkerhedskopi**. Registreringer, der allerede findes, springes over, så det er sikkert at indlæse den samme fil flere gange. Forhåndsvisningen viser, hvad der er nyt, før noget ændres.

Appen kan også læse CSV-filer fra "Data til Excel" under Indsigt og fra tidligere versioner af appen. Kun sikkerhedskopien er dog garanteret at indeholde alt.

## Opdateringer

Hvis I senere får en ny version af filerne, trækker I bare mappen ind i Netlify igen under **Deploys**. Jeres data ligger i Firebase og påvirkes ikke.

## Opbygning (til den, der vil ændre i koden)

Zip-filen indeholder to mapper. Kun **babysovn** skal lægges på Netlify.

- **babysovn/** er selve appen. `index.html` indeholder design og opbygning, og koden ligger i mappen `js/`:
  - Data og beregninger: `util.js` (hjælpefunktioner), `state.js` (appens tilstand), `model.js` (søvnperioder og opvågninger), `stats.js` (alle beregninger) og `backup.js` (indlæsning af sikkerhedskopi).
  - Synkronisering: `sync.js` (Firebase).
  - Skærme: `views.js` (fælles byggeklodser som tidslinje, beskeder og boble) og `screen-start.js`, `screen-now.js`, `screen-days.js`, `screen-insights.js` og `screen-settings.js`.
  - Handlinger: `actions.js` (den store knap), `editor.js` (redigering), `lists.js` (foldbare lister), `picker.js` (tidsvælgeren), `report.js` (rapport og CSV), `backup-ui.js` (hent og indlæs sikkerhedskopi), `gestures.js` (langt tryk, træk og swipe, også swipe for at slette), `orbmotion.js` (knappens ånde og bølger) og `main.js` (opstart og tryk).
- **babysovn-tests/** indeholder automatiske tests. Se README i mappen. Kør dem efter enhver ændring.

Hæv tallet i `js/version.js` ved hver ny udgivelse. Versionen står nederst under Indstillinger, så I kan se, hvilken version telefonen kører.

## Hvis noget ikke virker

- **"Appen mangler sin database"**: firebase-config.js er ikke udfyldt, eller den gamle fil ligger stadig på Netlify.
- **"Kunne ikke logge ind"**: Anonymous-login er ikke slået til (trin 3), eller domænet mangler under Authorized domains (trin 5).
- **"Kunne ikke oprette familien"**: sikkerhedsreglerne er ikke udgivet (trin 4).
- **Koden findes ikke**: tjek at den er skrevet rigtigt. Bogstaverne I og O og tallene 0 og 1 bruges ikke i koder.
