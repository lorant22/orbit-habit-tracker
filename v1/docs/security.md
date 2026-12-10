# Orbit – biztonság

Ez a leírás azt rögzíti, mitől véd az Orbit, hogyan, és mi marad a te feladatod. Az 5. mérföldkő előtt
(2026-12-10) egy biztonsági átnézés után készült. **Fontos dokumentum, ne töröld.**

## Röviden

- **Az Orbit nem kér hozzáférést a Google-fiókod többi részéhez.** A háttér-script csak a saját maga által
  létrehozott fájlokat látja: az `Orbit` mappát, az „Orbit DB” táblázatot és a mentéseket. Gmailt, Naptárt,
  Fotókat és a Drive többi fájlját nem éri el. Jelszót vagy Google-tokent sem az app, sem a háttér nem lát.
- **Az Orbit-adatokhoz a titkos kulcs kell.** Kulcs nélkül a háttér semmit nem ad ki és semmit nem fogad el.
- **A legrosszabb eset**, ha valaki megszerzi a kulcsot: olvashatja és módosíthatja az Orbit-adataidat
  (szokások, idők, alvás). A Google-fiókodhoz ekkor sem fér hozzá. Ellenszer: `rotateKey()`.

## Mit lát a script a Google-fiókodból

Az `appsscript.json` két engedélyt kér, és csak ezeket:

| Engedély | Mit jelent a jóváhagyó képernyőn | Mire kell |
|----------|----------------------------------|-----------|
| `drive.file` | *See, edit, create and delete only the specific Google Drive files you use with this app* | Orbit mappa, Orbit DB, mentések |
| `script.scriptapp` | *Allow this application to run when you are not present* | heti mentés időzítője |

Ezért használja a kód a Sheets és Drive REST API-t (`Sheets`, `Drive` szolgáltatás) a kényelmesebb
`SpreadsheetApp`/`DriveApp` helyett: azok az **összes** táblázatodhoz, illetve fájlodhoz kérnének hozzáférést.
Egy automatikus teszt figyeli, hogy ezek a széles hozzáférésű szolgáltatások ne kerüljenek vissza a kódba.

**Ha a `setup()` futtatásakor a Google ennél több engedélyt kér (például „all your spreadsheets”, Gmail),
ne engedélyezd, hanem szólj.**

A „Google hasn't verified this app” figyelmeztetés várható. A script a sajátod, a te fiókodban fut, és nem
megy át Google-ellenőrzésen.

## A háttér védelme (`v1/backend/src`)

- **Kulcs:**
  - 64 karakter (~244 bit) kriptográfiai véletlen, így kitalálni lehetetlen.
  - Csak a script Script Properties tárában és a készülékeiden van.
  - Időzítésfüggetlen összehasonlítással ellenőrződik.
- **Kulcs nélkül semmi:**
  - Minden hibás vagy hiányzó kulcs ugyanazt az `unauthorized` választ kapja.
  - A `GET` kérés csak egy „él-e” jelet ad, adatot nem.
  - Belső hibánál a válasz csak `server-error`; a részletek a te Apps Script naplódba kerülnek.
- **Képlet-injekció ellen:**
  - Minden cella RAW módban íródik. Egy `=IMPORTXML(...)`-szerű név sima szövegként tárolódik, és sosem fut le
    (enélkül egy képlet adatot küldhetne ki a táblázatból).
  - Teszt ellenőrzi.
- **Bemenet-ellenőrzés:**
  - Azonosító: csak `A–Z a–z 0–9 _ -`, legfeljebb 64 karakter. Dátum: `ÉÉÉÉ-HH-NN`. Időbélyeg: véges szám.
  - Egy rekord legfeljebb 40 000 karakter, egy kérésben laponként legfeljebb 1000 rekord.
  - Furcsa mezőértékek (objektum, `NaN`) üres cellaként jelennek meg, így nem akaszthatják meg a szinkront.
  - `__proto__`-trükk ellen is véd.
- Egyszerre egy kérés írhat (zár), így két eszköz nem írhatja felül egymást félúton.

## Az app védelme (`v1/app`)

- **Csak a Google felé beszél:**
  - Az app kizárólag `https://script.google.com/macros/s/…/exec` alakú címre küld adatot.
  - Egy hamisított kapcsolódási kódot, amely máshová mutatna, elutasít („not Google Apps Script”).
  - Így egy átküldött kóddal senki nem irányíthatja az adataidat a saját szerverére.
- **Content Security Policy** (a lefordított app `<meta>` tagjében):
  - Szkript csak az app saját fájljaiból futhat.
  - Hálózati kérés csak az app saját címére és a Google Apps Script két címére mehet.
  - Ha mégis bekerülne idegen kód, az se tudna adatot kiküldeni máshová.
- **XSS ellen:**
  - A React minden szöveget escape-el.
  - A grafikon-tooltipek HTML-ként épülnek, ezért minden adatból jövő szöveg (tracker- és területnév, mértékegység)
    `esc()`-en megy át.
  - Kipróbálva: egy `<img onerror=…>` nevű tracker szövegként jelenik meg, és semmi nem fut le.
- **Beérkező rekordok:** a szerverről jövő adat formai ellenőrzésen megy át (azonosító, dátum, időbélyeg);
  ami nem stimmel, azt az app eldobja.
- **Az „Open Orbit DB” gomb** csak `https://docs.google.com/spreadsheets/…` címre mutathat.
- A szinkronkérés nem küld sütit és hivatkozó (`Referer`) fejlécet. A kulcs a kérés törzsében utazik, URL-ben soha.
- Más oldalba ágyazva (iframe) az app nem indul el (clickjacking ellen).
- Nincs külső szkript, betűtípus, reklám vagy analitika. Minden fájl a saját GitHub Pages címedről jön.
- Az appba kerülő függőségekben `npm audit` szerint 0 ismert sebezhetőség van (2026-12-10).
  A fejlesztői eszközökben (build-segédek, clasp) van néhány jelzés, de ezek nem kerülnek az appba.

## Mi van a nyilvános repóban, és mi nincs

- **Benne van:** az app és a háttér forráskódja. Ez szándékosan nyilvános: titok nincs benne, a biztonság nem a kód
  elrejtésén múlik.
- **Nincs benne:**
  - a kulcs;
  - a script- és deployment-azonosító (`.clasp.json` gitignore-ban van);
  - a web app címe;
  - a személyes e-mail-címed (a commitok szerzője a GitHub noreply cím).
- A clasp belépési tokenje (`%USERPROFILE%\.clasprc.json`) a repón kívül, a felhasználói mappádban van.

## Ami rajtad múlik

1. **Kétlépcsős azonosítás a Google- és a GitHub-fiókodon.**
   - A GitHub különösen fontos: aki a repódba tud pusholni, az megváltoztathatja a telefonodon futó appot.
2. **A kulcsot és a kapcsolódási kódot csak magadnak add át,** lehetőleg jelszókezelőn keresztül.
   - Ha kiszivárgott: Apps Script szerkesztő → `rotateKey()`, utána az eszközök újracsatlakoztatása.
3. **Az Apps Script projektet és az Orbit DB táblázatot ne oszd meg senkivel.**
   - Aki szerkesztheti a scriptet, az a te nevedben futó kódot írhat.
4. **Zárold a készülékeidet.** A kulcs az eszközön, az app tárhelyén van; aki a feloldott laptopodhoz vagy
   böngészőprofilodhoz hozzáfér, kiolvashatja.
5. **A `lorant22.github.io` cím közös** az összes GitHub Pages oldaladdal, és a böngésző egy címhez egy tárhelyet ad.
   Ne tegyél ki ide olyan oldalt, amelynek a kódjában nem bízol meg.
6. **A clasp-token:** amíg be vagy lépve, a laptopodon lévő token hozzáfér az Apps Script projektjeidhez.
   - Telepítés után kiléphetsz: `npx clasp logout`.
   - Frissítés előtt újra: `npm --prefix v1/backend run login`.

## Ha valami gyanús

1. Apps Script szerkesztő → `rotateKey()`, majd az eszközök újracsatlakoztatása.
2. A Google-fiók biztonsági ellenőrzése: <https://myaccount.google.com/security-checkup>. A *Third-party connections*
   alatt csak az „Orbit backend” és a clasp legyen ott, a vártaknál nem több engedéllyel.
3. Az Apps Script **Executions** nézete mutatja a futásokat és a hibákat.
4. Régi állapot visszaállítása: az `Orbit/Backups` heti mentései, vagy az Orbit DB *Verzióelőzmények* menüje.
