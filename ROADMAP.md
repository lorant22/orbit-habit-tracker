# Orbit – hosszú távú terv: az életem egy helyen

Állapot:
- A 7–9. és a 12–13. (régi számozással 10–11.) a felhasználó jóváhagyott terve (2026-12-15), a használat utáni
  javaslatai alapján (lásd lent: *Jóváhagyott terv*). A 7–9. kész és élesben.
- Ismétlődő teendők és Napló (2026-12-20): a felhasználó jóváhagyta, ezek lettek a 10. és a 11. mérföldkő, így a
  képernyőidő 12., az összefüggés-labor 13. lett, a távlati terv pedig 14–18. **A 10. kész és élesben (2026-12-21).**
- A 14–18. (teendők, jegyzetek, Notion, Claude, napi tervező): ötletek és terv, jóváhagyásra vár (2026-12-10).

A futó munkát a `progress.txt` követi; ez a fájl a nagy irány.

## A cél

Az Orbit legyen az a hely, ahol a napjaimat szervezem:
- szokások, idő, rekordok, célok, ismétlődő teendők, napló, alvás, képernyőidő (1–13. mérföldkő),
- **teendők és projektek** (a Notion feladatlistája helyett vagy mellett),
- **jegyzetek** (napló, projektjegyzetek, ötletek),
- és **Claude** ezekből segít megtervezni a napot és a hetet. Lát hozzá mindent: a teendőket, a naptárat, az energiaszintet és az alvást.

A kulcs: minden adat egy helyen van, és a „mit csináltam” (időkövetés) összeér a „mit akartam csinálni” (teendők) részével.
Így Claude valós adatokból tervez, nem találgat.

## Modulok

### 1. Teendők (Tasks)
- **Mezők:** cím, státusz (inbox / next / scheduled / waiting / done), határidő és ütemezett nap, becsült idő (perc),
  prioritás, energiaigény (low / med / high), terület (az Orbit meglévő területei: Study, Work…), projekt,
  ismétlődés, részfeladatok, jegyzet.
- **Rögzítés:** a meglévő gyorsbeviteli sáv bővül: `todo call landlord tomorrow 15m #work`.
  iPhone-on Parancsok (Shortcuts) recept is jöhet a „gyors ötlet” gombhoz.
- **Nézetek:** Inbox, Today (a szokások mellett a mai teendők), Upcoming (naptárszerű), Projects.
- **Összekötés az időkövetéssel:** a teendőn indított stopper a terület trackerére naplóz.
  Például egy „Szakdolgozat 3. fejezet” teendő ideje a Study időbe számít. Így a statisztika megmutatja,
  mennyi idő ment a tervezett dolgokra.
- **Projektek:** cél, határidő, állapot, a hozzá tartozó teendők és jegyzetek, haladás.

### 2. Jegyzetek (Notes)
- Markdown-szerkesztő, offline is. Típusok: **napi jegyzet** (napló, automatikusan a naphoz és a hangulat/energia
  értékekhez kötve), projektjegyzet, szabad jegyzet.
- Címkék, hivatkozások jegyzetek és teendők között (`[[...]]`), keresés.
- Egy jegyzetből egy mozdulattal teendő lesz (a kijelölt sorból).
- „Privát” jelölés: az ilyen jegyzet soha nem kerül Claude elé (lásd lent).

### 3. Napi tervezés Claude-dal
- **Reggel („Plan my day”)**
  - Claude megkapja a mai teendőket, a naptárat, a szokáscélokat és a tegnap éjszakai alvást/energiát.
  - Ebből idősávos tervet javasol, például „9:00–10:30 mélymunka: X, 11:00 edzés…”.
  - Elfogadás után a terv megjelenik a Today képernyőn idővonalként.
  - Kérésre a Google Naptárba is bekerülhet, minden alkalommal külön jóváhagyással.
- **Este („Review”):** mi készült el, mi csúszik; a csúszó teendők átkerülnek; rövid napló.
- **Hetente:** projektek áttekintése, a jövő hét súlypontjai.
- **Az összefüggés-labor (M13) itt kap értelmet:** például „a késő esti mélymunka rontja az alvásodat”.
  Claude ezt beépíti a javaslataiba.

## Adattárolás

- Ugyanaz a modell, mint most: helyi első (IndexedDB), szinkron a Drive-ra (M5 motorja, új táblákkal).
- **Teendők** és **projektek** az „Orbit DB” Sheet új lapjain (olvasható oszlopokkal, mint az Entries).
- **Jegyzetek:** a Sheet cellái 50 000 karakternél vágnak, ezért a jegyzet szövege **`.md` fájlként** kerül a
  Drive `Orbit/Notes` mappájába. A Sheetben csak a jegyzet adatai vannak (cím, címkék, dátum, fájl-hivatkozás).
  Előny: a jegyzetek bármilyen eszközzel olvashatók, és Claude is könnyen eléri őket.

## Notion-kapcsolat

Most a Notionban vannak a feladatok és a projektek (Task Database, Project Hub), és több Claude-munkafolyamat épül rájuk
(brain-dump, feladat-kontextus). Ezért fokozatos átállást javaslok:

1. **Import:** egyszeri áthozatal a Notionból (feladatok, projektek, kapcsolatok).
2. **Kétirányú szinkron az átállás alatt:**
   - Az Apps Script 5–15 percenként egyezteti a Notion API-val (saját Notion-integráció, a kulcs a Script Propertiesben).
   - Ütközésnél a későbbi szerkesztés nyer.
   - Így a meglévő Notion-alapú Claude-folyamatok változatlanul működnek, és az Orbitban is minden ott van.
3. **Később döntés:** marad-e a Notion tükörnek, vagy az Orbit lesz az egyetlen hely. Ha az utóbbi, a Claude-folyamatok
   átállnak az Orbit-kapcsolatra (lásd lent).

Jegyzetek: első körben csak Notion → Orbit irányú import javasolt. A Notion-oldalak és a Markdown közötti
oda-vissza alakítás veszteséges.

## Claude hozzáférése

Fokozatosan, a legegyszerűbbtől:

1. **Drive-on keresztül (szinte azonnal, M5 után):** Claude a Google Drive-kapcsolaton át olvassa az „Orbit DB” Sheetet
   és a `Notes` mappát. Kódot nem igényel, de csak olvasás, és lassabb.
2. **Orbit MCP-szerver** (Claude saját eszközei az Orbithoz). Az Apps Script háttér már API, erre épül egy vékony réteg:
   - eszközök: `list_tasks`, `add_task`, `update_task`, `search_notes`, `get_note`, `get_day_context`
     (teendők + szokások + alvás + naptár egyben), `save_day_plan`;
   - asztalon (Claude Code / Claude asztali app) helyi szerverként indul a laptopon;
   - telefonon egy távoli kapcsolódó (custom connector) kellene hozzá, ez külön hosztolást és hitelesítést igényel,
     ezért későbbi lépés.
3. **„Plan my day” skill:** egy Claude-skill, ami az Orbit-kapcsolattal és a Google Naptárral reggel lefuttatja a tervezést,
   és csak a jóváhagyott tervet írja vissza.

**Adatvédelem:** a privát jegyzetek nem kerülnek Claude elé. Claude írni csak teendőt és tervet tud, törölni nem.
Naptárba csak jóváhagyással ír.

## Jóváhagyott terv: 7–9., 12–13. mérföldkő (2026-12-15; a 12–13. régen 10–11. volt)

A felhasználó javaslatai néhány nap használat után. A megjegyzések a **compact** módra vonatkoznak, telefonon és
asztalon is.

### 7. Finomhangolás – ✅ kész (2026-12-15), részletek: v1/README.md „Finomhangolás”
- **Today:** felülről lekerül a „X tracked” sor és a területenkénti sáv. Marad egy keskeny sor a mai szokásokkal
  (gyűrű, pl. 5/8), a futó stopperek és a Last night kártya.
- **Stats teteje** (a 7D/30D/90D/1Y választót követi, alapból 30 nap):
  - napi átlagos rögzített idő az előző időszakhoz képest;
  - eloszlás területenként (óra és %);
  - **szokások átlaga:** a Today gyűrűjének napi értékeiből (kész/összes) vett átlag, pl. *6,5/15*, gyűrűként;
  - legfelül vonalgrafikon: a szokások napi teljesítése %-ban, 7 napos mozgóátlaggal, összesen és területenként.
- **Minden grafikon:** a jelmagyarázat elemeire kattintva az adatsorok ki- és bekapcsolhatók, a y tengely igazodik.
  Oszlopoknál a 0 alap marad (különben félrevezető), a felső határ igazodik; vonalaknál mindkét vég igazodik.
- **Szokás-beállítások:**
  - alapérték (számláló, időtartam): egy koppintás ezt rögzíti, hosszú nyomás nyitja a részletes lapot;
  - „alapból kész” (pipás szokás): a nap teljesítettnek számít, hacsak nem jelölöd „kihagytam”-ra; a beállítás
    napjától érvényes, visszamenőleg nem írja át a régi napokat;
  - időtartam-cél percben is;
  - napi célnál nincs „days” mező (pipás szokásnál a napi cél „minden nap”, a többinél csak a mennyiség).
- **Asztali nézet (compact):** nagyobb mood/energy/… választó felül, nagyobb szokásgombok a Today oldalon.
- **Grafikon a puszta számok helyett:**
  - gyűrű ott, ahol van természetes cél: szokások (átlag/összes); rögzített idő (a napi időcélok összegéhez);
    alvás az Insights tetején (alváscél, alapból 8 óra, beállítható); lépés (lépéscél, alapból 10 000);
  - a többi számhoz kis trendvonal;
  - a Design Labban kapcsoló: „Kiemelések: gyűrű / szám”.
- **Design Lab:** a mentett variáns szerkeszthető („Mentés ide” / „Mentés újként”). Eddig azért nem lehetett,
  mert az app nem jegyezte meg, melyik variánson dolgozol.

### 8. Fókusz-stopper – ✅ kész (2026-12-15), részletek: v1/README.md „Fókusz-stopper”
- Indításkor teljes képernyő: nagy óra, haladási gyűrű a munkamenet céljáig (25/50/90 perc vagy a napi cél
  maradéka), Szünet/Folytatás, Leállítás, Elvetés.
- A szüneteket az app tárolja; a rögzített idő a szünetek nélküli idő.
- Motiváció: a napi és heti cél élő állása, összegző kártya a végén (pl. „+50 perc Study, heti cél 62% → 75%”),
  sorozat.
- Figyelemelterelés ellen:
  - a képernyő ébren marad (Wake Lock);
  - az app elhagyása megszakításnak számít, a végén látszik a száma; szigorú módban a stopper ilyenkor szünetel;
  - más appokat a webapp nem tud letiltani. A tanulós stopper indíthat egy felhasználó által beállított
    „Orbit Focus” parancsot, amely iOS Fókusz módot kapcsol (előbb ki kell próbálni, visszahoz-e az iOS az Orbitba).

### 9. Célok a Records fülön (Goals + Records) – ✅ kész (2026-12-20), részletek: v1/README.md „Célok”
- **Céltípusok:**
  - **érték-cél** egy rekordon (pl. 10 mp front lever → a front lever rekord);
  - **mennyiség-cél** egy szokás összegére (pl. 100 óra olasz);
  - **mérföldkő-cél** pipálható lépésekkel (pl. olasz C1 nyelvvizsga; egy nagyobb projekt vagy munka határidőre).
- **Kapcsolt szokások:** pl. C1 → olasztanulás; front lever → calisthenics edzés.
- **Határidő nem kötelező** (nyitott cél is lehet). Ha van: tervezett ütem, előrébb/lemaradva jelzés, a legutóbbi
  4 hét tempójából becsült befejezés.
- **Részletes oldal:** felül a haladás a tervezett ütemmel; alatta külön grafikonon a kapcsolt szokások heti
  teljesítése (két skála nem kerül egy grafikonra).
- **Archívum:** a teljesült cél automatikusan archiválódik, a lista alján lenyíló **Past goals** rész.
  **Lejárt határidőnél** az app felajánlja: archiválás, határidő áthelyezése vagy teljesítettnek jelölés.
- Csak a nagy célok kerülnek ide; a kisebbek a teendőkhöz (14.).
- Szinkron: új *Goals* lap az Orbit DB-ben (a háttér egyszeri frissítése).
- „Később finomítunk rajta” – a felhasználó szerint a 3 típus jó kiindulás.

### 12. iPhone képernyőidő (régen 10.) – ✅ kész és élesben (2026-12-23), a telefonos parancs is
Terv jóváhagyva 2026-12-22. Megvalósítás: v1/README.md „iPhone képernyőidő”, telefon: v1/docs/screen-setup.md. Eltérések az
alábbi eredeti tervtől: 0:30-kor fut és az utolsó 3 napot küldi (így pótol), naponta egy sor (nem apponként), a weboldalak neve
nem tárolódik. Kimaradt, később jöhet: napi limit, a laptop képernyőideje. Az alvásra gyakorolt hatás a 13. mérföldkőé.
- **Próba sikerült (2026-12-15):** az iOS 26 Shortcuts **„Get app and website activity”** művelete (Apple
  listájában „Get App & Website Data”) appokra és weboldalakra bontva adja a perceket. Paraméterek: időszak
  (pl. *Today*), *Device* (pl. „iPhone (2)”), *Type* (*Apps & Websites*). Példa kimenet: „lorant22.github.io 26m”,
  „Web 21m”, „Notes 14m”. A home screenre tett Orbit webapp a saját címén szerepel.
- **Terv:**
  - esti automatizmus (pl. 23:55) elküldi a napi app-perceket az Orbit háttérnek, külön képernyőidő-kulccsal
    (csak erre jó, mint az egészség-kulcs);
  - új *ScreenTime* lap (dátum, app, perc);
  - az appban napi összeg, top appok, trend; később hatás az alvásra.
- **iOS 27.0.1-en megnézve (2026-12-23):** van *Yesterday* és *Specified day* (tetszőleges nap); egy elem adatai: *App*, *Website*,
  *Duration*, *Description*. Szövegként soronként egy app: „Messenger (51m)”, „Camera (50s)”.

### 13. Összefüggés-labor és gyorsrögzítés (régen 11., még korábban 7.) – 13/A ✅ kész (2026-12-23), 13/B elhalasztva
A labor megvalósítása: v1/README.md „Összefüggés-labor”. A terv két része:
  - **13/A Labor** – ✅ jóváhagyva és kész 2026-12-23 (csak app; backend, engedély, telefonos beállítás nem kell): Stats → Health „What affects your sleep”, tényezőnként
    saját oldal. Tényezők: szokások, 21:00 utáni munka/tanulás (stopperek), képernyőidő, lépések. Kimenet: alvás, mélyalvás, REM,
    HRV, nyugalmi pulzus, lefekvés ideje; visszafelé: alvás → másnapi hangulat, energia, fókusz. Ítélet: Clear / Maybe /
    No clear difference / túl kevés éjszaka (legalább 8–8). Hétköznap és hétvége külön összevetve, szigorúbb küszöb a sok
    összehasonlítás miatt. Próba: a demó beépített hatásait megtalálja-e, összekevert adatban csendben marad-e.
  - **13/B Gyorsrögzítés** (backend 5, új, csak írni tudó kulcs): NFC-matrica, Siri, Action button vagy ikon → kész, +1, stopper
    indítás/leállítás. **A felhasználó döntése (2026-12-24): most nincs rá szükség.**

## Ismétlődő teendők (10.) és Napló (11.) – jóváhagyva 2026-12-20; mindkettő kész (2026-12-21), részletek: v1/README.md „Tasks”, „Napló”

A felhasználó kérése (2026-12-20): napló oldal a gondolatokhoz, érzésekhez, tervekhez, és ritkán ismétlődő
teendők (hajvágás, növényöntözés…) külön oldalon, nem a Today-en.

### Ismétlődő teendők („Upkeep”) – ✅ 10. mérföldkő
A megvalósítás eltérései a javaslattól: a részleteknél naptár helyett lista (dátum, hány nappal az előző után),
mert a ritka teendőknél ez olvashatóbb. A Today-sor alapból be van kapcsolva (a Tasks fül alján kikapcsolható).
A Sheet „Trackers” lapján a gyakoriság az „Every” oszlopban látszik (a 11. mérföldkő backend 3-mal jött).
- **Példák:** növényöntözés 3 naponta, ágyneműcsere 2 hetente, hajvágás 4 hetente, fogorvos fél évente.
- **Tételenként:** név, ikon, terület, gyakoriság (N naponta / hetente / havonta), opcionális jegyzet.
- **A lista esedékesség szerint rendez:**
  - Lejárt (piros): „3 napja esedékes”.
  - Ma vagy hamarosan (sárga).
  - Rendben (halvány): „12 nap múlva”.
  - Minden sorban ott van, mikor csináltad utoljára („18 napja”).
- **Rögzítés:** egy koppintás a „Kész” gombra (ma), a részleteknél másik nap is választható. Visszavonható.
- **Esedékesség:** az utolsó elvégzéstől számít. Ha a hajvágás egy hetet csúszik, a következő is.
- **Részletek:** eddigi alkalmak, a tényleges átlagos gyakoriság (pl. „átlag 5 hetente”), naptár.
- **Adat:** a meglévő trackerek és bejegyzések, egy új `every` mezővel. Új Sheet-lap és backend-változás nem kell.
  A Today-en nem jelennek meg.
- **Today-sor:** egy apró sor, csak ha valami ma esedékes vagy lejárt (pl. „2 tasks due (1 late)”); kikapcsolható.

### Napló (Journal) – ✅ 11. mérföldkő (élesben 2026-12-22, a backend 3-mal együtt)
A megvalósítás eltérései: saját fül helyett Today-sor + More → Journal (a Today-sor kikapcsolható); a kontextus a
check-in értékeken és az alváson túl a szokásokat és a rögzített időt is mutatja.
- **Napi bejegyzés:** szabad szöveg, opcionális rovatokkal (Gondolatok / Érzések / Tervek; ki-be kapcsolhatók).
- **Kontextus:** a bejegyzés mellett az aznapi hangulat, energia és alvás a meglévő adatokból. Visszaolvasva látszik,
  milyen napod volt.
- **Lista és naptár** a megírt napokról, keresés, írási széria.
- Offline is lehet írni; gépelés közben automatikusan ment.
- **Szinkron:** új „Journal” lap az Orbit DB-ben. Egy bejegyzés legfeljebb kb. 30 000 karakter.
  Backend-változás kell, ezért újra kell telepítened a backendet.
- **Privát alapból:** a 17. mérföldkőben Claude csak külön engedéllyel látja.
- Ez a 15. „Jegyzetek” mérföldkő első darabja. A projektjegyzetek, a Markdown és a `.md` fájlok később jönnek.

### Hova kerüljenek? (navigáció)
Most 5 fül van (Today, Records, Stats, Insights, More). Az iPhone alsó sávjába 5 fér kényelmesen.
- **A) Javasolt:**
  - A Stats és az Insights egy „Stats” fülbe olvad, felül választóval: Habits | Sleep & health.
  - A felszabaduló helyre új **„Plan”** fül jön. Most az ismétlődő teendők kerülnek ide, később a teendők és
    projektek (14.) és a napi terv (18.).
  - A napló: egy sor a Today alján („Write about today”, vagy a mai bejegyzés eleje), plus saját oldal.
    Később a Jegyzetek része lesz.
- **B) Fülek változatlanok:** mindkettő a More alá kerül, a napló sora a Today-en is megjelenik. Egyszerűbb, de eldugottabb.
- **C) 6. fül:** iPhone-on túl zsúfolt, nem javaslom.

**Döntés (2026-12-20, a felhasználó jóváhagyta):** az A) változat, két módosítással.
- A Stats és az Insights egy „Stats” fülbe olvad, felül választóval: **Habits | Health**. (Az Insights nem csak
  alvás: lépés, nyugalmi pulzus, HRV és a „Habits and your sleep” összevetés is benne van, ezért „Health”.)
- Az új fül neve **„Tasks”** (nem „Plan”): most az ismétlődő teendők, később az egyszeri teendők és projektek
  (14.), a napi terv (18.) egy rovat lehet benne.
- Az összevonás az új füllel együtt történik (az ismétlődő teendők mérföldkövében), hogy ne maradjon üres hely.
  A Today alváskártyája ekkor is az egy éjszakás nézetet nyitja.

**Sorrend (jóváhagyva 2026-12-20/21):** 9. Célok → 10. ismétlődő teendők → 11. napló → 12. képernyőidő →
13. összefüggés-labor.

## Javaslat (2026-12-24): „minden hasznos appot kiváltani” – az A) kész, a B–F jóváhagyásra vár

A felhasználó kérése: nézzük meg, mit tudnak a népszerű habit/lifestyle appok, és mi hiányzik az Orbitból; plusz egy napszámláló
(„valami óta / valamiig”). Forrás: App Store-leírások és összehasonlító cikkek, vagyis nem független mérés.

### Napszámláló („Days”) – ✅ 13/C mérföldkő, kész (2026-12-24), részletek: v1/README.md „Napszámláló”
- **Típusok:** *Since* (valami óta, „Reset” gombbal és a régi körök előzményével), *Until* (visszaszámlálás, évente/havonta ismételhető),
  *Between* (kezdet–vég, sávval: „108 / 144 nap”).
- **Ami már megvan, azt nem kell kétszer felvenni:** a rossz szokások „clean” napjai és a célok határideje magától megjelenik a listában.
- **Rossz szokásoknál pótolandó:** „clean since” dátum (ma a számlálás legkorábban a szokás felvételének napjától indul), legjobb sorozat
  (ma „—”), megcsúszások előzménye, opcionálisan megspórolt pénz/idő.
- **Helye:** Records fül, új „Days” rész; legfeljebb 3 kitűzött számláló egy vékony sorban a Today-en. Mérföldkőnél (100 nap, 1 év) jelzés.
- **Nem ide való:** ami rendszeresen visszatér és teendő (fodrász): az marad a Tasks fülön.
- **Megvalósítás:** tracker új `counter` mezővel (ahogy az `every`), a reset egy bejegyzés. Csak app, backend nem változik.

### Szabadnap és összefoglalók („Day off”, „Review”) – ✅ 13/D mérföldkő, kész (2026-12-24), részletek: v1/README.md „Szabadnap és Review”
- **Day off (egész nap vagy több nap):** a Today-en, ok: Sick / Travel / Rest, dátumtól–dátumig, előre és utólag is. **Egy szokásra:** hosszú
  nyomás a csempén → „Excuse today”. (A „skipped” szó foglalt: a „done by default” szokásnál azt jelenti, hogy nem csináltad meg.)
- **Szabályok:** a szabadnap nem növeli és nem töri meg a szériát, és kimarad a nevezőből (consistency, gyűrűk). Ha aznap mégis megcsinálod,
  beleszámít. Heti/havi cél arányosan csökken (3 nap/hét, 2 szabadnap → 3 × 5/7, felfelé kerekítve 3); teljes szabad hét kimarad. „Done by
  default” ilyenkor nem kész, hanem szabad. Rossz szokásra nem hat: a megcsúszás megcsúszás.
- **Labor:** a Sick napok utáni éjszakák kimaradnak az összehasonlításból (a betegség önmagában rontja az alvást).
- **Review:** harmadik nézet a Stats-on (Habits | Health | Review): Week / Month / Year, lapozható. Szokások %, idő területenként, alvás,
  check-in, mind az előző időszakhoz mérve; rekordok, elért célok, napszámláló-mérföldkövek, szabadnapok száma. Legfeljebb 3 szabályból
  képzett mondat („Worth noticing”). Today-sor az új hét/hónap/év első napján (kikapcsolható).
- **Year in pixels:** a Year nézetben, 12 × 31 rács; választható: Mood, Energy, Stress, Focus, Sleep, Habits. Egy nap koppintásra a napló oldala.
- **Tárolás:** rejtett tracker `dayOff` mezővel, naponta egy bejegyzés; egy szokás felmentése: a szokás 0 értékű bejegyzése `excused` jelzéssel.
  A Review semmit nem tárol. Csak app, a backend nem változik.
- **Nincs benne:** címkék („mi volt ma”): az F ponttal (tünetek) együtt érdemes, mert ugyanaz a felület.

### További javaslatok, sorrendben
| Jel | Mi | Mit vált ki | Méret |
|-----|----|-------------|-------|
| A ✅ | Days + rossz szokások bővítése (kész 2026-12-24) | day counter, quit-appok | kicsi, csak app |
| B ✅ | Szabadnap és heti/havi/éves összefoglaló, „Year in pixels” (kész 2026-12-24); a „mi volt ma” címkék az F-hez kerültek | Streaks, Daylio | közepes |
| C ⏸ | (Elhalasztva 2026-12-24: most nincs rá szükség, túl nagy munka.) Edzésnapló: gyakorlat, sorozat, ismétlés, súly, pihenő-stopper; a rekordok maguktól frissülnek | Strong, Hevy | nagy |
| D | Rutinok: reggeli/esti lépéssor stopperrel | Routinery | közepes |
| E | Emlékeztetők: előbb műszaki próba (web push az Apps Scriptből nem magától értetődő) | a legtöbb habit app | próba, utána közepes/nagy |
| F | Tünetek és gyógyszer/vitamin a laborban, „mi volt ma” címkék | Bearable, Daylio | kicsi |
| – | Teendők, jegyzetek, napi idővonal | Todoist-félék, Structured | már a 14–18. terve |

- **Nem javasolt:** pontok/virtuális állat, közösség, kalória-adatbázis, teljes pénzügy.
- **Korlát:** webappnak nincs kezdőképernyő-widgetje az iPhone-on. Lehetséges kerülőút: Scriptable-widget saját, csak olvasó kulccsal
  (nincs kipróbálva; biztonsági átgondolás kell).

## Teendők (14.) – 14/A KÉSZ, élesítésre vár (2026-12-24)

Eltérés a fenti eredeti tervtől: a Notion-szinkron (régen 16.) az első részben készült el, mert a Notion feladatlistájára működő
Claude-folyamatok épülnek, és egy külön orbitos lista kettészedné a teendőket.

- **Elv:** egy lista, két felület. A Notion feladatlista marad, ahol van; az Orbit gyors felület hozzá, offline is.
- **14/A:** Tasks fül „To do | Upkeep”, egysoros beírás, Today-kártya, kétirányú Notion-szinkron külön scripttel. Leírás: `v1/README.md`
  „Teendők”, beállítás: `v1/docs/notion-setup.md`.
- **14/B (később, külön jóváhagyással):** stopper egy teendőről (a megfelelő szokás idejébe számít), projektek nézete haladással, a kész
  teendők a Review-ban.

## Javasolt sorrend (mérföldkövek)

| # | Mérföldkő | Mit ad |
|---|-----------|--------|
| 6 | Google Health (Fitbit Air) | valódi alvás- és egészségadat – **kész (2026-12-15)** |
| 7 | Finomhangolás | áttekinthetőbb Today és Stats, kapcsolható grafikonok, alapérték, „alapból kész”, szerkeszthető variánsok |
| 8 | Fókusz-stopper | teljes képernyős stopper szünettel, motiváció, kevesebb elterelés |
| 9 | Célok | nagy célok kapcsolt szokásokkal és rekordokkal, archívum – **kész** |
| 10 | Ismétlődő teendők (Tasks fül) + Stats/Health összevonás | hajvágás, növényöntözés: mikor esedékes – **kész (2026-12-21)** |
| 11 | Napló | napi bejegyzés hangulattal, energiával, alvással; új „Journal” lap (backend-frissítés) – **kész (2026-12-21)** |
| 12 | iPhone képernyőidő | appokra bontott napi képernyőidő a Shortcuts-on át – **kész (2026-12-23)** |
| 13 | Összefüggés-labor (13/A), napszámláló (13/C), szabadnap és összefoglalók (13/D) | mi hat az alvásra; napok valami óta / valamiig; heti, havi, éves visszatekintés – **kész**; a gyorsrögzítés (13/B) elhalasztva |
| 14 | **Teendők** (14/A), projektek és stopper (14/B) | gyors beírás, Today-kártya, kétirányú Notion-szinkron – **14/A kész, élesítésre vár (2026-12-24)**; a 14/B külön jóváhagyással |
| 15 | **Jegyzetek** | Markdown, napi jegyzet, keresés, `.md` fájlok a Drive-on |
| 16 | **Notion-szinkron** | a feladatoké elkészült a 14/A-ban; a jegyzeteké a 15. után dől el |
| 17 | **Claude-kapcsolat** | Drive-olvasás → Orbit MCP-szerver → „Plan my day” skill |
| 18 | **Napi tervező** | idővonal a Today-en, reggeli terv, esti visszatekintés, naptárintegráció |

A 14–18. bővítés akkora, hogy indokolhat egy **v2** mappát; erről az elején döntünk.

## Nyitott kérdések (a 15. mérföldkő előtt)

1. A feladatokon és projekteken kívül átjön-e más a Notionből? Hosszú távon megmarad a Notion?
2. Melyik Claude-felületről tervezel: a telefonos Claude appból, az asztali appból vagy a Claude Code-ból?
   Ettől függ, kell-e távoli MCP.
3. Írhat-e Claude közvetlenül a Google Naptáradba (mindig jóváhagyással), vagy csak javasol?
4. Mi legyen privát alapból (például a napló)?
5. (Eldőlt 2026-12-15: előbb a 7–11., mai számozással 7–13., utána a teendők és jegyzetek.)
