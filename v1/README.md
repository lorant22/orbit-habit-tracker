# Orbit v1

Személyes szokás-, idő-, rekord- és alváskövető app iPhone-ra és Windowsra (PWA).
Az app felülete angol, a dokumentáció magyar.

## Állapot (mérföldkövek)

| # | Mérföldkő | Állapot |
|---|-----------|---------|
| 1 | Alapok: projektváz, adatmodell, helyi adatbázis, demó mód | ✅ kész |
| 2 | Rögzítés: Ma képernyő, stopper, gyorsbevitel, napi állapot, **Rekordok lap**, tracker-szerkesztő | ✅ kész |
| 3 | Grafikonok: **Stats** dashboard (testreszabható widgetek), tracker-részletoldal, **Insights** (alvás, egészség) | ✅ kész |
| 4 | **Design Lab**: 8 téma, elrendezések, mentett változatok, A/B váltó, húzható Stats widgetek | ✅ kész |
| 5 | **Drive-szinkron**: Apps Script háttér + „Orbit DB” Google Sheet + szinkronmotor | ✅ kész, élesben (2026-12-10) |
| 6 | **Google Health** (Fitbit Air): alvás, pulzus, HRV, lépés a háttérből; „Last night” kártya | 🔧 kód kész és helyben tesztelve, a Google Cloud beállítása folyamatban |
| 7 | Összefüggés-labor, Shortcuts/NFC receptek, élesítés | ⏳ |

## Futtatás fejlesztés közben

```powershell
cd v1/app
npm install
npm run dev
```

- Böngészőben: http://localhost:5173
- iPhone-on ugyanazon a wifin: `http://<laptop-IP>:5173` (a Vite kiírja a címet). Így csak nézegetni
  lehet; telepíthető appként (Főképernyőhöz adás) HTTPS kell, vagyis majd a GitHub Pages-es változat.
- Éles build: `npm run build` → `v1/app/dist/` (generált, törölhető).
- Ikonok újragenerálása: `python scripts/make_icons.py` (Pillow kell).

## Mappák – mi fontos, mi törölhető

| Útvonal | Mi ez | Törölhető? |
|---------|-------|------------|
| `app/src/lib/` | Adatmodell, adatbázis, statisztika, elemzések (`analytics.ts`), grafikon-alapok (`charts.ts`), dashboard-elrendezés, gyorsbevitel-értelmező, témamotor (`theme.ts`), design-változatok és A/B (`design.ts`), Drive-szinkron (`sync.ts`) | **nem**, ez a mag |
| `app/src/components/`, `app/src/screens/` | Felület (grafikon-widgetek: `components/widgets.tsx`, `components/Chart.tsx`) | nem |
| `app/public/` | App ikonok (a `scripts/make_icons.py` generálja) | újragenerálható |
| `app/dist/`, `app/node_modules/` | Generált | igen |
| `backend/src/` | Apps Script háttér (Sheet-adatbázis, szinkron, mentés); clasp ezt tölti fel | **nem** |
| `backend/test/`, `backend/tools/` | Tesztek és helyi háttérszerver szimulált Google-szolgáltatásokkal | nem (fejlesztéshez kell) |
| `backend/node_modules/` | clasp és függőségei (generált) | igen |
| `docs/sync-setup.md` | Drive-szinkron beállítása (az appból is erre mutat a „setup guide” link) | **nem** |
| `docs/security.md` | Biztonsági modell, védelmek, a felhasználó teendői | **nem** |
| `docs/health-setup.md` | Google Health (Fitbit Air) beállítása: Personal Cloud projekt, API-k, `setupHealth()` | **nem** |

## Fontosabb döntések

- **PWA, egy kódbázis**: iPhone-on Safari → Megosztás → Főképernyőhöz adás; Windowson Edge → Telepítés alkalmazásként.
- **Helyi először (local-first)**: minden azonnal az eszközön lévő IndexedDB-be ír (Dexie), net nélkül is megy.
  Minden rekordon `updatedAt`, `deleted` (puha törlés) és `dirty` mező van, ebből lesz a Drive-szinkron.
- **Backend**: Google Apps Script a saját Google fiókban, adatbázis egy Google Sheet a Drive-on (5. mérföldkő).
- **Egészségadat**: Fitbit Air → Google Health API (`health.googleapis.com/v4`), szerveroldalon, az Apps Scriptből.
  A régi Fitbit Web API 2026.11.02-án leállt; a Google Fit REST API 2026 végén szűnik meg, arra nem építünk.
- **Egy repó**: app + backend + doksi együtt, publikus: https://github.com/lorant22/orbit-habit-tracker.
  A GitHub Actions minden `main` push után kirakja az appot: https://lorant22.github.io/orbit-habit-tracker/
  (a workflow a repó nevéből számolja az útvonalat). **Ne nevezd át a repót**, ha az app már telepítve van a telefonon:
  a Pages-cím nem irányítódik át, az újratelepített app pedig üres tárhellyel indul (a Drive-szinkronig ez adatvesztés).
- **Commit-szerző**: a GitHub rejtett címe (`…@users.noreply.github.com`, a repó helyi git-beállításában), hogy a személyes e-mail ne legyen publikus.
- **Hash routing** (`#/today`), mert a GitHub Pages nem tud szerveroldali átírást.
- **Demó mód külön adatbázisban** (`orbit-demo`), a saját adatokat (`orbit`) nem érinti.
- **Grafikonok: ECharts 6** (tree-shaken, SVG renderer). A grafikonos képernyők külön chunkban, első megnyitáskor töltődnek
  (fő JS ~460 kB, Stats chunk ~685 kB, gzip ~145 + ~230 kB); a service worker mindkettőt előre cache-eli.
- **Dataviz-szabályok** (minden grafikonra): kategória-színek fix sorrendben (blue → coral → teal → amber → pink → green → violet → red,
  maradék: slate), a halmozott oszlopok is ebben a sorrendben; egy tengely (soha nincs kettős y-tengely); ≥2 sorozatnál mindig van jelmagyarázat;
  minden grafikonnak van **táblázat-nézete** (lista ikon a kártya sarkában); szekvenciális skála = egy szín világostól sötétig;
  divergáló = kék ↔ piros, szürke közép; a jó/rossz (zöld/piros) státuszszínek csak változás-jelzésre mennek, sorozatra soha.
  A paletta mindkét módban át van futtatva a színtévesztés-validátoron (sötét módban a kontraszt WARN → ezért kell a táblázat-nézet).
- **Területszínek** (a validált sorrendhez igazítva): Study blue, Workout coral, Health teal, Hobby amber, Mind pink, Work violet.
  A régi `sky`/`lime` színeket a `lib/migrations.ts` automatikusan átírja.
- **Alvásfázisok** alulról felfelé: Deep violet, Light teal, REM blue, Awake amber (mindkét módban validált szomszédság).
- A **Ma képernyőn csak napi szokások** vannak; a maxok/mérések (húzódzkodás, plank, 5 km, testsúly) a **Records** lapon,
  PR-jelöléssel és 30 napos változással.

## Adatmodell röviden (`app/src/lib/types.ts`)

- **Area**: életterület (Workout, Study, Work, Hobby, Health, Mind), színnel és ikonnal.
- **Tracker** típusai: `check` (pipa), `duration` (perc, stopperrel), `count` (összeadódó mennyiség),
  `scale` (1–5 értékelés, pl. hangulat), `metric` (állapotmérés → Records lap).
  Opcionális cél: napi/heti/havi, „napok száma” vagy „összeg”. Lehet „rossz szokás” (a széria a kimaradt napokat számolja).
- **Entry**: egy bejegyzés (`date` = logikai nap, `value`, opcionálisan `start`/`end` időpont; `start` vége nélkül = futó stopper).
- **HealthDay**: egy sor ébredési naponként (alvás és fázisai, nyugalmi pulzus, HRV, lépés, SpO2, súly).

## Paraméterek

- A logikai nap **hajnali 4-kor** kezdődik (`lib/dates.ts` → `dayStartHour`): az éjjel 1-kor befejezett tanulás az előző naphoz tartozik.
- A hét **hétfőn** kezdődik.
- Demó: 180 nap, rögzített seed (`20261206`). A demóba szándékosan beépített összefüggések vannak
  (edzés → több mélyalvás; késői tanulás, alkohol, délutáni koffein → rosszabb alvás), hogy legyen mit felfedezni.
- Aktív kinézet: `localStorage['orbit.theme']` (eszközönként; törlése = alapértelmezés: Midnight, csempék).
  Mentett változatok: az adatbázis `kv` táblájában, `design.variants` kulccsal (így az 5. mérföldkő szinkronja viszi őket).
  A/B összehasonlítás állapota: `localStorage['orbit.ab']` (eszközönként).
- Drive-kapcsolat: `localStorage['orbit.sync']` (web app URL, kulcs, utolsó szerver-revízió, utolsó szinkron ideje) –
  eszközönként; törlése = leválasztás. Az adatbázis neve mindig `orbit` (helyi és Drive mód ugyanazt használja).
- Stats dashboard elrendezése: `localStorage['orbit.dashboard']`, kiválasztott időtartam: `localStorage['orbit.statsRange']`
  (mindkettő eszközönként; törlésük = alapértelmezés).
- Időtartamok: 7D / 30D / 90D / 1Y; a vödrözés automatikus: ≤31 nap napi, ≤120 nap heti, fölötte havi oszlopok.
  Az összehasonlítás mindig az előző ugyanilyen hosszú időszakkal történik.
- Egészségadat párosítása: a HealthDay sor az **ébredés napjára** van datálva, így a „d” nap szokása a „d+1” sorral párosul.
- „Habits and your sleep” (Insights): az utolsó 12 hónapban a szokásos nap utáni éjszaka átlaga vs. a szokás nélküli napok utáni éjszaka.
  Csak akkor jelenik meg egy szokás, ha mindkét oldalon legalább 6 éjszaka van; a ±3%-on belüli eltérés szürke („nincs valódi különbség”).
  Ez korreláció, nem ok-okozat; a rendes összefüggés-labor (késleltetés, mintaszám, konfidencia) a 7. mérföldkő.

## Gyorsbevitel (Ctrl+K a laptopon)

Vesszővel elválasztva: `study 45m, gym 1h, pullups 14, mood 4, water 2, yesterday run 30`.
- Időtartam érték nélkül (`study`) → stopper indul.
- A felismert szavak trackerenként bővíthetők (szerkesztő → „Quick-log words”).
- Prefix is elég, ha egyértelmű (`stu 25` → Study 25 perc).


## Stats és Insights (3. mérföldkő)

- **Stats** (`#/stats`): időtartam-szűrő, fő szám (rögzített idő az előző időszakhoz képest), csempék (szokásteljesítés,
  aktív napok, leghosszabb futó széria), alatta widgetek. **Customize** gomb: widget fel/le, fél/teljes szélesség,
  fogaskerék (melyik tracker/terület), törlés, „Add widget”, Reset.
- Widgetek: Time by area (halmozott oszlop), Where your time went (szegmentált sáv), This period vs last,
  Habit scoreboard (konzisztencia + széria, kattintva részletoldal), When you do it (hét × óra hőtérkép),
  Calendar heatmap, Trend (céllal és 7 napos átlaggal), Mood and energy, Weekly rhythm, Records.
- **Tracker-részletoldal** (`#/stats/t/<id>`, a scoreboardról vagy a tracker lap grafikon-ikonjáról): széria, legjobb széria
  (heti célnál hetekben), konzisztencia, összeg/átlag; naptár, trend, hét napjai, napszak, utolsó bejegyzések.
- **Insights** (`#/insights`): átlagos alvás, mélyalvás, nyugalmi pulzus, HRV, lépés; alvásfázisok, alvásablak
  (elalvás → ébredés, lefekvési idő szórása), RHR és HRV vonal 7 napos átlaggal, lépések, és a „Habits and your sleep” korai nézet
  mérőszám-választóval. Demó módban generált alvásadat; valódi adat a 6. mérföldkőtől (Fitbit Air → Google Health).


## Design Lab (4. mérföldkő)

`#/more/design` (More → Design Lab). Minden azonnal érvényes, a jobb oldali (mobilon alul lévő) élő előnézet mutatja.

- **8 téma** (`lib/theme.ts` → `PRESETS`), mindegyik saját színekkel és javasolt formával:
  Midnight (sötét), Paper (világos), Nord (sötét), Daylight (világos, fehér), Forest (sötét zöld, arany kiemelés),
  Clay (világos meleg, 24 px lekerekítés, tömör csempék), Ink (fekete-fehér, szögletes, keretes kártyák, mono címek),
  Synth (sötét lila, üveg kártyák, aurora háttér, keskeny betű).
  Az új felületszíneken (#ffffff, #fbf5ee, #16201b, #1b1230) a grafikonpaletta validátora: **mind PASS**
  (világosban kontraszt WARN → ezt a táblázat-nézet kezeli). A grafikonszínek témától függetlenül a validált sorrendet követik;
  a téma csak a kiemelő színt (gombok, gyűrű) változtatja.
- **Színséma**: „One theme” vagy „Follow device light / dark” (ilyenkor egy világos és egy sötét témát lehet választani;
  átváltáskor a képernyőn lévő téma a megfelelő helyre kerül).
- **Kapcsolók** minden téma fölött: lekerekítés, sűrűség, kártyastílus, csempestílus, háttér, mozgás (full / calm / off –
  a grafikonanimációkat is szabályozza), betűtípus, kiemelő szín.
- **Ma képernyő elrendezése**: Tiles (alap), List (soros, mobilon csak az első gyorsgomb + stopper), Rings (nagy gyűrűk),
  Compact (pirulák, sok tracker egy képernyőn).
- **Asztali navigáció**: Sidebar (alap), Icon rail (84 px), Bottom bar (lebegő alsó sáv). Mobilon mindig alsó sáv.
- **Mentett változatok**: a teljes kinézet + a Ma elrendezés + a Stats widgetek elrendezése egy névvel. Apply / Update
  (ha az aktív változatot módosítottad) / átnevezés / törlés. Shuffle = véletlen kombináció, Reset = alapértelmezés (mindkettő visszavonható).
- **A/B**: két változat kijelölése (A és B gomb a sorban) → „Start A/B” → minden képernyőn lebegő `A · név | B · név` kapcsoló;
  az ✕ leállítja, és a képernyőn lévő változat marad.
- **Stats widgetek**: Customize módban a fogantyúval húzhatók (egér és érintés, a képernyő szélén automatikus görgetés),
  fogaskerékkel „Chart type” választás: Time by area = stacked / lines / share (100%), Where your time went = bar / radar
  („Life balance”), Trend = bars / line.
- Technikai megjegyzés: a kompakt elrendezésben a csempe `container-type`-ját ki kell kapcsolni, különben a pirula szélessége 0 lesz.


## Drive-szinkron (5. mérföldkő)

Beállítás: [`docs/sync-setup.md`](docs/sync-setup.md). Kód: `backend/src/` (Apps Script) és `app/src/lib/sync.ts`.

- **Felépítés:** a háttérszolgáltatás egy Apps Script web app („Execute as: Me”, „Anyone”), ami egy titkos kulccsal védett.
  A kulcs a Script Propertiesben és az eszközökön van, a repóban nincs. Az app `text/plain` POST-ot küld
  (így nincs CORS-előkérés). Egy `sync` hívás egyszerre tölt fel és le.
- **Adatbázis:** „Orbit DB” Sheet a Drive `Orbit` mappájában, lapjai: Areas, Trackers, Entries, Health, Settings.
  Minden lapon olvasható oszlopok vannak, ezeket öt gépi oszlop követi: `id | updatedAt | deleted | rev | data`.
  Az igazság a `data` (JSON). Az olvasható oszlopok minden íráskor újraszámolódnak; tracker vagy terület átnevezésekor
  az egész Entries/Trackers lap nevei frissülnek.
- **Szinkronmodell:**
  - Ütközésnél rekordonként a későbbi `updatedAt` nyer (egyenlőnél a tárolt). A törlés puha törlés, tombstone-ként utazik.
  - Minden elfogadott írás új szerver-revíziót kap (egy számláló minden lapra). Az eszköz a „rev > utolsó látott”
    sorokat húzza le, 2000-es lapokban.
  - Feltöltés 500 rekordos adagokban. A saját írásait a szerver nem küldi vissza.
  - Az elutasított (régebbi) feltöltésre a szerver visszaküldi a tárolt példányt, és az eszköz azt veszi át.
  - A `dirty` jelzés csak akkor törlődik, ha a rekord a feltöltés óta nem változott.
- **Írások:**
  - Az Apps Script zárral sorosít (`LockService`).
  - A Sheets REST API-t használja (`Sheets`/`Drive` szolgáltatás): egy szinkron = egy olvasó és egy író
    API-hívás, akárhány sor változik. Minden cella RAW módban íródik.
  - A lap rácsa 1000 soronként bővül.
- **Időzítés az appban:** indításkor, előtérbe kerüléskor, 4 s-mal módosítás után, 5 percenként, és amikor
  visszajön a net. Offline állapotban 60 s, „busy” válasznál 15 s múlva újrapróbál.
- **Kezdő trackerek:** fix azonosítójuk (`t-study`…) és `updatedAt = 1` időbélyegük van (`STARTER_STAMP`), így egy
  frissen beállított eszköz kezdőkészlete sosem írja felül a máshol tett módosításokat. A régebbi telepítések
  szerkesztetlen kezdősorait egy migráció állítja át (`lib/migrations.ts`).
- **Design-változatok:** a v2 adatbázis-sémában külön szinkronizált `settings` táblába kerültek, egy változat egy rekord.
  A régi `kv['design.variants']` tömböt a séma-frissítés automatikusan átköltözteti.
- **Állapot:**
  - felhő ikon az oldalsáv alján és mobilon a jobb felső sarokban;
  - feliratok: „Synced 2 min ago”, „N changes waiting”, „Offline”, „Sync problem”;
  - a More → Data and sync oldalon: Sync now, Open Orbit DB, Copy connection code, Disconnect.
- **Kapcsolódási kód:** `orbit1:` + base64url(`{u: url, k: key}`). iPhone-on a telepített appba kell beilleszteni,
  mert a QR-kódos vagy linkes megnyitás a böngészőbe vinne (külön tárhely).
- **Biztonság** (részletesen: [`docs/security.md`](docs/security.md)):
  - Az 5. mérföldkőnél a script csak két engedélyt kért: `drive.file` (csak a saját fájljai) és `script.scriptapp`
    (időzítő). A 6. mérföldkő engedélyei a Google Health szakaszban vannak.
    A `SpreadsheetApp`/`DriveApp` tilos a kódban, mert az összes fájlhoz kérne hozzáférést; teszt figyeli.
  - Az app csak `script.google.com/macros/s/…/exec` címre küld (fejlesztői buildben még `127.0.0.1`-re).
    A lefordított appban CSP van, a tooltipek escape-elnek, a beérkező rekordok formai ellenőrzésen mennek át,
    és iframe-ben az app nem indul.
- **Mérések (helyi teszt, 2026-12-10):**
  - 23 háttérteszt átment (közte 9 biztonsági);
  - két „eszköz” (localhost és 127.0.0.1) helyi háttérrel: összeolvadás, ütközés (az újabb nyer mindkét irányban),
    törlés, átnevezés (a Sheet olvasható oszlopa is frissül), régebbi szerkesztés elutasítása és visszaállítása,
    design-változat szinkronja – mind rendben.
- Fő JS az 5. mérföldkő után: ~472 kB (gzip ~148 kB).
- A háttér módosítása után újra lefutott a két eszközös helyi próba: feltöltés, letöltés, olvasható oszlopok,
  hamis kapcsolódási kód elutasítása. A lefordított app a CSP-vel hibátlanul fut, és idegen címre nem enged
  kérést.

## Google Health (6. mérföldkő)

Beállítás: [`docs/health-setup.md`](docs/health-setup.md). Kód: `backend/src/Health.js`, az appban
`lib/sync.ts` (állapot, `fetchHealthNow`), `screens/SyncPanel.tsx` (Health szakasz), `screens/Today.tsx` (`LastNight`).

- **Felépítés:** az Apps Script háttér a saját OAuth-tokenjével (`ScriptApp.getOAuthToken`) hívja a
  `https://health.googleapis.com/v4/users/me/` API-t. Nincs kliens-titok, API-kulcs vagy tárolt refresh token.
  Az eredmény a Health lapra kerül, onnan a meglévő szinkron viszi az eszközökre.
- **Engedélyek:** az eddigi kettő mellé `script.external_request` és három csak olvasó `googlehealth.*` scope
  (sleep, health_metrics_and_measurements, activity_and_fitness). A Google szerint minden Google Health scope
  „restricted”.
- **Google Cloud projekt: „Personal” típus.** A Google Cloud dokumentáció szerint ilyenkor csak a létrehozó
  fiók adhat engedélyt; nincs 7 napos tokenlejárat, 100 fős korlát és „unverified app” képernyő.
  Tartalék: External + *In production*.
- **API-hívások** (a 2026-12-12-i dokumentáció szerint):
  - alvás: `dataTypes/sleep/dataPoints`, szűrő `sleep.interval.civil_end_time >= "…T00:00:00" AND … < …`,
    oldalanként max. 25;
  - napi értékek `{type}.date >= "…" AND … < "…"` szűrővel: `daily-resting-heart-rate`, `daily-heart-rate-variability`,
    `daily-oxygen-saturation`, `daily-respiratory-rate`, `daily-sleep-temperature-derivations`;
  - súly: `weight` (`weight.sample_time.civil_time`);
  - lépés: `dataTypes/steps/dataPoints:dailyRollUp` (POST, legfeljebb 90 napos tartomány);
  - fiókellenőrzés: `identity` (`ACCOUNT_NOT_LINKED` → `health-not-linked`).
- **Leképezés:** sor = ébredési nap (a fő alvás `civilEndTime` dátuma). Fő alvás = `metadata.mainSleep`, különben a
  leghosszabb nem-szundi. Új mezők a `HealthDay`-ben: `napMin`, `breathRate`, `skinTempDelta`; a meglévő
  `efficiency` = alvóperc / alvási időszak.
- **Ütemezés:** `setupHealth()` az utolsó **120 napot** tölti be (a Fitbit Air ~3 hónapos, többnek nincs értelme),
  utána a `healthPull` időzítő 2 óránként az utolsó 4 napot olvassa újra. Az appban **Fetch now** (`op: 'health'`,
  5 percenként legfeljebb egyszer). Csak a változott sor íródik (új rev), így a változatlan éjszaka nem generál szinkront.
- **Hibák:** rövid kódok a `ORBIT_HEALTH_STATUS` Script Propertyben (`health-auth`, `health-not-linked`,
  `health-api-disabled`, `health-denied`, `health-partial`…). A 429/5xx válaszokat háromszor újrapróbálja.
  Egy hibázó adattípus a tárolt értékeit megtartja.
- **Sémaverzió (`ORBIT_SCHEMA` = 2):** a Health lap négy új olvasható oszlopot kapott (Efficiency, Naps, Breathing,
  Skin temp Δ). A régi adatbázisban a `migrateSchema_` a gépi oszlopok elé szúrja be őket (`insertDimension`),
  egyszer, adatvesztés nélkül.
- **Backend-protokoll:** a `version` maradt 1. A `ping` és a `sync` válasza új `health` mezőt kapott, és van új
  `health` művelet. A régi app ezeket figyelmen kívül hagyja.
- **App:**
  - More → Data and sync → „Sleep and health (Google Health)”: állapot, utolsó éjszaka, hibaszöveg, Fetch now.
  - Ma képernyő: „Last night” kártya (alvásidő, elalvás → ébredés, fázissáv, pihenő pulzus, HRV). Csak akkor
    látszik, ha van sor az adott napra; koppintásra az Insights nyílik.
  - Az Insights megjegyzései a beállítási útmutatóra mutatnak.
- **GitHub Actions:** a Pages workflow Node 24-es action-verziókra váltott (checkout v5, setup-node v5,
  upload-pages-artifact v5, deploy-pages v5).
- **Mérések (helyi teszt, 2026-12-14):**
  - 34 háttérteszt átment (11 új).
  - Az új tesztek: szimulált Google Health API szűrő- és lapozásellenőrzéssel; fő alvás, duplikátum, szundi,
    „classic” alvás; változatlan újraolvasás = nincs írás; utólag feldolgozott éjszaka; részleges és végzetes
    hiba; nem összekapcsolt fiók; kulcsvédelem és lekérdezési korlát; törölt éjszaka; sémamigráció.
  - Helyi háttér 30 generált éjszakával, az app csatlakoztatva: a 30 sor megérkezett, a Health szakasz,
    a Fetch now, a hibaszöveg és a „Last night” kártya (asztali és mobil méretben) rendben. Az Insights valódi
    sorokkal, konzolhiba nélkül fut.
  - Fő JS: ~478 kB (gzip ~151 kB).
- **Nem ellenőrizhető helyben:** a valódi Google Health válaszok. A kód a dokumentált formátumra épül; az első
  valódi letöltés után össze kell vetni a Health lapot a Google Health app adataival.

## Távlati terv

A jegyzet-, teendő- és Claude-tervező bővítés ötletei és javasolt mérföldkövei a projekt gyökerében vannak:
[`../ROADMAP.md`](../ROADMAP.md).
