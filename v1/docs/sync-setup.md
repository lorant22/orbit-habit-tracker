# Drive-szinkron beállítása (5. mérföldkő)

Az Orbit adatai egy **„Orbit DB” nevű Google Sheetbe** kerülnek a Drive-od `Orbit` mappájában. A kapcsolatot egy kis
**Apps Script** tartja a saját Google-fiókodban, az app ennek küld és ettől kap adatot. Egyszer kell beállítani,
utána minden eszközt egy kóddal lehet csatlakoztatni.

## Hogyan működik

- Az app továbbra is **helyben** dolgozik, net nélkül is. Minden változás megjelölve vár, amíg sikerül feltölteni.
- **Mikor szinkronizál:** az app megnyitásakor, amikor visszaváltasz rá, 4 másodperccel minden módosítás után,
  és nyitott appnál 5 percenként. Kézzel is indítható (More → Data and sync → Sync now).
- **Ütközés:** rekordonként a később módosított változat nyer. A törlés is szinkronizálódik.
- **Első csatlakozás:** a készülék adatai összeolvadnak a Drive-adatbázissal, egyik oldalon sem törlődik semmi.
- **A Sheet szerkezete:** minden lapon olvasható oszlopok vannak, ezekben szűrhetsz és kimutatást készíthetsz.
  A sorok végén öt gépi oszlop áll (id, updatedAt, deleted, rev, data). **Szerkeszteni az appban kell:**
  ha a Sheetben írsz át valamit, azt a következő szinkron felülírja. Saját oszlopot csak a gépi oszlopoktól jobbra
  vagy külön lapon vegyél fel.
- **Biztonsági mentés:** vasárnaponként hajnali 3-kor JSON-mentés készül az `Orbit/Backups` mappába (az utolsó 8 marad).
  Ezen felül ott van a Sheet saját verzióelőzménye is (Fájl → Verzióelőzmények).
- **Biztonság:**
  - A script csak a saját maga által létrehozott fájlokat látja; a Drive többi részét, a Gmailt és a többi
    szolgáltatást nem.
  - Minden kérésnél egy titkos kulcsot ellenőriz. A kulcs csak a Script Properties tárban és a készülékeiden van,
    a GitHub-repóban nincs.
  - Lecserélni a `rotateKey()` futtatásával lehet; utána minden eszközt újra kell csatlakoztatni.
  - Részletek és a te teendőid: [security.md](security.md).

## 1. Telepítés clasp-pal (ajánlott)

A `v1/backend` mappában, PowerShellben:

1. Kapcsold be az Apps Script API-t: <https://script.google.com/home/usersettings> → **Google Apps Script API: On**.
2. Jelentkezz be egyszer:
   ```powershell
   npm --prefix v1/backend install
   npm --prefix v1/backend run login
   ```
   Megnyílik a böngésző, ott jelentkezz be a Google-fiókoddal, és engedélyezd. A belépés egy tokent ment a
   `%USERPROFILE%\.clasprc.json` fájlba. Ezt ne oszd meg; kijelentkezés: `npx clasp logout`.
3. A projekt létrehozása, feltöltése és közzététele (ezt Claude futtatja):
   ```powershell
   cd v1/backend
   npx clasp create-script --type standalone --title "Orbit backend" --rootDir src
   npx clasp push --force
   npx clasp create-deployment --description "Orbit backend v1"
   ```
   A `create-deployment` kiírja a deployment azonosítóját. A web app címe:
   `https://script.google.com/macros/s/<deploymentId>/exec`.
   A `.clasp.json` (script-azonosító) helyi fájl, nem kerül a repóba.

## 1b. Telepítés kézzel (ha nincs clasp)

1. <https://script.google.com> → **New project**, a neve legyen „Orbit backend”.
2. Project Settings → pipáld be a **Show "appsscript.json" manifest file in editor** opciót. Másold be a
   `v1/backend/src/appsscript.json` tartalmát.
3. Hozd létre a `Tables`, `Store`, `Main` és `Setup` fájlokat, és másold beléjük a `src/*.js` fájlok tartalmát.
4. **Deploy → New deployment** → típus: **Web app**, *Execute as:* **Me**, *Who has access:* **Anyone** → Deploy.
   Másold ki a web app címét (a vége `/exec`).

## 2. Első futtatás: `setup()`

1. Nyisd meg a projektet: `npx clasp open-script` (vagy a script.google.com-on).
2. A felső függvényválasztóban válaszd ki a **setup** függvényt, majd **Run**.
3. A Google engedélyt kér. Mivel ez a saját, nem ellenőrzött scripted, figyelmeztetést mutat:
   **Advanced → Go to Orbit backend (unsafe) → Allow**. **Pontosan két dolgot kérhet:**
   - *See, edit, create and delete only the specific Google Drive files you use with this app*: csak az
     Orbit saját fájljai;
   - *Allow this application to run when you are not present*: a heti mentés időzítője.

   Ha ennél többet kér (például „all your spreadsheets”, Gmail), ne engedélyezd.

   A Google Health-et egy külön script (*Orbit Health*) olvassa, saját engedélyekkel; a háttér engedélyei
   ettől nem bővülnek. Beállítása: [health-setup.md](health-setup.md).
4. Az **Execution log** kiírja az adatbázis linkjét és a **kulcsot**. A kulcsot a `showKey()` bármikor újra kiírja.

## 3. Eszközök csatlakoztatása

- **Első eszköz (laptop):**
  1. Orbit → More → Data and sync.
  2. Add meg a **Web app URL**-t és a **Key**-t, majd **Connect this device**.
- **További eszközök (például iPhone):**
  1. Az első eszközön: **Copy connection code**.
  2. Juttasd át a másik eszközre privát úton, legjobb a jelszókezelőn keresztül.
     Utána a csevegőből vagy jegyzetből töröld.
  3. Másold be a másik eszközön a **Connection code** mezőbe.
  - iPhone-on a **telepített Orbit appban** csináld (főképernyő-ikon), ne a böngészőben, mert a kettőnek külön tárhelye van.
- A kód az Orbit-adataidhoz ad hozzáférést (a Google-fiókodhoz nem), ezért csak magadnak add át.
  Olyan kódot, amely nem Google Apps Script címre mutat, az app elutasít.

## Frissítés (amikor a háttérkód változik)

```powershell
npm --prefix v1/backend run login
npm --prefix v1/backend run push
npm --prefix v1/backend run redeploy -- <deploymentId> --description "Orbit backend vX"
npm --prefix v1/backend run push:health
npm --prefix v1/backend run push:notion
npm --prefix v1/backend run logout
```

A cím ugyanaz marad. A `<deploymentId>` a `npm --prefix v1/backend run deployments` kimenetében látszik (nem a
`@HEAD` sor). A `npx --prefix v1/backend clasp …` alak a repó gyökeréből nem működik („Project settings not found”),
mert a clasp az aktuális mappában keresi a `.clasp.json`-t; az `npm run` a `v1/backend` mappában futtatja. A `push:health` az Orbit Health scriptet frissíti (annak nincs web appja, így
deployment sem kell hozzá). Új jogosultság esetén az adott script `setup()`, illetve `setupHealth()`
függvényének újbóli futtatásával kell engedélyezni. A Google Health beállítása: [health-setup.md](health-setup.md).

### Frissítés a 9. mérföldkőhöz (Célok, backend 2)

- Új lap: „Goals”. A backend a frissítés utáni első szinkronnál magától létrehozza; `setup()` nem kell, új engedélyt nem kér.
- Amíg a backend régi (1-es), az app a célokat a készüléken tartja, és ezt a Records fülön, illetve a Data and sync alatt jelzi.
  A frissítés után az első szinkron feltölti őket.
- Ha egy eszközön még a régi app fut, az új backend után ezt írja: „The backend is newer than this app”. Az app újratöltése
  (iPhone-on bezárás és újranyitás) megoldja.
- Élesítve 2026-12-21 (a web app 4. verziója, „Orbit backend v2 (M9 goals)”); a ping `"version":2`-t ad.

### Frissítés a 11. mérföldkőhöz (Napló, backend 3)

- Új lap: „Journal” (Date, Words, Text, Thoughts, Feelings, Plans); a „Trackers” lapon új „Every” oszlop az
  ismétlődő teendők gyakoriságával. Mindkettő magától jön létre a frissítés utáni első kérésnél (az „Every” oszlop
  a meglévő adatok mellé, a gépi oszlopok elé kerül). `setup()` nem kell, új engedélyt nem kér.
- Amíg a backend régi (2-es), az app a naplóbejegyzéseket a készüléken tartja, és ezt a Journal oldalon, illetve
  a Data and sync alatt jelzi. A frissítés után az első szinkron feltölti őket.
- A naplóban személyes szöveg van: ugyanott tárolódik, mint minden más (a saját Drive-od, „Orbit DB” és a heti
  mentések), és ugyanúgy csak a scripted és te látod.
- Élesítve 2026-12-22 (a web app 5. verziója, „Orbit backend v3 (M11 journal)”); a ping `"version":3`-at ad.
  A `deployments` lista közvetlenül a frissítés után még a régi verziót mutathatja; a ping a mérvadó.

### Frissítés a 12. mérföldkőhöz (iPhone képernyőidő, backend 4)

Élesítve: 2026-12-23.

- Új lap: „Screen time” (Date, Total (h), Apps, Top apps (min), Websites (min), Source). Magától jön létre a frissítés utáni első
  szinkronnál. `setup()` nem kell, új engedélyt nem kér.
- Új kulcs: a képernyőidő-kulcsot az app készíti (More → Data and sync → iPhone screen time → Set up). A meglévő kulcsok nem változnak.
- Sorrend: előbb az app (push), aztán a backend. Fordítva a még régi app ezt írja: „The backend is newer than this app”.
- Ugyanaz a parancssor, mint fent; leírásnak pl. `--description "Orbit backend v4 (M12 screen time)"`.
- Utána a telefon beállítása: [screen-setup.md](screen-setup.md).

### Frissítés a 14. mérföldkőhöz (Teendők, backend 5)

Élesítve: **még nem**.

- Új lap: „To-dos”. Magától jön létre a frissítés utáni első szinkronnál. `setup()` nem kell, új engedélyt nem kér.
- Sorrend: előbb az app (push), aztán a backend. Amíg a backend régi, a teendők a készüléken várnak, és ezt az app jelzi.
- Leírásnak pl. `--description "Orbit backend v5 (M14 to-dos)"`.
- Utána, ha a Notionnel is összekötöd: [notion-setup.md](notion-setup.md).

## Fejlesztés és tesztek (helyben, Google nélkül)

- `npm --prefix v1/backend test`: a három Apps Script projekt valódi kódja fut szimulált Google-szolgáltatásokon
  (101 teszt). A háttér a Sheets és Drive API szimulált változatán fut. Az Orbit Health egy szimulált Google
  Health API-ból olvas, és a szimulált háttérnek küld, ugyanazzal az átirányítással, mint élesben.
- `npm --prefix v1/backend run dev`: helyi háttérszerver a `http://127.0.0.1:8787` címen, kulcs: `orbit-local-dev-key`.
  Egy szimulált Orbit Health 30 generált éjszakát tölt be, és percenként újraolvas (`ORBIT_DEV_HEALTH=0` nélküle indul).
  Egy szimulált Orbit Notion 20 másodpercenként egyeztet egy próba-Notionnel (`ORBIT_DEV_NOTION=0` nélküle indul;
  `GET /__notion?edit=<cím>&due=…`, `?add=<cím>` ott módosít).
  A fejlesztői app (`npm run dev`) ehhez csatlakoztatható. Két eszközt úgy szimulálhatsz, hogy az appot a
  `http://localhost:5173` és a `http://127.0.0.1:5173` címen is megnyitod: a két cím külön böngészőtárhelyet kap.
  Az adatok a szerver leállításával elvesznek. A `GET /__dump` az összes lap tartalmát mutatja.
- `node v1/backend/tools/dev-server.mjs --old --port 8788`: a helyi háttér az előző (4-es) backendként indul
  (nincs To-dos lap). A `GET /__update` az adatok megtartásával a mostanira „frissíti”, mint
  egy redeploy. Így próbálható ki, hogyan vár az app a backend frissítésére.

## Hibaelhárítás

| Üzenet az appban | Ok és teendő |
|------------------|--------------|
| *Could not reach the backend* | Rossz URL, vagy a deployment nem „Anyone” hozzáférésű. Az URL vége `/exec` legyen (nem `/dev`). |
| *The backend rejected the key* | Elírt vagy lecserélt kulcs. Futtasd a `showKey()`-t, és csatlakozz újra. |
| *setup() has not been run yet* | Futtasd a `setup`-ot az Apps Script szerkesztőben (2. lépés). |
| *Offline · N waiting* | Nincs net. A változások megmaradnak, és visszatéréskor feltöltődnek. |
| *busy* | Egy másik eszköz épp szinkronizál; az app 15 másodperc múlva újrapróbálja. |
| *Backend error: server-error* | Belső hiba a scriptben. A részletek az Apps Script szerkesztő **Executions** nézetében vannak. |
| *This is not an Orbit backend address* | A cím nem `https://script.google.com/macros/s/…/exec` alakú. Az app másfelé nem küld adatot. |
