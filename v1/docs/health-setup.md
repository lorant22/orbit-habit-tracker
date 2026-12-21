# Google Health (Fitbit Air) beállítása

Ez a leírás az Orbit 6. mérföldkövéhez tartozik: az alvás- és egészségadatod a Fitbit Airről, a Google Health
API-n át az Orbit DB *Health* lapjára kerül, onnan pedig a szinkronnal a laptopodra és a telefonodra.
**Fontos dokumentum, ne töröld.** Előfeltétele a működő Drive-szinkron ([sync-setup.md](sync-setup.md)).

```
Fitbit Air → Google Health app (iPhone) → Google Health API
  → „Orbit Health” script (csak olvas, 15 percenként)
  → egészség-kulccsal → „Orbit backend” → Orbit DB „Health” lap → szinkron → appok
```

## Miért két script és külön Google-belépés?

A Google két szabálya miatt:

1. **Egy engedélykérés nem kérhet egyszerre Drive- (`drive.file`) és Google Health-engedélyt.** Ha egy script
   mindkettőt kéri, az engedélyezés `400 invalid_request` hibával áll meg: *„This request contains scopes that
   cannot be requested together”*.
2. **A Google Health API csak olyan tokent fogad el, amelyben kizárólag Google Health-engedély van.** Ha más
   is van benne, a válasz `403 DISALLOWED_OAUTH_SCOPES`. Az Apps Script saját tokenjében mindig benne van a
   script többi engedélye is (külső hívás, időzítő), ezért azt a Google Health elutasítja.

Ezért két script fut a Google-fiókodban, és az Orbit Health külön Google-belépéssel olvas:

| Script | Engedélyek | Feladat |
|--------|------------|---------|
| **Orbit backend** (`v1/backend/src`) | Apps Script: csak az általa létrehozott Drive-fájlok, időzítő | Orbit DB, szinkron, mentések; az egészségsorok tárolása |
| **Orbit Health** (`v1/backend/health`) | Apps Script: külső hívás, időzítő. Saját Google-belépés: Google Health **olvasás** (3 engedély) | adatok olvasása a Google Health-ből, átadás a háttérnek |

## Röviden a biztonságról

- **Az app soha nem lát Google-jelszót vagy -tokent.**
- **Mit tárol az Orbit Health:**
  - egy OAuth kliens azonosítóját és titkát (a te Cloud projektedé);
  - egy refresh tokent, amely **csak a Google Health olvasására** jó.

  Mind a te Google-fiókodban, az Orbit Health tárában van, és csak az olvashatja, aki a scriptet
  szerkesztheti (te). Naplóba, a repóba és a háttérhez nem kerülnek. A `disableHealth()` visszavonja és
  törli őket.
- **A belépés védett.** PKCE és egyszer használható, 10 percig érvényes állapotkód akadályozza meg, hogy más
  által indított belépés itt befejeződjön. Ha a Google a tokenbe bármilyen más engedélyt is tenne, az
  Orbit Health eldobja.
- **Az Orbit Health nem lát semmi mást.** Nem fér hozzá a Drive-hoz és az Orbit DB-hez, és nincs web appja,
  így kívülről nem hívható.
- **Az Orbit backend nem fér hozzá a Google Health-hez.** Csak az általa létrehozott fájlokat látja a Drive-on.
- **Az egészség-kulcs csak egy dologra jó.** A két script ezzel beszél, és ezzel csak egészségsort lehet beküldeni.
  Olvasni, szinkronizálni vagy más adatot módosítani vele nem lehet. Fordítva is áll: az app kulcsával nem lehet
  egészségsort beküldeni. A háttér minden értéket ellenőriz (szám-e, és belefér-e egy életszerű tartományba).
- **Az egészség-engedélyek csak olvasásra szólnak** (alvás; egészségmérések; aktivitás).
- **A Google Cloud projekt „Personal” típusú.** Csak a létrehozó Google-fiók adhat engedélyt (más fióknak a
  kliens használhatatlan), nem kell Google-ellenőrzés, és az engedély nem jár le 7 naponta.
- A részletek a [security.md](security.md) fájlban vannak.

## 0. Előfeltétel: Google Health app

1. Az iPhone-on a **Google Health** appban (a korábbi Fitbit app utódjában) legyél belépve **ugyanazzal a
   Google-fiókkal**, amelyikben a két script fut.
2. Ott legyen párosítva a Fitbit Air, és látszódjanak az éjszakák.

Ha ez hiányzik, a `setupHealth()` a „not linked to Google Health” hibával áll meg.

## 1. Google Cloud projekt „Personal” módban

A laptopon, Chrome-ban (ahol be vagy lépve a Google-fiókodba):

1. Nyisd meg a Personal mód varázslóját: <https://console.cloud.google.com/auth/overview/personal>.
   Ha a konzolt először használod, előbb az országot és a feltételeket kéri.
2. A varázsló mezői (a felirat kicsit eltérhet):
   - **Personal mode project** → **Create a new project**. Alapból `personal-mode-app` nevű projekt jön létre; ez jó így.
   - **Application type** → **Desktop app**. Ez a legegyszerűbb, mert nem kér átirányítási címet.
   - A *„Use this client for an AI-powered agent”* négyzetet **hagyd üresen**.
   - Pipáld be a felhasználási feltételeket (Terms of Service) → **Continue**.
3. A végén megjelenik egy **„OAuth client created”** ablak *Client ID*-val és *Client secret*-tel.
   - Ezt a (*Desktop app*) klienst az Orbit **nem használja**; a sajátját a 4. lépésben hozod létre.
   - **Ne másold ki és ne töltsd le** (*Download JSON*), csak zárd be az ablakot. Később törölheted is
     (*Clients* → a kliens → *Delete*).
4. Jegyezd fel a **projekt számát** (*Project number*, csak számjegyekből áll; a *Project ID* nem jó).
   - Helye: a konzol jobb felső sarkában **⋮ (More) → Project settings**.

**Ha a Personal oldal nem érhető el:** régi típusú „External” projektet is lehet használni, de akkor a
*Publishing status* legyen **In production**. *Testing* állapotban a Google 7 nap után lejárttá teszi az
engedélyt, és leáll a letöltés. Ilyenkor az engedélykérésnél megjelenik a „Google hasn't verified this app”
figyelmeztetés: ez a saját scripted, az **Advanced → Go to … (unsafe)** úton mehetsz tovább.

## 2. Az API-k bekapcsolása ugyanebben a projektben

A konzol tetején a projektválasztóban `personal-mode-app` legyen. Utána **☰ menü → APIs & Services → Enable
APIs and Services** (vagy közvetlenül <https://console.cloud.google.com/apis/library>). Írd be az API nevét →
kattints a találatra → **Enable**:

| API | Ki használja |
|-----|--------------|
| **Google Health API** | Orbit Health: az alvás- és egészségadat olvasása |
| **Google Drive API** | Orbit backend: Orbit mappa és mentések (mert a háttér is ezt a projektet használja, 3. lépés) |
| **Google Sheets API** | Orbit backend: az Orbit DB táblázat |

API-kulcsot **ne** hozz létre, nincs rá szükség. OAuth kliensből csak az Orbit Health-é kell (4. lépés).

## 3. Mindkét script átkötése a projektre

Scriptenként egyszer: nyisd meg a scriptet (<https://script.google.com> → **My Projects**) → bal oldalt
**Project Settings** (fogaskerék) → **Google Cloud Platform (GCP) Project** → **Change project** → írd be a
**projektszámot** → **Set project**.

- **Orbit backend:** utána a `setup()` újbóli futtatásával engedélyezd újra.
- **Orbit Health:** Claude hozza létre clasp-pal (lásd lent), utána kösd át ugyanerre a projektszámra.

Ez egyirányú lépés: az Apps Script alapértelmezett projektjére nem lehet visszaváltani, de erre nincs is szükség.

**A kód feltöltése (Claude csinálja).** Neked csak be kell lépned a clasp-ba:
`npm --prefix v1/backend run login`. Utána Claude:

- **Orbit backend:** `npm --prefix v1/backend run push`, majd
  `npm --prefix v1/backend run redeploy -- <deploymentId> --description "…"`. Ez új verziót tesz a
  meglévő web app címe mögé, így a címed és a kapcsolódási kódod nem változik.
- **Orbit Health (első alkalommal):** egy üres mappában `clasp create-script --type standalone --title "Orbit Health"`.
  Utána a kapott `scriptId` egy `v1/backend/health/.clasp.json` fájlba kerül (`"rootDir": "."`). Ez a fájl nincs
  a repóban (`.gitignore`).
- **Orbit Health (feltöltés):** `npm --prefix v1/backend run push:health`.

A végén Claude kilépteti a clasp-ot.

## 4. OAuth kliens az Orbit Health-nek

1. Kell az Orbit Health **Script ID**-ja: Orbit Health → **Project Settings** → *IDs* → **Script ID** (másold ki).
2. A Cloud konzolban (projektválasztóban `personal-mode-app`): **Google Auth Platform → Clients**
   (<https://console.cloud.google.com/auth/clients>) → **+ Create client**.
3. Töltsd ki:
   - **Application type:** *Web application*;
   - **Name:** `Orbit Health`;
   - **Authorized JavaScript origins:** hagyd üresen;
   - **Authorized redirect URIs → Add URI:** `https://script.google.com/macros/d/<Script ID>/usercallback`
     (a `<Script ID>` helyére az 1. pontban kimásolt azonosító).
4. **Create**. A megjelenő ablakból a **Client ID** és a **Client secret** kell a 6. lépéshez.
   - A titkot csak az Orbit Health Script Properties-ébe írd be. Ne mentsd fájlba, ne küldd el senkinek.
   - Ha később elveszne vagy kiszivárogna: a kliensnél új titkot kérhetsz (*Add secret*, a régit töröld),
     vagy a klienst törölheted.

## 5. Az egészség-kulcs a háttérből

1. Nyisd meg az **Orbit backend** scriptet a szerkesztőben.
2. Fent a függvényválasztóban: **showHealthKey** → **Run**.
3. Az **Execution log** kiírja a 64 karakteres egészség-kulcsot. Ezt másold ki.
   - Ez **nem** az app kulcsa: csak egészségsort lehet vele beküldeni.
   - Ne tedd a repóba, és ne küldd el senkinek.

## 6. Az Orbit Health beállításai

1. Nyisd meg az **Orbit Health** scriptet → **Project Settings** (fogaskerék).
2. Görgess le a **Script Properties** részhez → **Add script property** (vagy *Edit script properties*).
3. Ez a négy tulajdonság kell:

| Property | Value |
|----------|-------|
| `ORBIT_BACKEND_URL` | az Orbit backend web app címe (`https://script.google.com/macros/s/…/exec`; ugyanaz, amivel az eszközeidet csatlakoztattad) |
| `ORBIT_HEALTH_KEY` | az 5. lépésben kimásolt kulcs |
| `ORBIT_GOOGLE_CLIENT_ID` | a 4. lépés *Client ID*-ja (`….apps.googleusercontent.com`) |
| `ORBIT_GOOGLE_CLIENT_SECRET` | a 4. lépés *Client secret*-je |

4. **Save script properties**.

## 7. Belépés és `setupHealth()` az Orbit Health-ben

1. **Belépés a Google Health-be:**
   1. Az Orbit Health szerkesztőben: **authorizeHealth** → **Run**. Az első futáskor az Apps Script
      engedélyt kér. **Csak ez a kettő szerepelhet:** *Connect to an external service* és *Allow this
      application to run when you are not present*.
   2. Az **Execution log** kiír egy `https://accounts.google.com/…` linket. Nyisd meg (10 percig érvényes).
   3. A Google **csak ezt a hármat** kérheti, mind **olvasás**: Google Health alvásadatok; egészségmérések
      (pulzus, HRV, SpO2, légzés, súly); tevékenység- és fitneszadatok (lépések). Mindhármat engedélyezd.
      **Ha bármi mást kér (Drive, Gmail, Google Health írás), ne engedélyezd, hanem szólj.**
   4. Egy oldal jelzi: *„Orbit Health is connected to Google Health”*. A fület bezárhatod.
2. **Import:** **setupHealth** → **Run**. Az **Execution log** végén ennek kell állnia:
   `Google Health is connected to Orbit. Imported the last 120 days: …`. A napló számokat és dátumokat ír ki,
   egészségadatot és tokent nem.

A `setupHealth()` az utolsó 120 napot tölti be (a Fitbit Air kb. 3 hónapos), és beállít egy 15 percenkénti
időzítőt (`healthPull`). Újrafuttatni bármikor biztonságos.

## 8. Ellenőrzés

- **Orbit → More → Data and sync:** a *Sleep and health (Google Health)* sor **On**, mutatja a legutóbbi
  éjszakát, és azt, mikor frissült.
- **Ma képernyő:** megjelenik a „Last night” kártya, koppintásra a Stats → Health egy éjszakás nézete nyílik.
- **Orbit DB → Health lap:** egy sor ébredési naponként, *Source* = `google-health`.

## Hogyan számol az Orbit

- **Egy sor = egy ébredési nap.** A sor dátuma a fő alvás végének napja; a d. nap szokása a d+1. napi sorral
  párosul (Stats → Health, „Habits and your sleep”).
- **Fő alvás:** amit a Google `mainSleep`-nek jelöl, különben a leghosszabb nem-szundi alvás. Ha több forrás
  ugyanazt az éjszakát jelenti, csak egy számít.
- **Szundik:** a *Naps (min)* oszlopba kerülnek, egymást átfedő szundik csak egyszer.
- **Hatékonyság:** alvással töltött perc / az alvási időszak hossza.
- **Bőrhőmérséklet:** az éjszakai érték eltérése a saját alapvonaladtól (°C).
- **Súly:** a nap utolsó mérése.
- **Frissítés:** 15 percenként az utolsó 4 nap újraolvasása, mert az óra később is szinkronizálhat, és az
  alvásfázisok feldolgozása utólag véglegesedik.
  - Ha semmi nem változott, csak egy rövid „élek” jelzés megy a háttérnek.
  - A háttér csak a változott sort írja.
- **Hiányzó mérés:** ha a Fitbit Air valamit nem mér (például SpO2), az a mező üres marad.
- **Részleges hiba:** ha egy adattípus nem olvasható, az előző értékei megmaradnak, a többi frissül
  (állapot: *health-partial*).
- **Elakadás:** ha az Orbit Health 6 óránál régebben nem jelentkezett sikeresen, az app figyelmeztet.

## Kikapcsolás

- **Letöltés leállítása:** Orbit Health → `disableHealth()`. Az időzítő törlődik, a Google Health-belépést a
  Google-nél visszavonja és a tokeneket törli, az app „Not set up”-ot mutat. A már letöltött sorok maradnak.
- **Visszakapcsolás:** Orbit Health → `authorizeHealth()` (link), majd `setupHealth()`.
- **Ha az Orbit Health scriptet törölted:** Orbit backend → `removeHealthKey()`. Ezután egészségsort senki nem
  küldhet be.
- **Kulcscsere:** Orbit backend → `resetHealthKey()`, majd az új kulcs az Orbit Health `ORBIT_HEALTH_KEY`
  tulajdonságába.
- **Teljes visszavonás:** Google-fiók → *Security* → *Your connections to third-party apps & services* →
  **Orbit Health** → hozzáférés törlése, és a Cloud konzolban az „Orbit Health” OAuth kliens törlése.
  Ez a Drive-szinkront nem érinti.

## Hibaelhárítás

Az Orbit Health hibái az **Orbit Health → Executions** nézetben látszanak. Az app a rövid hibakódot mutatja.

**Ha egy érték (például az alvás) hiányzik az Orbitból:** Orbit Health → **checkHealth** → **Run**. A napló
az utolsó 7 napról adattípusonként kiírja:
- hány adatpontot ad a Google Health, és egy adatpont mezőneveit (értéket nem);
- hány napra talál az Orbit értéket.

Semmit nem küld és nem tárol. Ha egy típusnál van adatpont, de az Orbit 0 napot olvas, a mezőnevek
megmutatják, mi változott.

A `setupHealth()` naplója is kiírja mezőnként, hány napra jött érték (*Days with a value: …*).

| Jelenség (app vagy napló) | Teendő |
|---------------------------|--------|
| `400 invalid_request`: *scopes that cannot be requested together* | Egy scriptbe Drive- és Google Health-engedély is került. A két script engedélyei a fenti táblázat szerint legyenek. |
| `not-configured` | 6. lépés: hiányzik vagy hibás valamelyik a négy Script Property közül. |
| `403 DISALLOWED_OAUTH_SCOPES` / `health-token-scope` | A Google Health-hez menő tokenben más engedély is van. `authorizeHealth()` újra, és csak a három Google Health-engedélyt engedélyezd. |
| `health-not-authorized` | Az Orbit Health még nincs belépve: 7. lépés, `authorizeHealth()`. |
| A link megnyitása után `redirect_uri_mismatch` | A 4. lépés redirect URI-ja nem pontosan `https://script.google.com/macros/d/<Script ID>/usercallback` (az Orbit Health Script ID-jával). |
| A belépési oldal: *„not all three Google Health permissions were allowed”* | A Google engedélykérésén mindhárom Google Health-pipa kell. `authorizeHealth()` újra. |
| A Google a linknél `invalid_scope`-ot vagy hozzáférési hibát ír | *Google Auth Platform → Data access* → *Add or remove scopes*: vedd fel a három `googlehealth.*.readonly` scope-ot, mást ne. |
| `backend-unauthorized` | Az egészség-kulcs nem egyezik. Orbit backend → `showHealthKey()`, és másold be újra (6. lépés). |
| `backend-unavailable` vagy `backend-bad-redirect` | Az `ORBIT_BACKEND_URL` nem a háttér web app címe (`/exec`-re végződik). Másold be újra. |
| *not linked to Google Health* (`health-not-linked`) | 0. lépés: lépj be a Google Health appba ugyanazzal a fiókkal, majd `setupHealth()` újra. |
| *Google Health API is switched off* (`health-api-disabled`) | 2. lépés: Google Health API → Enable. |
| *sign-in was revoked or has expired* (`health-auth`) | Orbit Health → `authorizeHealth()`, majd `setupHealth()`. Ha hetente visszatér: a projekt *Testing* állapotú (1. lépés vége). |
| *Google refused the request* (`health-denied`) | Ellenőrizd, hogy az Orbit Health a te projektedet használja (3. lépés). |
| *Some values could not be read* (`health-partial`) | Nem kell tenni semmit; a következő futás újrapróbálja. |
| *No news from Orbit Health for more than 6 hours* | Orbit Health → *Executions*: mi volt az utolsó hiba? Általában a `setupHealth()` újrafuttatása megoldja. |
| A szinkron `server-error`-t ad egy projektváltás után | Orbit backend → `setup()` (újraengedélyezés), és ellenőrizd, hogy be van-e kapcsolva a Drive és a Sheets API (2. lépés). |
| A „Change project” hibát ad | Az 1. lépés (a varázsló) nincs befejezve, vagy rossz számot írtál be (a *Project number* kell, nem a *Project ID*). |
| Megjelenik a „Google hasn't verified this app” képernyő | A projekt nem Personal típusú. Mehetsz tovább (*Advanced*), de a *Publishing status* legyen *In production*. |
