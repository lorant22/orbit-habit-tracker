# Orbit – hosszú távú terv: az életem egy helyen

Állapot: **ötletek és terv, jóváhagyásra vár** (2026-12-10). Nincs még belőle kód.
A futó munkát a `progress.txt` követi; ez a fájl a nagy irány.

## A cél

Az Orbit legyen az a hely, ahol a napjaimat szervezem:
- szokások, idő, rekordok, alvás (1–7. mérföldkő),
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
- **Az összefüggés-labor (M7) itt kap értelmet:** például „a késő esti mélymunka rontja az alvásodat”.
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

## Javasolt sorrend (mérföldkövek)

| # | Mérföldkő | Mit ad |
|---|-----------|--------|
| 6 | Google Health (Fitbit Air) | valódi alvás- és egészségadat (eredeti terv) |
| 7 | Összefüggés-labor, Shortcuts/NFC | mi hat az alvásra; gyorsabb rögzítés |
| 8 | **Teendők és projektek** | Inbox/Today/Projects, gyorsbevitel, stopper → időkövetés, Drive-szinkron |
| 9 | **Jegyzetek** | Markdown, napi jegyzet, keresés, `.md` fájlok a Drive-on |
| 10 | **Notion-szinkron** | import + kétirányú feladatszinkron az átállás idejére |
| 11 | **Claude-kapcsolat** | Drive-olvasás → Orbit MCP-szerver → „Plan my day” skill |
| 12 | **Napi tervező** | idővonal a Today-en, reggeli terv, esti visszatekintés, naptárintegráció |

A 8–9. akár a 6–7. elé is kerülhet, ha a teendők sürgetőbbek, mint az egészségadat.
Ez a bővítés akkora, hogy indokolhat egy **v2** mappát; erről az elején döntünk.

## Nyitott kérdések (a 8. mérföldkő előtt)

1. Melyik Notion-adatbázisok jönnek át (Task Database, Project Hub, mások)? Hosszú távon megmarad a Notion?
2. Melyik Claude-felületről tervezel: a telefonos Claude appból, az asztali appból vagy a Claude Code-ból?
   Ettől függ, kell-e távoli MCP.
3. Írhat-e Claude közvetlenül a Google Naptáradba (mindig jóváhagyással), vagy csak javasol?
4. Mi legyen privát alapból (például a napló)?
5. Sorrend: előbb egészség és összefüggések (6–7), vagy előbb teendők és jegyzetek (8–9)?
