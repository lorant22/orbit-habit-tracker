# Orbit – biztonság

Ez a leírás azt rögzíti, mitől véd az Orbit, hogyan, és mi marad a te feladatod. Az 5. mérföldkő előtt
(2026-12-10) egy biztonsági átnézés után készült, a 6. (Google Health, 2026-12-14/15) és a 14. mérföldkőnél (Notion, 2026-12-24)
kiegészült.
**Fontos dokumentum, ne töröld.**

## Röviden

- **Az Orbit nem kér hozzáférést a Google-fiókod többi részéhez.** A háttér-script csak a saját maga által
  létrehozott fájlokat látja: az `Orbit` mappát, az „Orbit DB” táblázatot és a mentéseket. Gmailt, Naptárt,
  Fotókat és a Drive többi fájlját nem éri el. Jelszót vagy Google-tokent az app nem lát.
- **Az egészségadatot csak olvassa, és egy külön script olvassa.** A 6. mérföldkőtől az *Orbit Health* script a
  Google Health-ből olvassa az alvást, a pulzust és a lépéseket. Írni vagy törölni ott nem tud. A Drive-hoz és az
  Orbit DB-hez nem fér hozzá. A háttér pedig a Google Health-hez nem fér hozzá. A Google Cloud projekt „Personal”
  típusú, így csak a te fiókod adhat rá engedélyt.
- **Az Orbit-adatokhoz a titkos kulcs kell.** Kulcs nélkül a háttér semmit nem ad ki és semmit nem fogad el.
- **A legrosszabb eset**, ha valaki megszerzi a kulcsot: olvashatja és módosíthatja az Orbit-adataidat
  (szokások, idők, alvás). A Google-fiókodhoz ekkor sem fér hozzá. Ellenszer: `rotateKey()`.

## Mit látnak a scriptek a Google-fiókodból

Három Apps Script projekt futhat a fiókodban (az Orbit Notion csak akkor, ha beállítod). Mindegyik `appsscript.json`-ja pontosan felsorolja a kért engedélyeket,
és egy-egy teszt figyeli a pontos listát.

**Orbit backend** (`v1/backend/src`, web app):

| Engedély | Mit jelent a jóváhagyó képernyőn | Mire kell |
|----------|----------------------------------|-----------|
| `drive.file` | *See, edit, create and delete only the specific Google Drive files you use with this app* | Orbit mappa, Orbit DB, mentések |
| `script.scriptapp` | *Allow this application to run when you are not present* | heti mentés |

**Orbit Health** (`v1/backend/health`, nincs web appja). Az Apps Scripttől csak ezt a kettőt kéri:

| Engedély | Mit jelent a jóváhagyó képernyőn | Mire kell |
|----------|----------------------------------|-----------|
| `script.external_request` | *Connect to an external service* | a Google Health API, a Google-belépés és az Orbit backend hívása |
| `script.scriptapp` | *Allow this application to run when you are not present* | 15 percenkénti letöltés |

**Orbit Notion** (`v1/backend/notion`, nincs web appja, nem kötelező) ugyanezt a kettőt kéri: külső hívás (Notion API és az Orbit
backend), időzítő (5 percenként). A Drive-ot és a Google-fiók más részét nem látja.

Az Orbit Health a Google Health-et külön Google-belépéssel olvassa (`authorizeHealth()`), a saját „Orbit Health” OAuth
kliensével. Ott csak ez a három engedély szerepelhet:

| Engedély | Mit jelent | Mire kell |
|----------|------------|-----------|
| `googlehealth.sleep.readonly` | alvásadat **olvasása** | éjszakák, alvásfázisok |
| `googlehealth.health_metrics_and_measurements.readonly` | egészségmérések **olvasása** | nyugalmi pulzus, HRV, SpO2, légzés, bőrhőmérséklet, súly |
| `googlehealth.activity_and_fitness.readonly` | aktivitás **olvasása** | napi lépésszám |

**Miért két script és külön belépés?**
- A Google nem enged egy engedélykérésben Drive- és Google Health-engedélyt (`400 invalid_request`:
  *scopes that cannot be requested together*).
- A Google Health API visszautasítja azt a tokent, amelyben más engedély is van
  (`403 DISALLOWED_OAUTH_SCOPES`). Az Apps Script saját tokenjében mindig benne vannak a script engedélyei.

Ez biztonsági szempontból előny is: a Google Health-hez hozzáférő kód nem látja a Drive-ot, és fordítva, a
Google Health-token pedig semmi másra nem jó.

A háttér a Sheets és Drive REST API-t (`Sheets`, `Drive` szolgáltatás) használja a kényelmesebb
`SpreadsheetApp`/`DriveApp` helyett, mert azok az **összes** táblázatodhoz, illetve fájlodhoz kérnének
hozzáférést. Egy automatikus teszt figyeli, hogy ezek a széles hozzáférésű szolgáltatások ne kerüljenek vissza
a kódba.

**Ha a `setup()` vagy a `setupHealth()` futtatásakor a Google ennél több engedélyt kér (például „all your
spreadsheets”, Gmail, Google Health írás, vagy az Orbit Health Drive-ot kér), ne engedélyezd, hanem szólj.**

### Notion (14. mérföldkő)

- **A token** az Orbit Notion Script Propertiesében van. A scriptet kívülről nem lehet hívni; naplóba, a háttérhez, az appba és a repóba
  a token nem kerül. A script csak az `https://api.notion.com/v1/` címre küldi, átirányítást nem követ.
- **Hatókör:** a Notion-kapcsolat csak a vele megosztott adatbázisokat éri el. Jogai: olvasás, beszúrás, módosítás; felhasználói adat nem.
- **Nincs törlés:** a kódban nincs a Notionben törlő vagy archiváló hívás, és az oldalak szövegét nem írja. Egy teszt figyeli.
- **Teendő-kulcs** (`ORBIT_TODOS_KEY`): csak a `todosSync` műveletre jó, vagyis a teendőkre és a terület- és projektlistára. Az app kulcsa erre a
  műveletre nem jó. A háttér minden mezőt ellenőriz (hossz, dátum, felsorolt értékek), és linknek csak notion.so / notion.com címet fogad el;
  az app megnyitás előtt újra ellenőrzi.
- **Legrosszabb eset:** aki a tokent megszerzi, a megosztott két adatbázist olvashatja és módosíthatja. Ellenszer: új token a Notionben.
  Aki a teendő-kulcsot szerzi meg, a teendőket látja és módosíthatja (ez a Notionbe is átmegy). Ellenszer: `resetTodosKey()`.
- **Amit tudj:** a teendők címe, jegyzete és a projektek neve bekerül az Orbit DB-be és az appot futtató készülékekre.

### Google Health (6. mérföldkő)

- **Külön Google-belépés, csak Google Health-olvasásra** (`Auth.js`):
  - `authorizeHealth()` egy Google-linket ír ki. Benne: a te OAuth kliensed, pontosan a 3 olvasási scope,
    `access_type=offline`, PKCE (S256) és az Apps Script egyszer használható, 10 percig érvényes, a scripthez
    és a fiókodhoz kötött állapotkódja. `include_granted_scopes` nincs benne, így régebbi engedélyek nem
    keveredhetnek a tokenbe.
  - A visszatérő kódot az `authCallback()` cseréli tokenre, és csak akkor fogadja el, ha a kapott engedélyek
    **pontosan** a három Google Health-engedély. Minden frissítésnél újra ellenőrzi, és ha a Google több
    engedélyt adna, a tokent eldobja (`health-token-scope`).
  - **Tárolás:**
    - a refresh token és a mindenkori access token az Orbit Health **User Properties** tárában van (a te
      fiókodhoz kötve);
    - a kliens azonosítója és titka a Script Properties-ben.

    Egyik sem kerül naplóba, a háttérhez vagy a repóba (teszt figyeli).
  - **Ha a refresh token kiszivárogna:** a kliens-titok nélkül nem használható. Együtt is csak a Google
    Health olvasására jók, és a Personal projekt miatt csak a te fiókodra. Ellenszer: `disableHealth()`
    (visszavonja), vagy a kliens törlése a Cloud konzolban.
- **Háromféle kifelé menő hívás van, mindegyik egy-egy függvényben:**
  - **`healthFetch_` (Health.js):**
    - Csak `https://health.googleapis.com/v4/users/me/` alatti, előre rögzített útvonalakra küld (azonosító,
      adatpont-lista, napi lépésösszesítő).
    - Átirányítást nem követ, így a token nem juthat el más címre.
    - A naplóba csak HTTP-kódot és rövid hibaokot ír (például `ACCOUNT_NOT_LINKED`), egészségadatot és a
      Google hibaüzenetét nem.
  - **`fetchGoogleAuth_` (Auth.js):** csak a Google tokenkiadó (`oauth2.googleapis.com/token`) és
    visszavonó (`…/revoke`) címére, űrlapként, átirányítás követése nélkül; a naplóba csak a HTTP-kód és a
    rövid hibanév kerül (például `invalid_grant`).
  - **`fetchBackend_` (Backend.js):**
    - Csak a Script Properties-ben megadott `ORBIT_BACKEND_URL`-re küld. Ennek Apps Script web app címnek
      kell lennie (`https://script.google.com/macros/s/…/exec`).
    - **Google-tokent nem küld**, csak az egészség-kulcsot a kérés törzsében.
    - Az Apps Script válasz-átirányítását kézzel követi, de csak `https://script.googleusercontent.com/macros/echo?…` címre.
  - Teszt ellenőrzi, hogy a kódban nincs más `UrlFetchApp` hívás. Csak a Google Health-hívások visznek
    tokent (és az csak Google Health-token). A háttér felé menő kérésben Google-titok nincs, és idegen címre
    irányító átirányítást az Orbit Health nem követ.
- **Egészség-kulcs (a két script között):**
  - 64 karakteres véletlen kulcs. Az Orbit backend `showHealthKey()` hozza létre. A háttér és az Orbit Health
    Script Properties tárában van, a repóban nincs.
  - A háttér ezzel a kulccsal **csak** a `healthPush` műveletet fogadja el. Szinkronizálni, olvasni vagy más
    táblát írni vele nem lehet, és az app kulcsával nem lehet `healthPush`-t küldeni.
  - Minden beküldött érték ellenőrzött:
    - csak ismert mező, csak szám, csak életszerű tartomány (például pulzus 20–250);
    - a dátumnak a kérésben megadott ablakba kell esnie (legfeljebb 130 nap);
    - minden más elvész.
  - Ha kiszivárogna: az illető hamis egészségsorokat írhatna, de semmit nem olvashatna ki. Ellenszer:
    `resetHealthKey()`, vagy `removeHealthKey()`, ha az Orbit Health már nincs meg.
- **„Personal” Google Cloud projekt** ([health-setup.md](health-setup.md), 1. lépés).
  - A Google szerint ilyenkor csak a projektet létrehozó fiók adhat engedélyt; más fiók `client_user_mismatch`
    hibát kap.
  - Nincs 100 fős korlát és 7 napos lejárat, és nem jelenik meg a „nem ellenőrzött app” képernyő.
  - Tartalék: „External” projekt *In production* állapotban. Ez is lejárat nélküli, de megjelenik a
    figyelmeztetés (a script a sajátod, a te fiókodban fut).
- **Az app semmit nem lát a Google-ból.** Az egészségsorok a meglévő kulcsos szinkronnal jönnek. Az app a
  háttér egészség-állapotából csak időpontokat és rövid hibakódokat kap. A beérkező egészségsorok minden
  számmezőjét ellenőrzi.
- **Az app kulcsának szivárgása esetén** az illető az Orbit-másolatot (alvás, pulzus, lépés) olvashatná, a
  Google Health-fiókodhoz nem férne hozzá. Ellenszer ugyanaz: `rotateKey()`.
- **Kikapcsolás:** Orbit Health → `disableHealth()` (az időzítő törlődik, a Google Health-belépést visszavonja
  és a tokeneket törli, a sorok maradnak).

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
- **Három kulcs, három feladat** (`Main.js` → `OP_KEYS`; teszt ellenőrzi, hogy egyik sem jó a másik helyett):

  | Kulcs | Hol van | Mire jó |
  |---|---|---|
  | app-kulcs | a készülékeiden | szinkron; a képernyőidő-kulcs lekérése, cseréje, törlése |
  | egészség-kulcs | az Orbit Health scriptben | csak egészségsorok beírása |
  | képernyőidő-kulcs | az iPhone parancsában | csak képernyőidő beírása |

- **Képernyőidő** (12. mérföldkő):
  - A parancsban lévő kulcs semmit nem olvas. Ha kikerül, legfeljebb hamis perceket írhatnak be az utolsó 45 napra. Ellenszer:
    More → Data and sync → iPhone screen time → **New key** (a régi azonnal érvénytelen).
  - A weboldalak nevét a backend eldobja, mielőtt bármit tárolna; csak a perceik összege marad. Az appok neve tárolódik.
  - A válasz és az állapot csak időpontot és darabszámot tartalmaz, appnevet nem.
  - Az appnevek RAW módban, szövegként íródnak; a láthatatlan és vezérlő karakterek kikerülnek belőlük.
  - Ha az **app-kulcs** szivárgott ki, a `rotateKey()` után készíts új képernyőidő-kulcsot is, mert az app-kulccsal az is lekérhető volt.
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
- **Napló** (11. mérföldkő):
  - A szöveg csak React-szövegként jelenik meg (nincs HTML-értelmezés, Markdown sem), így egy bemásolt
    `<script>` vagy link sem fut le. A keresés kiemelése is szöveg-darabokból épül.
  - A Sheetbe RAW módban íródik: egy `=HYPERLINK(...)`-szal kezdődő bejegyzés szövegként marad (teszt ellenőrzi).
  - Nem titkosított: aki a Google-fiókodba vagy egy feloldott készülékedre bejut, olvashatja (ugyanúgy, mint a
    többi Orbit-adatot). Ezért fontos a kétlépcsős azonosítás.
  - Nem kerül a nyilvános repóba, nem megy harmadik félhez; a 17. mérföldkőben Claude csak külön engedéllyel láthatja.
- **Az „Open Orbit DB” gomb** csak `https://docs.google.com/spreadsheets/…` címre mutathat.
- A szinkronkérés nem küld sütit és hivatkozó (`Referer`) fejlécet. A kulcs a kérés törzsében utazik, URL-ben soha.
- Más oldalba ágyazva (iframe) az app nem indul el (clickjacking ellen).
- **Fókusz-stopper, iPhone-parancs** (8. mérföldkő):
  - A „Run shortcut” gomb csak `shortcuts://run-shortcut?name=…` linket nyit. Adatot nem küld.
  - A parancs nevét te írod be. Csak betű, szám, szóköz és néhány jel marad meg belőle, legfeljebb 60 karakter.
  - A név csak ezen az eszközön tárolódik (`localStorage['orbit.focus']`), nem szinkronizálódik.
  - Az eszközazonosító (`orbit.deviceId`) véletlen szám. Csak azt jelöli, melyik eszköz figyeli a munkamenetet.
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
   - Az iPhone képernyőidő-parancsát se oszd meg senkivel: benne van a képernyőidő-kulcs.
3. **A két Apps Script projektet, az Orbit DB táblázatot és a Google Cloud projektet ne oszd meg senkivel.**
   - Aki szerkesztheti valamelyik scriptet, az a te nevedben futó kódot írhat, annak a scriptnek az
     engedélyeivel (az Orbit Health esetében az egészségadatod olvasásával).
4. **Zárold a készülékeidet.** A kulcs az eszközön, az app tárhelyén van; aki a feloldott laptopodhoz vagy
   böngészőprofilodhoz hozzáfér, kiolvashatja.
5. **A `lorant22.github.io` cím közös** az összes GitHub Pages oldaladdal, és a böngésző egy címhez egy tárhelyet ad.
   Ne tegyél ki ide olyan oldalt, amelynek a kódjában nem bízol meg.
6. **A clasp-token:** amíg be vagy lépve, a laptopodon lévő token hozzáfér az Apps Script projektjeidhez.
   - Telepítés után kiléphetsz: `npm --prefix v1/backend run logout`.
   - Frissítés előtt újra: `npm --prefix v1/backend run login`.

## Ha valami gyanús

1. Orbit backend → `rotateKey()`, majd az eszközök újracsatlakoztatása. Az egészség-kulcshoz: `resetHealthKey()`,
   és az új kulcs az Orbit Health Script Properties-ébe.
2. A Google-fiók biztonsági ellenőrzése: <https://myaccount.google.com/security-checkup>. A *Third-party connections*
   alatt csak az „Orbit backend” és az „Orbit Health” (a fenti táblázatok engedélyeivel), legfeljebb a clasp
   legyen ott.
3. A Google Cloud konzolban (`personal-mode-app`) az **IAM** oldalon csak a te fiókod szerepeljen. A
   *Clients* / *Credentials* oldalon ne legyen API-kulcs. OAuth kliensből az „Orbit Health” (Web application)
   legyen ott, legfeljebb még a Personal varázsló *Desktop* kliense (az Orbit azt nem használja, törölhető).
   Ha az „Orbit Health” titka kiszivároghatott: *Add secret*, a régit töröld, és az újat írd be az Orbit Health
   Script Properties-ébe.
4. Az Apps Script **Executions** nézete mutatja a futásokat és a hibákat.
5. Régi állapot visszaállítása: az `Orbit/Backups` heti mentései, vagy az Orbit DB *Verzióelőzmények* menüje.
