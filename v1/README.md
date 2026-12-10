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
| 5 | Apps Script backend + Google Sheet adatbázis a Drive-on + szinkron | ⏳ következik |
| 6 | Google Health API (Fitbit Air) integráció | ⏳ |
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
| `app/src/lib/` | Adatmodell, adatbázis, statisztika, elemzések (`analytics.ts`), grafikon-alapok (`charts.ts`), dashboard-elrendezés, gyorsbevitel-értelmező, témamotor (`theme.ts`), design-változatok és A/B (`design.ts`) | **nem**, ez a mag |
| `app/src/components/`, `app/src/screens/` | Felület (grafikon-widgetek: `components/widgets.tsx`, `components/Chart.tsx`) | nem |
| `app/public/` | App ikonok (a `scripts/make_icons.py` generálja) | újragenerálható |
| `app/dist/`, `app/node_modules/` | Generált | igen |
| `backend/` | Apps Script (5. mérföldkő, még üres) | – |
| `docs/` | Telepítési útmutatók (5–7. mérföldkő, még üres) | – |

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
