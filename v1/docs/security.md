# Orbit – biztonság

Ez a leírás azt rögzíti, mitől véd az Orbit, hogyan, és mi marad a te feladatod. Az 5. mérföldkő előtt
(2026-12-10) egy biztonsági átnézés után készült, a 6. mérföldkőnél (Google Health, 2026-12-14) kiegészült.
**Fontos dokumentum, ne töröld.**

## Röviden

- **Az Orbit nem kér hozzáférést a Google-fiókod többi részéhez.** A háttér-script csak a saját maga által
  létrehozott fájlokat látja: az `Orbit` mappát, az „Orbit DB” táblázatot és a mentéseket. Gmailt, Naptárt,
  Fotókat és a Drive többi fájlját nem éri el. Jelszót vagy Google-tokent az app nem lát.
- **Az egészségadatot csak olvassa.** A 6. mérföldkőtől a háttér a Google Health-ből olvassa az alvást, a pulzust
  és a lépéseket. Írni vagy törölni ott nem tud. A Google Cloud projekt „Personal” típusú, így csak a te fiókod
  adhat rá engedélyt.
- **Az Orbit-adatokhoz a titkos kulcs kell.** Kulcs nélkül a háttér semmit nem ad ki és semmit nem fogad el.
- **A legrosszabb eset**, ha valaki megszerzi a kulcsot: olvashatja és módosíthatja az Orbit-adataidat
  (szokások, idők, alvás). A Google-fiókodhoz ekkor sem fér hozzá. Ellenszer: `rotateKey()`.

## Mit lát a script a Google-fiókodból

Az `appsscript.json` ezeket az engedélyeket kéri, és csak ezeket (egy teszt figyeli a pontos listát):

| Engedély | Mit jelent a jóváhagyó képernyőn | Mire kell |
|----------|----------------------------------|-----------|
| `drive.file` | *See, edit, create and delete only the specific Google Drive files you use with this app* | Orbit mappa, Orbit DB, mentések |
| `script.scriptapp` | *Allow this application to run when you are not present* | heti mentés, 2 óránkénti egészség-letöltés |
| `script.external_request` | *Connect to an external service* | a Google Health API hívása (lásd lent) |
| `googlehealth.sleep.readonly` | alvásadat **olvasása** | éjszakák, alvásfázisok |
| `googlehealth.health_metrics_and_measurements.readonly` | egészségmérések **olvasása** | nyugalmi pulzus, HRV, SpO2, légzés, bőrhőmérséklet, súly |
| `googlehealth.activity_and_fitness.readonly` | aktivitás **olvasása** | napi lépésszám |

Ezért használja a kód a Sheets és Drive REST API-t (`Sheets`, `Drive` szolgáltatás) a kényelmesebb
`SpreadsheetApp`/`DriveApp` helyett: azok az **összes** táblázatodhoz, illetve fájlodhoz kérnének hozzáférést.
Egy automatikus teszt figyeli, hogy ezek a széles hozzáférésű szolgáltatások ne kerüljenek vissza a kódba.

**Ha a `setup()` vagy a `setupHealth()` futtatásakor a Google ennél több engedélyt kér (például „all your
spreadsheets”, Gmail, Google Health írás), ne engedélyezd, hanem szólj.**

### Google Health (6. mérföldkő)

- **A háttér a saját engedélyével olvas** (`ScriptApp.getOAuthToken`). Nincs OAuth kliens-titok, API-kulcs vagy
  eltárolt refresh token, amit el lehetne lopni; a tokent a Google kezeli a script mögött.
- **Az egyetlen kifelé menő hívás:** a `Health.js` `healthFetch_` függvénye.
  - Csak `https://health.googleapis.com/v4/users/me/` alatti, előre rögzített útvonalakra küld (azonosító,
    adatpont-lista, napi lépésösszesítő).
  - Átirányítást nem követ, így a token nem juthat el más címre.
  - A naplóba csak HTTP-kódot és rövid hibaokot ír (például `ACCOUNT_NOT_LINKED`), egészségadatot és a Google
    hibaüzenetét nem.
  - Teszt ellenőrzi, hogy a kódban nincs más `UrlFetchApp` hívás és más cím.
- **„Personal” Google Cloud projekt** ([health-setup.md](health-setup.md), 1. lépés).
  - A Google szerint ilyenkor csak a projektet létrehozó fiók adhat engedélyt; más fiók `client_user_mismatch`
    hibát kap.
  - Nincs 100 fős korlát és 7 napos lejárat, és nem jelenik meg a „nem ellenőrzött app” képernyő.
  - Tartalék: „External” projekt *In production* állapotban. Ez is lejárat nélküli, de megjelenik a
    figyelmeztetés (a script a sajátod, a te fiókodban fut).
- **Az app semmit nem lát a Google-ból.** Az egészségsorok a meglévő kulcsos szinkronnal jönnek. Az app a
  háttér egészség-állapotából csak időpontokat és rövid hibakódokat kap. A beérkező egészségsorok minden
  számmezőjét ellenőrzi.
- **Kulcs-szivárgás esetén** az illető az Orbit-másolatot (alvás, pulzus, lépés) olvashatná, a Google Health
  fiókodhoz nem férne hozzá. Ellenszer ugyanaz: `rotateKey()`.
- **Kikapcsolás:** `disableHealth()` (az időzítő törlődik, a sorok maradnak).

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
3. **Az Apps Script projektet, az Orbit DB táblázatot és a Google Cloud projektet ne oszd meg senkivel.**
   - Aki szerkesztheti a scriptet, az a te nevedben futó kódot írhat, a te engedélyeiddel (most már az
     egészségadatod olvasásával együtt).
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
   alatt csak az „Orbit backend” (a fenti táblázat engedélyeivel) és legfeljebb a clasp legyen ott.
3. A Google Cloud konzolban az Orbit Health projekt **IAM** oldalán csak a te fiókod szerepeljen, és a
   *Credentials* oldalon ne legyen API-kulcs, és OAuth kliensből csak a Personal varázsló által létrehozott
   (az Orbit ezt sem használja; a titkát nem kell megőrizni).
4. Az Apps Script **Executions** nézete mutatja a futásokat és a hibákat.
5. Régi állapot visszaállítása: az `Orbit/Backups` heti mentései, vagy az Orbit DB *Verzióelőzmények* menüje.
