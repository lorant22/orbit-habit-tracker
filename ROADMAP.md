# Orbit – hosszú távú terv: az életem egy helyen

Állapot:
- A 7–11. mérföldkő a felhasználó jóváhagyott terve (2026-12-15), a használat utáni javaslatai alapján
  (lásd lent: *Jóváhagyott terv: 7–11. mérföldkő*).
- A 12–16. (teendők, jegyzetek, Notion, Claude, napi tervező): ötletek és terv, jóváhagyásra vár (2026-12-10).
- Ismétlődő teendők és Napló: javaslat (2026-12-20), lásd lent. Eldöntve: a Stats és az Insights egy fülbe olvad.
  Nyitott: az új fül neve, a választó felirata, a sorrend.

A futó munkát a `progress.txt` követi; ez a fájl a nagy irány.

## A cél

Az Orbit legyen az a hely, ahol a napjaimat szervezem:
- szokások, idő, rekordok, célok, alvás, képernyőidő (1–11. mérföldkő),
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
- **Az összefüggés-labor (M11) itt kap értelmet:** például „a késő esti mélymunka rontja az alvásodat”.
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

## Jóváhagyott terv: 7–11. mérföldkő (2026-12-15)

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

### 9. Célok a Records fülön (Goals + Records)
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
- Csak a nagy célok kerülnek ide; a kisebbek a teendőkhöz (12.).
- Szinkron: új *Goals* lap az Orbit DB-ben (a háttér egyszeri frissítése).
- „Később finomítunk rajta” – a felhasználó szerint a 3 típus jó kiindulás.

### 10. iPhone képernyőidő
- **Próba sikerült (2026-12-15):** az iOS 26 Shortcuts **„Get app and website activity”** művelete (Apple
  listájában „Get App & Website Data”) appokra és weboldalakra bontva adja a perceket. Paraméterek: időszak
  (pl. *Today*), *Device* (pl. „iPhone (2)”), *Type* (*Apps & Websites*). Példa kimenet: „lorant22.github.io 26m”,
  „Web 21m”, „Notes 14m”. A home screenre tett Orbit webapp a saját címén szerepel.
- **Terv:**
  - esti automatizmus (pl. 23:55) elküldi a napi app-perceket az Orbit háttérnek, külön képernyőidő-kulccsal
    (csak erre jó, mint az egészség-kulcs);
  - új *ScreenTime* lap (dátum, app, perc);
  - az appban napi összeg, top appok, trend; később hatás az alvásra.
- Nyitott: milyen formában adja a művelet az elemeket a parancsnak (név + időtartam szétszedhető-e), és
  megy-e a tegnapi nap (ha az automatizmus éjfél után fut).

### 11. Összefüggés-labor és gyorsrögzítés (a korábbi 7.)
- Az Insights „Habits and your sleep” része az alap; ide jön a képernyőidő és a késő esti stopperek hatása az
  alvásra, valamint a Shortcuts/NFC gyorsrögzítés.

## Javaslat: Ismétlődő teendők és Napló (2026-12-20, jóváhagyásra vár)

A felhasználó kérése (2026-12-20): napló oldal a gondolatokhoz, érzésekhez, tervekhez, és ritkán ismétlődő
teendők (hajvágás, növényöntözés…) külön oldalon, nem a Today-en.

### Ismétlődő teendők („Upkeep”)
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
- **Kérdés:** legyen-e a Today tetején egy apró, kikapcsolható sor, ami csak akkor látszik, ha valami lejárt
  (pl. „2 teendő esedékes”)?

### Napló (Journal)
- **Napi bejegyzés:** szabad szöveg, opcionális rovatokkal (Gondolatok / Érzések / Tervek; ki-be kapcsolhatók).
- **Kontextus:** a bejegyzés mellett az aznapi hangulat, energia és alvás a meglévő adatokból. Visszaolvasva látszik,
  milyen napod volt.
- **Lista és naptár** a megírt napokról, keresés, írási széria.
- Offline is lehet írni; gépelés közben automatikusan ment.
- **Szinkron:** új „Journal” lap az Orbit DB-ben. Egy bejegyzés legfeljebb kb. 30 000 karakter.
  Backend-változás kell, ezért újra kell telepítened a backendet.
- **Privát alapból:** a 15. mérföldkőben Claude csak külön engedéllyel látja.
- Ez a 13. „Jegyzetek” mérföldkő első darabja. A projektjegyzetek, a Markdown és a `.md` fájlok később jönnek.

### Hova kerüljenek? (navigáció)
Most 5 fül van (Today, Records, Stats, Insights, More). Az iPhone alsó sávjába 5 fér kényelmesen.
- **A) Javasolt:**
  - A Stats és az Insights egy „Stats” fülbe olvad, felül választóval: Habits | Sleep & health.
  - A felszabaduló helyre új **„Plan”** fül jön. Most az ismétlődő teendők kerülnek ide, később a teendők és
    projektek (12.) és a napi terv (16.).
  - A napló: egy sor a Today alján („Write about today”, vagy a mai bejegyzés eleje), plus saját oldal.
    Később a Jegyzetek része lesz.
- **B) Fülek változatlanok:** mindkettő a More alá kerül, a napló sora a Today-en is megjelenik. Egyszerűbb, de eldugottabb.
- **C) 6. fül:** iPhone-on túl zsúfolt, nem javaslom.

**Döntés (2026-12-20):** a Stats és az Insights egy „Stats” fülbe olvad. A felhasználó szerint az Insights
lehetne „Sleep”.
- Tény: az Insights nem csak alvás. Van benne alvás (célgyűrű, szakaszok, alvásablak), lépés, nyugalmi pulzus,
  HRV és a „Habits and your sleep” összevetés. Ezért a választó javasolt felirata Habits | Health. A „Sleep” is
  jó, ha nem zavar, hogy a lépés és a pulzus is ott van. Nyitott.
- Az összevonás az új füllel együtt történik (az ismétlődő teendők mérföldkövében), hogy ne maradjon üres hely.
  A Today alváskártyája ekkor is az egy éjszakás nézetet nyitja.
- **Az új fül neve nyitott.** A „Plan” a későbbi tartalomra utalt: teendők és projektek (12.), napi terv (16.).
  Az ismétlődő teendőkkel önmagukban nem terv, ezért javasolt név: **„Tasks”**. Ez most is igaz (visszatérő
  feladatok), és később is (egyszeri teendők, projektek; a napi terv egy rovat lehet benne).
  Más lehetőség: „Upkeep” (csak az ismétlődőkhöz illik), „To-do”.

**Sorrend javaslat:** a 9. Célok után következzenek az ismétlődő teendők (kicsi), majd a napló, és csak utána a
10–11. Az ismétlődő teendők lennének az új 10., a napló a 11.; a képernyőidő és az összefüggés-labor egyet csúszik.

## Javasolt sorrend (mérföldkövek)

| # | Mérföldkő | Mit ad |
|---|-----------|--------|
| 6 | Google Health (Fitbit Air) | valódi alvás- és egészségadat – **kész (2026-12-15)** |
| 7 | Finomhangolás | áttekinthetőbb Today és Stats, kapcsolható grafikonok, alapérték, „alapból kész”, szerkeszthető variánsok |
| 8 | Fókusz-stopper | teljes képernyős stopper szünettel, motiváció, kevesebb elterelés |
| 9 | Célok | nagy célok kapcsolt szokásokkal és rekordokkal, archívum |
| 10 | iPhone képernyőidő | appokra bontott napi képernyőidő a Shortcuts-on át |
| 11 | Összefüggés-labor, Shortcuts/NFC | mi hat az alvásra; gyorsabb rögzítés |
| 12 | **Teendők és projektek** | Inbox/Today/Projects, gyorsbevitel, stopper → időkövetés, Drive-szinkron |
| 13 | **Jegyzetek** | Markdown, napi jegyzet, keresés, `.md` fájlok a Drive-on |
| 14 | **Notion-szinkron** | import + kétirányú feladatszinkron az átállás idejére |
| 15 | **Claude-kapcsolat** | Drive-olvasás → Orbit MCP-szerver → „Plan my day” skill |
| 16 | **Napi tervező** | idővonal a Today-en, reggeli terv, esti visszatekintés, naptárintegráció |

A 12–16. bővítés akkora, hogy indokolhat egy **v2** mappát; erről az elején döntünk.

## Nyitott kérdések (a 12. mérföldkő előtt)

1. Melyik Notion-adatbázisok jönnek át (Task Database, Project Hub, mások)? Hosszú távon megmarad a Notion?
2. Melyik Claude-felületről tervezel: a telefonos Claude appból, az asztali appból vagy a Claude Code-ból?
   Ettől függ, kell-e távoli MCP.
3. Írhat-e Claude közvetlenül a Google Naptáradba (mindig jóváhagyással), vagy csak javasol?
4. Mi legyen privát alapból (például a napló)?
5. (Eldőlt 2026-12-15: előbb a 7–11., utána a teendők és jegyzetek.)
