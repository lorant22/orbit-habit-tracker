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
| 6 | **Google Health** (Fitbit Air): alvás, pulzus, HRV, lépés egy külön scriptből; „Last night” kártya | ✅ élesben (2026-12-15), alvással együtt |
| 7 | **Finomhangolás**: áttekinthetőbb Today és Stats, kapcsolható grafikonok, alapérték, „alapból kész”, szerkeszthető variánsok | ✅ élesben |
| 8 | **Fókusz-stopper**: teljes képernyő, munkamenet-hossz, szünet, megszakítások, Wake Lock, iPhone-parancs | ✅ élesben |
| 9 | **Célok** a Records fülön: rekord-, összeg- és lépéses célok, határidő és tervezett ütem, kapcsolt szokások, Past goals | ✅ élesben (app 2026-12-20, backend 2 2026-12-21) |
| 10 | **Tasks fül** (ismétlődő teendők) + a Stats és az Insights összevonása (Habits \| Health) | ✅ élesben (2026-12-21) |
| 11 | **Napló** (Journal): napi bejegyzés rovatokkal, aznapi kontextus, naptár, keresés, írási széria | ✅ élesben (app és backend 3: 2026-12-22) |
| 12 | **iPhone képernyőidő**: éjszakai Shortcuts-parancs, saját kulcs, napi összeg, top appok, app-oldal | ✅ élesben (2026-12-23), a telefonos parancs is |
| 13/A | **Összefüggés-labor**: mi hat az alvásodra, és az alvás a napodra; tényezőnként saját oldal | ✅ kész, feltöltve (2026-12-23) |
| 13/B | Gyorsrögzítés telefonról (Shortcuts, NFC, Siri) | ⏸ elhalasztva (a felhasználó döntése, 2026-12-24) |
| 13/C | **Napszámláló** (Days): valami óta, valamiig, két nap között; rossz szokásoknál tiszta napok, legjobb széria, megspórolt pénz | ✅ kész, feltöltve (2026-12-24) |
| 13/D | **Szabadnap** (beteg, utazás, pihenő; egy szokás felmentése) és **Review** (heti, havi, éves összefoglaló, Year in pixels) | ✅ kész, feltöltve (2026-12-24) |
| 14/A | **Teendők** (Tasks → To do): egysoros beírás, a mai teendők a Today-en, kétirányú Notion-szinkron külön scripttel | 🟡 az app feltöltve (2026-12-24), a backend 5 és az Orbit Notion élesítésre vár |

A számozás 2026-12-21-én változott: a 10–11. (képernyőidő, összefüggés-labor) 12–13. lett, a távlati terv 14–18.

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
- Tesztek (labor, napszámítás, szabadnap, Review, teendők): `npm test` a `v1/app` mappában.
- Ikonok újragenerálása: `python scripts/make_icons.py` (Pillow kell).

## Mappák – mi fontos, mi törölhető

| Útvonal | Mi ez | Törölhető? |
|---------|-------|------------|
| `app/src/lib/` | Adatmodell, adatbázis, statisztika, elemzések (`analytics.ts`), összefüggés-labor (`lab.ts`, `labmath.ts`), napszámláló (`counters.ts`: számítás, `days.ts`: adatbázis), szabadnap (`dayoff.ts`; a szabályai a `stats.ts`-ben), összefoglalók (`review.ts`), grafikon-alapok (`charts.ts`), dashboard-elrendezés, gyorsbevitel-értelmező, témamotor (`theme.ts`), design-változatok és A/B (`design.ts`), Drive-szinkron (`sync.ts`) | **nem**, ez a mag |
| `app/src/components/`, `app/src/screens/` | Felület (grafikon-widgetek: `components/widgets.tsx`, `components/Chart.tsx`; a Stats Health nézete a régi nevén `screens/Insights.tsx`) | nem |
| `app/test/` | A labor és a napszámláló tesztjei (`npm test`) | nem (fejlesztéshez kell) |
| `app/public/` | App ikonok (a `scripts/make_icons.py` generálja) | újragenerálható |
| `app/dist/`, `app/node_modules/` | Generált | igen |
| `backend/src/` | Apps Script háttér, „Orbit backend” (Sheet-adatbázis, szinkron, mentés, egészségsorok és képernyőidő fogadása); `npm run push` | **nem** |
| `backend/health/` | Apps Script „Orbit Health” (Google Health olvasása, átadás a háttérnek); `npm run push:health`. A `.clasp.json` helyi, nincs a repóban | **nem** |
| `backend/notion/` | Apps Script „Orbit Notion” (teendők egyeztetése a Notionnel); `npm run push:notion`. A `.clasp.json` helyi, nincs a repóban | **nem** |
| `backend/test/`, `backend/tools/` | Tesztek és helyi háttérszerver szimulált Google-szolgáltatásokkal | nem (fejlesztéshez kell) |
| `backend/node_modules/` | clasp és függőségei (generált) | igen |
| `docs/sync-setup.md` | Drive-szinkron beállítása (az appból is erre mutat a „setup guide” link) | **nem** |
| `docs/screen-setup.md` | iPhone képernyőidő: a Shortcuts-parancs lépései (az appból is erre mutat a „screen time guide” link) | **nem** |
| `docs/notion-setup.md` | A Notion-kapcsolat beállítása és hibaelhárítása (az appból is erre mutat a „Notion guide” link) | **nem** |
| `docs/security.md` | Biztonsági modell, védelmek, a felhasználó teendői | **nem** |
| `docs/health-setup.md` | Google Health (Fitbit Air) beállítása: Personal Cloud projekt, API-k, a két script, egészség-kulcs, `setupHealth()` | **nem** |

## Fontosabb döntések

- **PWA, egy kódbázis**: iPhone-on Safari → Megosztás → Főképernyőhöz adás; Windowson Edge → Telepítés alkalmazásként.
- **Helyi először (local-first)**: minden azonnal az eszközön lévő IndexedDB-be ír (Dexie), net nélkül is megy.
  Minden rekordon `updatedAt`, `deleted` (puha törlés) és `dirty` mező van, ebből lesz a Drive-szinkron.
- **Backend**: Google Apps Script a saját Google fiókban, adatbázis egy Google Sheet a Drive-on (5. mérföldkő).
- **Egészségadat**: Fitbit Air → Google Health API (`health.googleapis.com/v4`), szerveroldalon, egy külön
  Apps Scriptből (Orbit Health), amely a háttérnek adja át.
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
  7. mérföldkő óta: `defaultValue` (egy koppintás ennyit rögzít), `defaultDoneFrom` („alapból kész” ettől a naptól),
  `goal.unit` (időcélnál `min` vagy `h`, csak a kijelzés; az érték mindig perc).
  8. mérföldkő óta: `focusScreen: false` = a stopper indítása nem nyitja meg a fókusz-nézetet.
- **Entry**: egy bejegyzés (`date` = logikai nap, `value`, opcionálisan `start`/`end` időpont; `start` vége nélkül = futó stopper).
  Stoppernél `pauses` (szünetek; a nyitott = szünetel) és `focus` (`target` perc, `guard`, `device`, `interruptions`).
  A rögzített perc a szünetek nélküli idő (`activeMs`, `lib/stats.ts`).
- **HealthDay**: egy sor ébredési naponként (alvás és fázisai, nyugalmi pulzus, HRV, lépés, SpO2, súly).
- **Ismétlődő teendő** (10. mérföldkő): egy `check` tracker `every` mezővel (`{ n, unit: day | week | month }`),
  `showOnToday: false`-szal és opcionális `note`-tal. Minden bejegyzés (value 1) egy elvégzés. A `useTrackers()` kihagyja
  őket (így a Today, a Stats, a célok és a gyorsbevitel sem látja), a Tasks fül a `useUpkeep()`-ot használja.
- **Setting** (szinkronizált): `variant` (mentett kinézet) és egyetlen `prefs` rekord (`sleepGoalMin`, `stepGoal`,
  `upkeepOnToday`, `journalOnToday`, `journalSections`).
- **JournalEntry** (11. mérföldkő, `journal` tábla, a Sheet „Journal” lapja): `date` (logikai nap), `text`, opcionálisan
  `thoughts` / `feelings` / `plans`, `createdAt`. Véletlen azonosító, nem dátum: ha két eszköz offline ugyanarra a napra
  ír, mindkét bejegyzés megmarad (dátumkulccsal az egyik felülírná a másikat). A napi oldal ilyenkor mindkettőt mutatja.
- **ScreenDay** (12. mérföldkő, `screen` tábla, a Sheet „Screen time” lapja): egy sor naptári naponként: `date`,
  `totalMin` (minden app együtt), `webMin` (weboldalak összege, nem része a totalnak), `apps` (`{ name, min }`, csökkenő sorrend,
  legfeljebb 80). Az app csak olvassa; a backend írja az iPhone parancsából.
- **Todo** (14. mérföldkő, `todos` tábla, a Sheet „To-dos” lapja): `title`, `done`/`doneAt`, `due`, `time`, `area` (a Notion-terület neve), `effort`
  (5, 30, 90 vagy 240 perc), `who` (`me`, `claude`, `review`, `waiting`), `projectId`, `parentId`. Az `at` mezőcsoportonként tárolja az utolsó
  szerkesztés idejét: **minden szerkesztésnek írnia kell** (`withEdit`, `lib/todos.ts`). A `notionId`, `url`, `note`, `base`, `syncedAt` mezőket
  csak az Orbit Notion írja. A területek és projektek listája a `todo-lists` settings rekordban van.
- **BigGoal** (9. mérföldkő, `goals` tábla, a Sheet „Goals” lapja): `kind` = `value` (érték egy rekordon), `amount`
  (egy szokás összege a `startDate`-től) vagy `milestone` (`steps` lépések, `doneAt` dátummal). Továbbá `trackerId`,
  `target` (időnél perc, m:ss rekordnál másodperc), `startValue` (a rekord állása a cél felvételekor), `deadline`
  (opcionális), `linked` (kapcsolt szokások), `doneAt` / `archivedAt` (→ Past goals), `autoDone: false` (újranyitás után
  az app nem zárja le magától). A haladást nem tároljuk, mindig a bejegyzésekből számolódik (`lib/goals.ts`).

## Paraméterek

- A logikai nap **hajnali 4-kor** kezdődik (`lib/dates.ts` → `dayStartHour`): az éjjel 1-kor befejezett tanulás az előző naphoz tartozik.
- A hét **hétfőn** kezdődik.
- Demó: 180 nap, rögzített seed (`20261206`). A demóba szándékosan beépített összefüggések vannak
  (edzés → több mélyalvás; késői tanulás, alkohol, délutáni koffein → rosszabb alvás), hogy legyen mit felfedezni.
- Aktív kinézet: `localStorage['orbit.theme']` (eszközönként; törlése = alapértelmezés: Midnight, csempék).
  Mentett változatok: a szinkronizált `settings` táblában (`type: 'variant'`, a Sheet „Settings” lapján).
  A/B összehasonlítás állapota: `localStorage['orbit.ab']`, a szerkesztett változat: `localStorage['orbit.editingVariant']` (eszközönként).
- Fókusz-stopper (eszközönként, nem szinkronizál): `localStorage['orbit.focus']` (Leaving Orbit, iPhone-parancs,
  utolsó munkamenet-hossz trackerenként, alap 50 perc), `orbit.deviceId` (véletlen eszközazonosító),
  `orbit.focusAway` (mikor hagytad el az appot munkamenet közben). Pillantás-határ: **5 mp** (`GLANCE_MS`).
- Egészségcélok (Stats → Health gyűrűi): alvás **8 óra**, lépés **10 000** – Stats → Health → ceruza; a `prefs` rekordban szinkronizálódnak.
  Ugyanitt van az `upkeepOnToday` (alapból igaz): a Today-sor a ma esedékes vagy lejárt teendőkről.
- Stats nézet: `localStorage['orbit.statsView']` (`habits` / `health`, eszközönként): a Stats fül az utoljára nyitott nézettel nyílik.
- Drive-kapcsolat: `localStorage['orbit.sync']` (web app URL, kulcs, utolsó szerver-revízió, utolsó szinkron ideje) –
  eszközönként; törlése = leválasztás. Az adatbázis neve mindig `orbit` (helyi és Drive mód ugyanazt használja).
- Stats dashboard elrendezése: `localStorage['orbit.dashboard']`, kiválasztott időtartam: `localStorage['orbit.statsRange']`
  (mindkettő eszközönként; törlésük = alapértelmezés).
- Időtartamok: 7D / 30D / 90D / 1Y; a vödrözés automatikus: ≤31 nap napi, ≤120 nap heti, fölötte havi oszlopok.
  Az összehasonlítás mindig az előző ugyanilyen hosszú időszakkal történik.
- Egészségadat párosítása: a HealthDay sor az **ébredés napjára** van datálva, így a „d” nap szokása a „d+1” sorral párosul.
- A korai „Habits and your sleep” nézet helyén 2026-12-23 óta az összefüggés-labor van (lásd „Összefüggés-labor”).
- Napló: egy bejegyzés legfeljebb **30 000 karakter** (`MAX_JOURNAL_CHARS`, a rovatokkal együtt), és a tárolt JSON
  legfeljebb **39 000** (`MAX_JOURNAL_JSON`; a sortörés és az idézőjel JSON-ban 2 karakter, a backend 40 000 fölött szó
  nélkül eldobná). Mentés **700 ms** gépelési szünet után (`SAVE_MS`), és azonnal, ha elhagyod az oldalt vagy az appot.
  A Sheet „Text” stb. cellái 5000 karakternél levágódnak („…”); a teljes szöveg a `data` oszlopban van.
  Demó: 60 napból ~45 bejegyzés, seed `20261222`, a hangnem az aznapi hangulatot követi; a ma üres marad.
- Ismétlődő teendők: az esedékesség az utolsó elvégzéstől számít; a hónap naptári hónap (jan. 31. + 1 hónap = febr. 28.).
  Sárga („soon”): legfeljebb 3 napos gyakoriságnál csak az esedékesség napján, 2 hétig 1 nappal, 2 hónapig 3 nappal,
  fölötte 7 nappal előtte. A „In practice about every …” az utolsó legfeljebb 11 alkalom átlagos távolsága.

## Gyorsbevitel (Ctrl+K a laptopon)

Vesszővel elválasztva: `study 45m, gym 1h, pullups 14, mood 4, water 2, yesterday run 30`.
- Időtartam érték nélkül (`study`) → stopper indul.
- A felismert szavak trackerenként bővíthetők (szerkesztő → „Quick-log words”).
- Prefix is elég, ha egyértelmű (`stu 25` → Study 25 perc).
- Kezdőidő: `study 45m at 17:30` vagy `@1730` (2026-12-20 óta).


## Finomhangolás (7. mérföldkő, 2026-12-15)

A felhasználó 1–2 napos használat utáni visszajelzése alapján. Backend-változás nem kellett: a `data` JSON minden mezőt megőriz.

- **Today**: a felső kártya csak egy vékony sor: a nap szokásgyűrűje (x/y) és egy „Stats” link. A rögzített idő és a
  területsáv a Stats-ra költözött. A futó stopperek, a „Last night” kártya és a napi check-in maradt.
- **Szokásgyűrű definíciója** (`ringHabits` + `habitDays`, `lib/analytics.ts`):
  - Benne vannak a Today-n látszó, nem archivált, jó szokások. Kimaradnak a rekordok (metric) és a check-in értékelések.
  - Egy nap „kész”, ha teljesül a napi összegcél (ha van), különben ha van értéke.
  - Egy szokás attól a naptól számít, amelyik korábbi: a létrehozás napja vagy az első bejegyzés.
- **Stats teteje** (követi a 7D/30D/90D/1Y választót):
  - „Habit completion” vonal: a nap szokásainak hány %-a kész. Napi nézetben 7 napos mozgóátlag, hetiben/haviban a napok átlaga.
    Van egy „All habits” vonal és területenként egy-egy vonal. Az y-tengely a látható vonalakhoz igazodik, 0 és 100% között.
  - Gyűrűk: „Habits a day” (átlagos kész/összes, pl. 5.3/12) és „Time a day”. A „Time a day” gyűrű az időcélok
    napi részének összegéhez mér: a napi cél teljes egészében számít, a heti cél /7, a havi /30.
    Mindkettő mellett ott az eltérés az előző ugyanilyen hosszú időszakhoz képest.
  - Mellettük a leghosszabb futó széria, alattuk a „Split by area” sáv (óra és %).
- **Jelmagyarázat = kapcsoló** (`ChartCard` + `applyHidden`, `components/Chart.tsx`):
  - Kettő vagy több sorozatnál a jelmagyarázat elemei gombok. Az utolsó látható sorozat nem kapcsolható ki.
  - Halmozott oszlopnál a lekerekített tető a legfelső látható szegmensre kerül.
  - Tengelyszabályok:
    - oszlopnál 0-tól automatikus maximumig;
    - vonalnál mindkét vég a látható adathoz igazodik (`scale: true`);
    - a 100%-os „share” nézet marad 0–100;
    - a Mood/Energy vonal az 1–5 tartományon belül szűkül.
  - Ahol a jelmagyarázat csak színkulcs (a labor kártyái), ott `staticLegend`.
  - Szabály új grafikonhoz: a jelmagyarázat címkéje egyezzen a sorozat nevével.
- **Szokásbeállítások** (szerkesztő):
  - *One-tap amount*: időnél és darabnál egy koppintás ennyit rögzít. A hosszú nyomás (asztalon jobb klikk) megnyitja a részleteket.
  - *Done by default* (jó, pipás szokásnál): a bekapcsolás napjától minden nap kész, kivéve amit kihagyottnak jelölsz.
    Koppintás = kihagyás: egy `value: 0` bejegyzés jön létre, és a nap legutolsó bejegyzése dönt. Újabb koppintás = a kihagyás törlése.
    A korábbi napokhoz nem nyúl. Kikapcsolva a `defaultDoneFrom` törlődik, a régi kihagyások maradnak (0 = nem kész).
  - Időcél percben vagy órában (`goal.unit`). Napi célnál nincs „napok” mérték: a pipás szokásnál a napi cél
    egyszerűen „Every day”, a többinél napi mennyiség.
- **Laptop** (≥900 px): nagyobb check-in pöttyök (34 px) és nagyobb kompakt pirulák (44 px ikon, 15,5 px betű).
- **Gyűrű vagy szám**: Design Lab → Layout → „Highlights on Stats and Insights”:
  - *Rings* (alap): gyűrű, ahol van természetes cél;
  - *Numbers + trend*: szám kis trendvonallal.
- **Insights teteje**: alvásgyűrű és lépésgyűrű a saját célodhoz mérve (ceruza ikon → Health goals).
  Alatta mélyalvás, nyugalmi pulzus, HRV.
- **Szerkeszthető változatok**: az Apply-jal betöltött (vagy most mentett) változat lesz a „szerkesztett”.
  Ha a kinézet eltér tőle, megjelenik egy sáv („changes not saved yet”) három gombbal:
  - *Save to „név”*;
  - *Save as new*;
  - *Discard*.
  Másik változat alkalmazásakor a mentetlen módosítás visszavonható (Undo).

## Fókusz-stopper (8. mérföldkő, 2026-12-15)

- **Megnyitás:**
  - Időzítős szokás stopperének indítása után (csempe ▶, részletek, gyorsbevitel „study”) teljes képernyős nézet nyílik: `#/focus/<bejegyzés id>`.
  - A szerkesztőben szokásonként kikapcsolható („Focus view”), pl. Gymnél.
  - A Today futó-stopper kártyájára koppintva, vagy a részletek ⤢ gombjával bármikor visszanyitható.
- **Nézet:**
  - Nagy óra egy gyűrűben, ami a munkamenet hosszáig telik: 25 / 50 / 90 perc, „Goal · x” (a cél maradéka, ha legfeljebb 3 óra) vagy „Open”.
  - A célt elérve a gyűrű zöld lesz, „+x over” felirat jelenik meg, Androidon rezeg is.
  - Rövid biztató sor, a szokás céljának élő állása (előtte → ezzel a munkamenettel, %), mai összeg, széria.
  - Gombok: Pause/Resume, Stop, Discard.
  - A ⌄ gomb kicsinyít: a stopper fut tovább.
- **Szünetek:**
  - A bejegyzés `pauses` listájában tárolódnak, és szinkronizálnak.
  - A rögzített idő a szünetek nélküli idő. A laptopon leállított telefonos munkamenet is jól számol.
- **Az app elhagyása** („Leaving Orbit”, eszközönként):
  - *Ignore*: nem figyel. Ez az alap laptopon, ahol a munka más ablakban folyik.
  - *Count*: az 5 mp-nél hosszabb távollét megszakításnak számít. Ez az alap telefonon (érintőképernyő).
  - *Pause*: elhagyáskor azonnal szünet (`auto`), és a visszatéréskor neked kell folytatnod. 5 mp-en belüli pillantásnál az automatikus szünet törlődik.
  - Csak az az eszköz figyel, amelyik a munkamenetet indította (`focus.device`). Egy háttérben nyitva hagyott laptop nem számol.
  - A képernyő lezárása is elhagyásnak számít; ezt a böngésző nem tudja megkülönböztetni.
  - A távozás ideje a `localStorage`-ban van, így akkor is számít, ha közben az iOS bezárta az appot.
- **Wake Lock:** futás közben a képernyő ébren marad („Screen stays on”). Szünetben és háttérben elengedi.
  2026-12-20 óta a ⚙ alatt kikapcsolható („Keep the screen on”, eszközönként). Ez arra az esetre kell, ha iPhone-on
  ettől halkulna a háttérben szóló zene. Az Orbit maga nem játszik le hangot.
- **Laptopon** teljes képernyő gomb.
- **iPhone Focus mód:**
  - Beállítás a ⚙ alatt: „iPhone Focus mode (Shortcuts)”, a parancs neve (alap: „Orbit Focus”), és opcionálisan indítás minden munkamenetnél.
  - A gomb `shortcuts://run-shortcut?name=…` linket nyit.
  - **Kipróbálandó a telefonon:** megnyílik-e a Shortcuts, lefut-e a parancs, és hogyan jutsz vissza az Orbitba
    (bal felső „◀ Orbit” vagy app-váltó). Más appokat egy webapp nem tud letiltani.
- **Összegző kártya** a Stop után: +perc, mai összeg, cél előtte → utána, széria, megszakítások, szünetek.
  „Another” = új munkamenet ugyanarra a szokásra. A Stop visszavonható (Undo).
- **Írási ütközés ellen:** a stopper minden módosítása egy Dexie-tranzakcióban olvas és ír (`modify`, `lib/actions.ts`).
  Két gyors koppintás (hossz + Pause) így nem írja felül egymást. Ezt a böngészős próba hozta elő.
- Backend-változás nem kellett: a `pauses` és a `focus` a bejegyzés `data` JSON-jában utazik.

## Célok (9. mérföldkő, 2026-12-20)

- **Hol:** a Records fül tetején (Goals), alatta a rekordok. Egy cél kártyája: haladás, sáv egy jellel a tervezett
  ütem mai helyén, előrébb/lemaradva, határidő. Részletes oldal: `#/records/goal/<id>` (külön chunk, `screens/GoalPage.tsx`).
- **Típusok:**
  - **Record**: érték egy rekordon (pl. 3:00 plank, 5 km 22:00 alatt). A kiindulópont a rekord állása a felvételkor;
    „jobb” irányú rekordnál a cél felvétele óta mért legjobb számít, irány nélkülinél (testsúly) a legutóbbi mérés.
  - **Total**: egy szokás összege egy kezdőnaptól (pl. 150 óra tanulás). Idő órában, darab egységben, pipás szokás
    napokban. „From the first log” = a szokás első bejegyzésétől számol.
  - **Steps**: pipálható lépések (pl. félmaraton, nyelvvizsga), a cél oldalán pipálhatók és bővíthetők.
- **Határidő (opcionális):** egyenes tervezett ütem a kezdőnaptól a határidőig. Kijelzés: „5 h ahead / 2 steps behind”,
  ±2%-on belül „On track”. „To make the deadline: 4.5 h a week” (összegnél heti mennyiség, lépésnél „1 step every N days”).
- **Becsült befejezés:** az utolsó 4 hét (28 nap; rövidebb célnál a kezdet óta) tempójából. Ha nincs mozgás: „No progress
  in the last 4 weeks”.
- **Lezárás:** a teljesült cél magától a **Past goals** közé kerül (toast, Visszavonás). A visszavont vagy újranyitott cél
  többé nem zárul le magától (`autoDone: false`), kézzel jelölhető késznek. **Lejárt határidő** a kártyán és az oldalon:
  Mark as done / Move deadline (+2 hét, +1 hónap vagy dátum) / Archive.
- **Kapcsolt szokások:** a cél oldalán a heti állásuk (a szokás heti céljához mérve, ha van) és egy grafikon: hány napon
  csinálod hetente, az utolsó 12 hétben (egy skála, 0–7 nap). Összeg-célnál a számolt szokás mindig látszik.
  Rossz szokás nem kapcsolható.
- **Grafikon:** haladás a tervezett ütemmel (szaggatott) és a célvonallal, egy tengelyen; táblázat-nézet heti sorokkal.
- **Szinkron és backend:** új `goals` tábla és „Goals” lap. A backend verziója **2** (`BACKEND_VERSION`); a „Goals”
  lapot a backend a következő kéréskor magától létrehozza egy régebbi Orbit DB-ben is, `setup()` nem kell, új
  engedély sincs. Az app a célokat **csak 2-es vagy újabb backendnek küldi** (egy régebbi szó nélkül eldobná őket):
  addig a készüléken várnak (Records és Data and sync: figyelmeztetés), a frissítés utáni első szinkron feltölti őket.
  Egy régi app az új backendtől „The backend is newer than this app. Reload Orbit” hibát kap, újratöltés után rendben.
- **Demó:** 5 mintacél (a tervhez képest előrébb, egy lejárt, egy teljesült); egy régebbi demó egyszer megkapja őket.
- **Ellenőrizve:** tsc, production build, 57 backend-teszt; böngészőben demó adattal (laptop és telefon méret):
  lépés pipálása, új összeg-cél automatikus lezárása és újranyitása, határidő áthelyezése, m:ss célérték kettőspont
  nélkül, törlés. Helyi régi (1-es) és új (2-es) háttérrel: a cél a régi háttérnél vár, a frissítés után az első
  szinkron feltölti, és létrejön a Goals lap.

## Finomítások (2026-12-20)

- **Alvás 1D nézet:**
  - Az Insights választóján 1D / 30D / 90D / 1Y van. Az 1D egyetlen éjszakát mutat: `#/insights/night/<dátum>`
    (a dátum a felébredés napja), ‹ › lépteti az éjszakákat.
  - Tartalma: alvás a célhoz képest, lefekvés → ébredés, ágyban töltött idő, alvásszakaszok (perc, %, eltérés),
    nyugalmi pulzus, HRV, hatékonyság, légzés, SpO₂, bőrhő, napközbeni alvás, aznapi lépések.
  - Minden eltérés az előtte lévő 30 éjszaka átlagához képest.
  - A Today alváskártyája az 1D nézetet nyitja; a menü Insights füle az átlagokat.
- **Időmezők kettőspont nélkül** (`autoColon`, `lib/format.ts`):
  - Rekordok `m:ss` mezője és a másodperces mérőszámok egyéni mezője: 145 → 1:45, 2412 → 24:12.
  - Ezek a mezők iPhone-on számbillentyűzetet kapnak.
  - Az időtartam egyéni mezője marad szöveges, mert ott a puszta szám perc (40 = 40 perc).
- **Kezdőidő kézi bejegyzésnél:**
  - Időtartamnál a részleteknél egy „Start” mező van (1730 → 17:30). A következő hozzáadásra érvényes:
    az egyéni értékre és a +perc gombokra is.
  - A bejegyzés `start`/`end` időt kap, így a napszak-grafikonok a valódi helyre teszik.
  - Meglévő bejegyzésnél a ceruzával a kezdőidő is szerkeszthető. Ilyenkor a vég a percekből számolódik,
    és egy stopperes bejegyzés szünetei törlődnek.
  - Gyorsbevitel: `study 45m at 17:30`.
- **Javított hiba:** időtartamnál az egyéni mezőbe írt `1:30` eddig 2 percnek számított. Most 1 óra 30 perc (óó:pp).

## Tasks fül és Stats összevonás (10. mérföldkő, 2026-12-21)

- **Navigáció:** Today, Records, Stats, **Tasks**, More. Az Insights megszűnt mint külön fül: a **Stats** fül tetején
  **Habits | Health** választó van (`#/stats/habits`, `#/stats/health`, egy éjszaka: `#/stats/health/night/<dátum>`).
  A puszta `#/stats` az utoljára nyitott nézetet mutatja. A régi `#/insights/...` címek átirányítanak (könyvjelzők,
  régi linkek). A Today alváskártyája továbbra is az egy éjszakás nézetet nyitja.
- **Tasks fül** (most: ismétlődő teendők, „Upkeep”; később ide jönnek az egyszeri teendők és projektek, 14.):
  - Lista esedékesség szerint: **Due** (lejárt: piros, „3 days late”; hamarosan: sárga, „Due today”, „In 2 days”) és
    **Coming up** (halványabb, „In 3 weeks”). Soronként: gyakoriság, mikor csináltad utoljára, **Done** gomb (ma, egy
    koppintás, visszavonható). Telefonon a státusz a név alá kerül.
  - Részletek (sorra koppintva): elvégzés ma vagy egy választott napon, hányszor és mióta, a tényleges átlagos gyakoriság
    a tervezetthez képest, előzmények (dátum, hány nappal az előző után, törlés visszavonással), jegyzet, Edit.
  - Szerkesztő: név, „Every N days / weeks / months”, utoljára mikor (Today / Earlier + dátum / Not yet; csak új
    teendőnél), terület (szín), ikon (a háztartási ikonok elöl: olló, ing, mosógép, fürdő, autó, mancs, sztetoszkóp…),
    jegyzet, Delete. Üres fülön 4 példa (növényöntözés, ágynemű, hajvágás, fogorvos).
  - **Today-sor:** „2 tasks due (1 late)” a nevekkel, csak ha valami ma esedékes vagy lejárt; a Tasks fül alján
    kikapcsolható (szinkronizál).
- **Adat:** nincs új tábla (trackerek + bejegyzések, `every` mező). A Sheet „Trackers” lapjának „Every” oszlopa
  („every 5 weeks”) a backend 3-mal jött (11. mérföldkő).
  Egy még nem frissült app a teendőket nem teszi ki a Today-re (`showOnToday: false`), de a régi Stats scoreboardon
  átmenetileg megjelenhetnek.
- **Demó:** 6 minta-teendő 6 hónapnyi előzménnyel (egy lejárt, kettő hamarosan esedékes); egy régebbi demó egyszer megkapja.
- **Ellenőrizve:** tsc, production build; böngészőben demó és saját mód, laptop és telefon méret: Done és előzmény-törlés,
  elvégzés tegnapra, új teendő korábbi dátummal (2 havonta → helyesen 11 napja lejárt), „Not yet”, példából indított
  új teendő, szerkesztés és törlés, a Today-sor be- és kikapcsolása, a Habits | Health váltó, a `#/stats` emlékezete és
  az `#/insights/night` átirányítás. Konzolhiba nem volt.

## iPhone képernyőidő (12. mérföldkő, 2026-12-22)

- **Út:** iPhone Shortcuts-parancs (éjjel 0:30, az utolsó 3 nap) → Orbit backend (`screenPush`, saját kulccsal) → „Screen time”
  lap → a szokásos szinkronnal az eszközökre. Beállítás: [docs/screen-setup.md](docs/screen-setup.md).
- **Miért így:** az iOS csak egy, a telefonon futó parancsnak adja ki a képernyőidőt (webappnak, szervernek nem). A parancs egyszerű
  szöveget küld (`# 2026-12-21`, alatta `Instagram (52m)` sorok, ahogy az iOS 27 kiírja; `Instagram | 52m` és `Instagram 52m` is jó), a szigorú feldolgozás a backendben van
  (`v1/backend/src/ScreenIn.js`), mert ott tesztelhető.
- **Hol látszik:** Stats → Health → **Screen time**: az utolsó 7 lezárt nap átlaga és a változás az előző héthez képest (mindkét
  hétben legalább 4 nap adat kell hozzá), oszlopok a választott időtartamra, a legtöbbet használt appok. Egy appra koppintva
  (`#/stats/health/app/<név>`) a saját trendje, aránya, leghosszabb napja és a hét napjai szerinti átlaga.
  2026-12-23 óta könnyebb megtalálni: a Health nézet tetején „Screen time” csempe (koppintásra a kártyára ugrik), link a
  More → Data and sync kártyáján (`#/stats/health/screen`), az 1D nézetben pedig „Phone the day before”.
- **Beállító kártya:** More → Data and sync → iPhone screen time: Set up, Copy (cím, kulcs), New key, Turn off, utolsó jelentés.
  Két napnál régebbi jelentésnél és nem értett soroknál szól.
- **Döntések:**
  - Weboldalak neve sehol nem tárolódik, csak a perceik összege; ez nincs a napi összegben, mert a böngésző ideje már tartalmazza.
  - Naponta egy sor, nem apponként egy (az évente több ezer sor lenne).
  - A nap éjféltől éjfélig tart (ahogy az iPhone számol), nem a hajnali 4-es logikai nap.
  - Hiányzó nap = nincs adat, nem nulla; az átlag csak a meglévő napokból számol. A mai, még növő nap kimarad.
  - Egy későbbi jelentés felülírja a napot, üres jelentés soha. Az utolsó 3 nap küldése miatt egy kimaradt éjszaka pótlódik.
  - A nem egyértelmű időket (pl. „1:05”) a backend kihagyja és megszámolja, nem találgat.
- **Határok:** legfeljebb 45 napos adat, 200 000 karakter egy kérésben, 80 app naponta név szerint, 60 karakteres név, napi 24 óra.
- **Backend 4:** új „Screen time” lap (magától jön létre), `screenPush` és `screenKey` művelet. A sémaverzió marad 3. 72 teszt.
  A helyi háttér `--old` kapcsolója most a 3-as backendet játssza; a `GET /__shortcut?days=28` az iPhone parancsát.
- **Ellenőrizve:** tsc, production build, 72 háttérteszt; böngészőben demó (30D/90D/1Y, táblázat, app-oldal, laptop és telefon méret)
  és saját mód: régi backend → „needs a newer backend” → frissítés → Set up → 28 nap importja → szinkron → hibás sor jelzése →
  New key (a régi kulcs elutasítva) → Turn off. Konzolhiba nem volt. **Valódi iPhone-ról (iOS 27.0.1) is megérkezett az adat 2026-12-23-án** (3 nap, kihagyott sor nélkül);
  az éjszakai automatikus futás első ellenőrzése 2026-12-24 reggel.

## Összefüggés-labor (13/A mérföldkő, 2026-12-23)

- **Hol:** Stats → Health, két kártya:
  - **What affects your sleep:** szokások, 21:00 utáni munka/tanulás, telefonozás, lépések → a rá következő éjszaka (teljes alvás, mélyalvás,
    REM, HRV, nyugalmi pulzus, lefekvés ideje).
  - **What sleep does to your day:** több alvás / mélyalvás, korábbi lefekvés, magasabb HRV → aznapi check-in (hangulat, energia, stressz, fókusz).
- **Tényező oldala** (`#/stats/health/lab/<tényező>/<mérőszám>`): a két átlag, a különbség, minden éjszaka egy pötty, csak hétköznap / csak
  hétvége / a második éjszaka, és a többi mérőszám. A `#/stats/health/lab` a kártyához görget.
- **Ítéletek:**
  - *Clear*: a sok összehasonlítás ellenére is kilóg (Benjamini–Hochberg, 5%).
  - *Maybe*: a 95%-os tartomány nem tartalmazza a nullát, de lehet véletlen is.
  - *No clear difference*: a tartomány mindkét irányt megengedi.
  - Kevés adat: „5 of 8 nights so far”. Legalább **8 éjszaka vele és 8 nélküle** kell (`MIN_NIGHTS`).
- **Számolás** (`lib/labmath.ts`, tiszta függvények): hétköznap csak hétköznappal, hétvége (péntek és szombat éjszaka) csak hétvégével, a két
  válasz súlyozva összevonva; Welch-féle szórás és t-eloszlás. Egy rész kimarad, ha valamelyik oldalán 3-nál kevesebb éjszaka van.
- **Párosítás** (`lib/lab.ts`), az utolsó 12 hónap:
  - Egy szokás „nélküli” nap csak az lehet, amikor bármit rögzítettél az Orbitban; a kihagyott napok ismeretlenek.
  - A napok több mint 80%-án végzett időtartam- vagy darabszokásnál a szokásosnál több / kevesebb a kérdés (medián).
  - Késői munka/tanulás: legalább 15 perc stopper 21:00 után a Work vagy a Study területen; az olvasás (`t-reading`) nem számít bele.
    Kezdőidő nélküli bejegyzésnél a nap ismeretlen.
  - Képernyőidő és lépés: a saját mediánod feletti napok a többivel szemben.
- **Határok:** korreláció, nem ok-okozat (a kártya is kiírja). Az iPhone csak napi összeget ad, ezért a lefekvés előtti telefonozás hatása
  külön nem látszik.
- **Ellenőrizve:** 15 teszt: a t-eloszlás táblázati értékei, a hétvége nem téveszti meg, a beépített hatásokat jó mérettel és iránnyal
  találja meg; hatás nélküli, generált életekben 2880 összevetésből 4 téves „Clear” (60 laborból 4-ben). Böngészőben demó (laptop, telefon,
  sötét és világos téma), kevés adatos állapot, és saját mód helyi háttérrel (28 nap képernyőidő). Konzolhiba nem volt.

## Napló (11. mérföldkő, 2026-12-21)

- **Hol:** `#/journal` (naptár, keresés, lista) és `#/journal/<dátum>` (az adott nap). A Today alján egy sor
  („Write about today”, vagy a megírt bejegyzés eleje és szószáma); More → Journal. Saját fület nem kapott (a Today-sor
  a fő belépő); a Today-sor a Journal oldalon kikapcsolható (szinkronizál).
- **Írás:** egy nagy szövegmező, a szöveggel nő. Alatta a bekapcsolt rovatok: **Thoughts**, **Feelings**, **Plans**
  (a nap oldala alján, „Sections”; szinkronizál, alapból egy sincs). Egy rovat, amibe már írtál, kikapcsolva is látszik.
  Szószám; 80% fölött karakterszámláló; a határnál levágja és szól. „Saving…” / „Saved”; Delete visszavonással.
  Üres bejegyzés nem jön létre attól, hogy megnyitod a napot.
- **Kontextus** (a szöveg fölött, a meglévő adatokból): az aznapi check-in értékek (Mood 4/5, Energy…), alvás, hány
  szokás lett meg, mennyi idő van rögzítve.
- **Naptár:** havonta, a megírt napok kiemelve, a mai keretezve, jövőbeli napok inaktívak. **Széria:** egymást követő
  megírt napok; a még üres ma nem töri meg. **Keresés:** kis- és nagybetű, ékezet nem számít („kave” megtalálja a
  „kávé”-t), találatonként egy kiemelt részlet.
- **Szinkron:** a `journal` tábla csak 3-as vagy újabb backendnek megy (`TABLE_SINCE`). Régi backend mellett a
  bejegyzés az eszközön vár, a Journal oldalon és a Data and sync alatt ezt jelzi; a backend frissítése utáni első
  szinkron feltölti. A „waiting” jelzés táblánként számol (célok és napló külön mondatban).
- **Privát:** csak a készülékeiden és a saját Drive-od „Orbit DB” táblázatában (és a heti mentésekben) van. A 17.
  mérföldkőben Claude csak külön engedéllyel láthatja.
- **Ismert korlát:** ha egy bejegyzést két eszközön egyszerre szerkesztesz, a később mentett győz (mint minden
  rekordnál); a nyitott szerkesztő nem frissül a másik eszköz változásával.
- **Backend 3** (`v1/backend/src/Tables.js`): új „Journal” lap (Date, Words, Text, Thoughts, Feelings, Plans), a
  „Trackers” lapon új „Every” oszlop (sémaverzió 3, a meglévő lapba magától kerül be az első kérésnél). 61 teszt.
  A helyi háttér `--old` kapcsolóval 2-es backendként indul, a `GET /__update` „frissíti” (a launch.json
  `orbit-backend-dev-old`, port 8788): így próbálható ki a várakozás és a frissítés utáni feltöltés.
- **Ellenőrizve:** tsc, production build, 61 háttérteszt; böngészőben demó és saját mód, laptop és telefon méret:
  automatikus mentés (és mentés oldalváltáskor a késleltetés előtt), rovat be- és kikapcsolás, Today-sor, keresés
  ékezettel, 31 000 karakteres beillesztés (30 000-re vágva), sortörés- és idézőjel-tömeg (a tárolt méret 39 125),
  Delete + Undo, régi backend → várakozás → frissítés → feltöltés („Journal” lap és „Every” oszlop létrejött), új
  eszköz letölti a bejegyzést. Konzolhiba nem volt.

## Napszámláló – Days (13/C mérföldkő, 2026-12-24)

- **Hol:** Records fül, Goals és Records között. Legfeljebb 3 kitűzhető a Today tetejére (gombostű ikon). Azon a napon, amikor
  egy számláló elér valamit (100, 200, 300, 500 nap, utána minden 500., és minden év), a Today-en egy sor jelzi.
- **Típusok** (`Tracker.counter`):
  - *Since*: eltelt napok. „Start again from 0” ma vagy egy korábbi napra; a régi körök a History-ban maradnak, a nullázás visszavonható.
  - *Until*: hátralévő napok, egyszeri, havi vagy évi. Évinél az első dátum évszáma számít: „Mar 3 · 57 years”.
  - *Between*: kezdet–vég, sávval („108 of 144 days over”, 36 days left).
- **Magától megjelenik:** a nem archivált rossz szokások tiszta napjai („From your habits”) és a nyitott célok jövőbeli határideje („From your goals”).
- **Sorrend:** előbb a visszaszámlálók (a legközelebbi elöl), aztán az eltelt napok (a leghosszabb elöl), végül a lejártak.
- **Rossz szokások:**
  - Szerkesztő: „Last time before you tracked it here” (`lastSlip`): a tiszta napok a rákövetkező naptól számítanak; üresen a felvétel
    napjától. „What a week of it used to cost” (`saves`): pénz vagy idő.
  - A szokás Stats-oldalán: legjobb széria (eddig „—” volt), „Clean runs” (a megcsúszások közti körök), megspórolt összeg a mostani körre.
  - Mérföldkövei sűrűbbek az elején: 7, 14, 30, 60 nap is.
- **Adat:** minden számláló egy tracker `counter` mezővel (mint a teendők `every` mezője), egy nullázás = egy bejegyzés, a kitűzöttek a
  `prefs` rekordban (`pinnedDays`). A szokásokból, Statsból, célokból és a laborból ki van szűrve (`useTrackers`). A backend nem változott.
- **Javítva közben:** a Today a 420 napnál régebbi megcsúszást nem látta, ezért túl sok tiszta napot mutathatott volna.
- **Korlát:** kezdőképernyő-widget nincs (webapp iPhone-on nem tud ilyet); csak egész napokat számol.
- **Ellenőrizve:** 11 új teszt (hónapvégek, szökőnap, óraátállítás, mérföldkövek, nullázások, tiszta körök), tsc, build; böngészőben demó
  és saját mód a helyi backenddel (feltöltés, törlés, visszatöltés), telefon- és laptopméret, sötét és világos téma. Valódi iPhone-on még nem.

## Szabadnap és Review (13/D mérföldkő, 2026-12-24)

- **Szabadnap:** a Today felső sorában „Day off”: ok (Sick / Travel / Rest), első és utolsó nap, előre és utólag is, egyszerre legfeljebb
  92 nap. Utána külön sor mutatja, onnan szerkeszthető vagy törölhető; minden mentés visszavonható.
- **Egy szokás egy napra:** hosszú nyomás a csempén → „Excuse today” (visszavonás ugyanott: „Not excused”).
- **Szabályok** (`stats.ts`: `aggregate` → `DayMap.off`, `goalTarget`):
  - A széria áll: a szabadnap nem növeli és nem töri meg. Ha a szokást aznap mégis megcsinálod, rendes napnak számít.
  - Kimarad a Today gyűrűjéből, a Consistency-ből és a szokásteljesítésből.
  - Heti és havi cél arányosan kisebb, felfelé kerekítve (heti 3 nap, 2 szabadnap → 3; heti 7 óra → 5 óra). A teljesen szabad hét kimarad.
  - „Done by default” szokás ilyenkor nem kész, hanem szabad. Rossz szokásra, értékelésre és rekordra nincs hatása.
  - Labor: a Sick napok utáni éjszakák és a Sick napok check-injei kimaradnak az összehasonlításból; a másik két ok marad.
- **Review** (Stats harmadik nézete, `#/stats/review/week|month|year/<nap>`):
  - Szokások %, alvás, idő területenként, check-in átlagok, szabadnapok, események (elért cél, rekord, leghosszabb széria, számláló-mérföldkő).
  - Csak befejezett napok: a futó időszak tegnapig tart, és az előző időszak ugyanannyi napjával van összevetve.
  - Nincs összevetés, ha az előző időszak elején még nem volt naplózás (hét: 1, hónap: 4, év: 31 nap türelem).
  - „Worth noticing”, legfeljebb 3 mondat: 7+ napja hallgató szokás (ha addig legalább 3-szor lett volna szokásos), nagy változás
    (héten 40, hónapon/éven 25 százalékpont), alvás ± 30 perc (hónap/év: 20), leggyengébb hétköznap, sok üres nap.
  - Today-sor az új hét, hónap vagy év első napján; kapcsoló a Review alján (`reviewOnToday`).
- **Year in pixels:** az éves nézetben 12 hónap × 31 nap; Mood, Energy, Stress, Focus, Sleep, Habits. Koppintásra az aznapi naplóoldal.
- **Adat:** rejtett tracker (`t-dayoff`, `dayOff` mező), naponta egy bejegyzés (`off-<dátum>` azonosító, az ok a `note` mezőben); a felmentés
  a szokás 0 értékű bejegyzése `excused` jelzéssel. A Review semmit nem tárol. A backend nem változott, újratelepítés nem kell.
- **Ellenőrizve:** 19 új teszt, tsc, build; böngészőben demó és saját mód a helyi backenddel (feltöltés, törlés, visszatöltés), telefon- és
  laptopméret, sötét és világos téma. Valódi iPhone-on még nem.

## Teendők (14/A mérföldkő, 2026-12-24)

- **Tasks fül:** „To do | Upkeep” (`#/tasks/todo`, `#/tasks/upkeep`). Csoportok: Late, Today, Next 7 days, Later, No date, Waiting for someone,
  With Claude, Done in the last 7 days. Az utóbbi öt összecsukható (`localStorage['orbit.todoFold']`, eszközönként).
- **Beírás egy sorban** (`lib/todoparse.ts`): nap (angol és magyar szavak, dátum), időpont, hossz, `#terület`, `@claude`, `@wait`. Ha több nap van a
  sorban, az utolsó számít. A felismert részek címkék; egy koppintás visszateszi a szót a címbe. A Today gyorssorában: `todo …`.
- **Today-kártya:** a lejárt és a mai saját teendők, pipálhatók; kapcsoló a Tasks fül alján (`todosOnToday`).
- **Lépések** (részfeladatok): a feladat lapján; dátum nélkül nem külön sorok a listában.
- **Összefésülés** (`lib/todomerge.ts` és a háttér `TodosIn.js`: **együtt módosítandók**, teszt hasonlítja össze őket): mezőcsoportonként a
  későbbi szerkesztés nyer. Oka: ha a legfrissebb rekord nyerne, egy offline telefon pipája visszaállítaná a Notionben átírt határidőt.
- **Orbit Notion** (`backend/notion/`, beállítás: `docs/notion-setup.md`): 5 percenként a változások, óránként minden nyitott feladat. Egy futásban
  legfeljebb 40 írás. A Notionben soha nem töröl. A mezőket típus és gyakori név alapján ismeri fel, így a saját adatbázis nevei nincsenek a
  nyilvános repóban. Futási keret: napi 90 perc, az Orbit Health-szel közösen; ezért kell a csendes futásnak rövidnek lennie.
- **Notion API:** a `2026-12-01` verzióhoz írva, a dokumentáció alapján.
- **Ellenőrizve:** 101 háttér- és 55 app-teszt, tsc, build; böngészőben demó és saját mód a helyi háttérrel és próba-Notionnel (egyidejű szerkesztés
  mindkét oldalon, régi háttér), telefon- és laptopméret, sötét és világos téma. **Valódi Notionnel és iPhone-on még nem.**

## Stats és Insights (3. mérföldkő)

2026-12-21 óta az Insights a Stats fül **Health** nézete (`#/stats/health`); az alábbi leírás az eredeti állapot.

- **Stats** (`#/stats`): időtartam-szűrő, fő szám (rögzített idő az előző időszakhoz képest), csempék (szokásteljesítés,
  aktív napok, leghosszabb futó széria), alatta widgetek. **Customize** gomb: widget fel/le, fél/teljes szélesség,
  fogaskerék (melyik tracker/terület), törlés, „Add widget”, Reset.
- Widgetek: Time by area (halmozott oszlop), Where your time went (szegmentált sáv), This period vs last,
  Habit scoreboard (konzisztencia + széria, kattintva részletoldal), When you do it (hét × óra hőtérkép),
  Calendar heatmap, Trend (céllal és 7 napos átlaggal), Mood and energy, Weekly rhythm, Records.
- **Tracker-részletoldal** (`#/stats/t/<id>`, a scoreboardról vagy a tracker lap grafikon-ikonjáról): széria, legjobb széria
  (heti célnál hetekben), konzisztencia, összeg/átlag; naptár, trend, hét napjai, napszak, utolsó bejegyzések.
- **Insights** (`#/insights`): átlagos alvás, mélyalvás, nyugalmi pulzus, HRV, lépés; alvásfázisok, alvásablak
  (elalvás → ébredés, lefekvési idő szórása), RHR és HRV vonal 7 napos átlaggal, lépések, és egy korai „Habits and your sleep” nézet
  (2026-12-23 óta a labor váltja). Demó módban generált alvásadat; valódi adat a 6. mérföldkőtől (Fitbit Air → Google Health).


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
- **Mentett változatok**: a teljes kinézet + a Ma elrendezés + a Stats widgetek elrendezése egy névvel. Apply / mentés a
  változatba (7. mérföldkő óta szerkeszthető, lásd fent) / átnevezés / törlés. Shuffle = véletlen kombináció, Reset = alapértelmezés (mindkettő visszavonható).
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
  - A háttér-script csak két engedélyt kér: `drive.file` (csak a saját fájljai) és `script.scriptapp`
    (időzítő). A 6. mérföldkő óta is ennyit; a Google Health egy külön scripté (lásd lent).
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

Beállítás: [`docs/health-setup.md`](docs/health-setup.md).

- **Kód:**
  - `backend/health/` (Orbit Health): `Health.js` (API-olvasás), `Auth.js` (külön Google-belépés),
    `Backend.js` (küldés a háttérnek), `Main.js` (`setupHealth`, `healthPull`, `disableHealth`);
  - `backend/src/HealthIn.js` (fogadás, ellenőrzés, tárolás, egészség-kulcs);
  - az appban `lib/sync.ts` (állapot), `screens/SyncPanel.tsx` (Health szakasz), `screens/Today.tsx` (`LastNight`).

### Döntés: két Apps Script projekt (2026-12-15)

- **Ok:** az első változat egy scriptben kérte a `drive.file` és a `googlehealth.*` engedélyeket. A Google
  elutasította: `400 invalid_request`, *„This request contains scopes that cannot be requested together”*
  (a felsorolt összeférhetetlen scope-ok: `drive.file` és a három `googlehealth.*`).
- **Megoldás:** két script ugyanabban a „Personal” Cloud projektben:

| | Orbit backend (`src/`) | Orbit Health (`health/`) |
|---|---|---|
| Apps Script engedélyek | `drive.file`, `script.scriptapp` | `script.external_request`, `script.scriptapp` |
| Saját Google-belépés | – | 3× `googlehealth.*.readonly` (`authorizeHealth()`) |
| Web app | igen (az app és az Orbit Health hívja) | **nincs** (kívülről nem hívható) |
| Időzítő | heti mentés | `healthPull` 15 percenként |

### Döntés: külön Google Health-belépés (2026-12-15)

- **Ok:** a két scriptes változatban az Orbit Health az Apps Script saját tokenjével (`ScriptApp.getOAuthToken`)
  hívta a Google Health-et. Élesben: `403 DISALLOWED_OAUTH_SCOPES`, mert a Google Health csak olyan tokent fogad
  el, amelyben kizárólag Google Health-engedély van. Az Apps Script tokenjében mindig benne van a
  `script.external_request` és a `script.scriptapp` is.
- **Megoldás:** saját OAuth-folyamat (`Auth.js`, külső könyvtár nélkül):
  - kliens: „Orbit Health”, *Web application*, a Personal projektben; redirect URI
    `https://script.google.com/macros/d/<Script ID>/usercallback`;
  - `authorizeHealth()`: link pontosan a 3 scope-pal, `access_type=offline`, `prompt=consent`, PKCE S256,
    Apps Script state token (`authCallback`, 10 perc), `include_granted_scopes` nélkül;
  - `authCallback()`: kódcsere, csak akkor fogadja el, ha a kapott scope-ok pontosan a 3 Google Health scope;
  - `healthToken_()`: access token a User Propertiesben (lejárat előtt 1 perccel frissít); refresh tokennel
    frissít, és minden frissítésnél ellenőrzi a scope-ot; 401-re egyszer újra próbálja friss tokennel;
  - `disableHealth()`: visszavonás (`oauth2.googleapis.com/revoke`) és törlés.
- **Kompromisszum:** van tárolt refresh token (csak Google Health olvasás) és kliens-titok, a felhasználó
  fiókjában (User/Script Properties). A felhasználó jóváhagyta (2026-12-15).

- **Kapcsolat:**
  - Az Orbit Health a háttér web app címére küld `op: 'healthPush'` kérést. A címet az `ORBIT_BACKEND_URL`,
    a kulcsot az `ORBIT_HEALTH_KEY` Script Property adja; egyik sincs a repóban.
  - A kérés Google-tokent nem visz.
  - A háttér a POST-ra 302-vel válaszol `script.googleusercontent.com/macros/echo?…` címre. Az Orbit Health ezt
    kézzel követi, más hostra mutató átirányítást nem.
- **Egészség-kulcs** (`ORBIT_HEALTH_KEY`, a háttér `showHealthKey()` hozza létre, 64 hex):
  - csak `healthPush`-ra jó; az app kulcsa pedig `healthPush`-ra nem jó;
  - `resetHealthKey()` cseréli, `removeHealthKey()` kikapcsolja.
- **Ellenőrzés a háttérben:**
  - legfeljebb 130 napos ablak, amely nem nyúlhat a jövőbe 2 napnál tovább;
  - dátum csak az ablakon belül; csak ismert mező, csak szám, életszerű tartományban (`HEALTH_RANGE`);
  - ami ezen kívül esik, elvész; a hibás ablakot a háttér egészében elutasítja (`bad-request`).
- **Üzenetfajták:**
  - adat (`from`, `to`, `days`, `ok`), ha változott valami;
  - csak állapot (`error`), ha semmi nem változott, vagy a Google Health hibát adott;
  - `off` (`disableHealth()`).

### Működés

- **Hitelesítés:** az Orbit Health a külön belépésből kapott, csak Google Health-scope-os tokennel hívja a
  `https://health.googleapis.com/v4/users/me/` API-t (lásd a döntést fent).
- **Google Cloud projekt: „Personal” típus.** A Google Cloud dokumentáció szerint ilyenkor csak a létrehozó
  fiók adhat engedélyt; nincs 7 napos tokenlejárat, 100 fős korlát és „unverified app” képernyő. A háttér is
  ezt a projektet használja (2026-12-15 óta). Tartalék: External + *In production*.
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
- **Ütemezés:**
  - `setupHealth()` az utolsó **120 napot** tölti be egyetlen küldésben (a Fitbit Air ~3 hónapos).
  - Utána a `healthPull` 15 percenként az utolsó 4 napot olvassa újra.
  - Ha az eredmény ugyanaz, mint a legutóbb elküldött (`ORBIT_SENT`, legfeljebb 8000 karakter), csak állapotot
    küld.
  - A háttér csak a változott sort írja (új rev).
- **Kvóták** (fogyasztói fiók): futásonként ~8 Health API-hívás + 1–2 háttérhívás, napi ~96 futás, ami ~1000
  UrlFetch-hívás a napi 20 000-es keretből. Az időzítő futásideje napi ~10 perc a 90 perces keretből.
- **Hibák:**
  - rövid kódok a háttér `ORBIT_HEALTH_STATUS` Script Propertyjében (`health-auth`, `health-not-linked`,
    `health-api-disabled`, `health-denied`, `health-partial`…);
  - az Orbit Health saját kódjai a naplóban: `not-configured`, `backend-unauthorized`, `backend-unavailable`,
    `backend-bad-redirect`;
  - a Google Health 429/5xx válaszait háromszor, a háttér `busy`/elérhetetlen válaszát egyszer próbálja újra;
  - egy hibázó adattípus a tárolt értékeit megtartja.
- **Sémaverzió (`ORBIT_SCHEMA` = 2):** a Health lap négy új olvasható oszlopot kapott (Efficiency, Naps, Breathing,
  Skin temp Δ). A régi adatbázisban a `migrateSchema_` a gépi oszlopok elé szúrja be őket (`insertDimension`),
  egyszer, adatvesztés nélkül.
- **Backend-protokoll:** a `version` maradt 1. A `ping` és a `sync` válasza `health` mezőt kapott. Új művelet
  a `healthPush` (csak egészség-kulccsal). Az első változat `health` művelete (Fetch now) megszűnt.
- **App:**
  - More → Data and sync → „Sleep and health (Google Health)”: állapot, utolsó éjszaka, utolsó frissítés,
    hibaszöveg. Ha 6 óránál régebben nem jött sikeres jelzés: figyelmeztetés. Fetch now gomb nincs, mert az
    Orbit Health-nek nincs web appja.
  - Ma képernyő: „Last night” kártya (alvásidő, elalvás → ébredés, fázissáv, pihenő pulzus, HRV). Csak akkor
    látszik, ha van sor az adott napra; koppintásra az Insights nyílik.
  - Az Insights megjegyzései a beállítási útmutatóra mutatnak.
- **GitHub Actions:** a Pages workflow Node 24-es action-verziókra váltott (checkout v5, setup-node v5,
  upload-pages-artifact v5, deploy-pages v5).

### Mérések

- **2026-12-14 (egy scriptes változat):** 34 háttérteszt; helyi próba 30 éjszakával. Élesben az engedélykérés a
  fenti hibával megállt. A háttér addig visszaállt az 5. mérföldkő kódjára (@1), a szinkron közben is működött.
- **2026-12-15 (két scriptes változat):**
  - 45 teszt átment: 29 háttér (köztük 5 új az egészség-fogadásra) és 16 Orbit Health.
  - Élesben az Orbit Health első futása: `403 DISALLOWED_OAUTH_SCOPES` (lásd a második döntést).
  - A külön belépéssel: 53 teszt (29 háttér + 24 Orbit Health). A szimulált Google ellenőrzi a kódcserét,
    a PKCE-t és a redirect URI-t, a szimulált Google Health pedig az Apps Script tokenjét
    `DISALLOWED_OAUTH_SCOPES`-szal utasítja el, mint élesben. Új esetek:
    - elutasított, részleges és túl széles engedély;
    - visszahívás belépés nélkül;
    - tokenfrissítés lejáratkor és futás közben;
    - túl széles frissített token;
    - visszavont belépés;
    - visszavonás kikapcsoláskor;
    - titok nem kerül naplóba vagy a háttérhez.
  - Az Orbit Health tesztjei a valódi háttérkódnak küldenek, ugyanazzal a 302-es átirányítással, mint élesben.
  - Biztonsági tesztek:
    - pontos scope-listák mindkét scriptre;
    - a háttérben nincs `UrlFetchApp`;
    - az Orbit Health-ben két hívási pont van;
    - a háttérnek nem megy token;
    - idegen átirányítást nem követ;
    - a kulcsok nem cserélhetők fel;
    - a tartományon kívüli értékek és mezők elvesznek;
    - nem szivárog üzenet, token vagy kulcs.
  - Helyi háttér + szimulált Orbit Health + app: 30 sor, „On”, „updated just now · checks every 15 minutes”, a
    6 órás figyelmeztetés és a „Last night” kártya rendben, konzolhiba nélkül.
  - Élesben: a háttér @3 verziója fut (`ready:true`), hibás kulcsra mindkét műveletnél `unauthorized`. Az
    „Orbit Health” script létrejött és feltöltve.
  - **Élesben (2026-12-15):** a felhasználó létrehozta az „Orbit Health” OAuth klienst, lefutott az
    `authorizeHealth()` és a `setupHealth()`, hiba nélkül. A háttér `ready:true`. A clasp kijelentkezett
    (a `~/.clasprc.json`-ban nincs token).
  - **Hiba élesben: alvás nem jött át** (pulzus, HRV, lépés igen).
    - Ok: a kód a dátumot a `sleep.interval.civilEndTime`-ból vette. A referencia „output only” mezőként
      említi, de a Google példaválaszaiban nincs benne, csak `endTime` + `endUtcOffset`. Hiányában minden
      éjszaka kimaradt, hibaüzenet nélkül.
    - Javítás: `localDate_()` (Health.js) a `civilEndTime`-ot használja, ha van. Ha nincs, az UTC-időből és
      az eltolásból számol, végső esetben a script időzónájával. A súlynál ugyanígy.
    - A szimulált Google Health ezentúl a példák szerinti alakot adja (civil idők nélkül). A régi kód ezen
      3 tesztben elbukik.
    - Új: `checkHealth()` diagnosztika (adattípusonként darabszám és mezőnevek, érték nélkül), és a
      `setupHealth()` naplója mezőnkénti napszámot ír. 55 teszt (29 + 26).
    - Élő `checkHealth()` (2026-12-15, 7 nap):
      - sleep 6 pont, `interval` csak `startTime/startUtcOffset/endTime/endUtcOffset` (nincs civil idő);
      - minden pontban van `dataSource` (recordingMethod, device, platform);
      - a `metadata`-ban nincs `nap` mező;
      - a napi típusok (pulzus, HRV, SpO2, légzés, bőrhő) 6–7 pontot adnak, a lépés 7-et, a súly 0-t (nincs mérleg);
      - az Orbit mindegyikből olvas: sleepMin 6, restingHr 7, hrv 6, spo2 6, breathRate 6, skinTempDelta 6, steps 7.
- **Még érdemes ellenőrizni:** a Health lap néhány éjszakáját össze kell vetni a Google Health app adataival
  (alvásidő, fázisok, pulzus).

## Távlati terv

A jegyzet-, teendő- és Claude-tervező bővítés ötletei és javasolt mérföldkövei a projekt gyökerében vannak:
[`../ROADMAP.md`](../ROADMAP.md).
