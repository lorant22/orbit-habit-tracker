# Google Health (Fitbit Air) beállítása

Ez a leírás az Orbit 6. mérföldkövéhez tartozik: az alvás- és egészségadatod a Fitbit Airről, a Google Health
API-n át az Orbit DB *Health* lapjára, onnan a szinkronnal a laptopodra és a telefonodra kerül.
**Fontos dokumentum, ne töröld.** Az előfeltétel a működő Drive-szinkron ([sync-setup.md](sync-setup.md)).

```
Fitbit Air → Google Health app (iPhone) → Google felhője → Google Health API
  → Orbit háttér a Google-fiókodban (2 óránként + „Fetch now”) → Orbit DB „Health” lap → szinkron → appok
```

## Röviden a biztonságról

- Az adatot a **saját Apps Script háttered** olvassa, a saját engedélyével. Az app soha nem lát Google-jelszót
  vagy -tokent. Kliens-titok, API-kulcs vagy tárolt token sem készül.
- Az egészség-engedélyek **csak olvasásra** szólnak (alvás; egészségmérések; aktivitás). A háttér az
  egészségadatodat nem tudja módosítani vagy törölni.
- A Google Cloud projekt **„Personal” típusú**. Ebben a módban csak a létrehozó Google-fiók adhat engedélyt:
  más fiókkal az engedélykérés meg sem jelenik. Nem kell Google-ellenőrzés, és az engedély nem jár le 7 naponta.
- A részletek a [security.md](security.md) fájlban vannak.

## 0. Előfeltétel: Google Health app

1. Az iPhone-on a **Google Health** appban (a korábbi Fitbit app utódja) legyél belépve **ugyanazzal a
   Google-fiókkal**, amelyikben az Orbit háttér fut.
2. Ott legyen párosítva a Fitbit Air, és látszódjanak az éjszakák.

Ha ez hiányzik, a `setupHealth()` a „not linked to Google Health” hibával áll meg.

## 1. Google Cloud projekt „Personal” módban

A laptopon, Chrome-ban (ahol be vagy lépve a Google-fiókodba):

1. Nyisd meg a Personal mód varázslóját: <https://console.cloud.google.com/auth/overview/personal>.
   Ha a konzolt először használod, előbb az országot és a feltételeket kéri.
2. A varázsló mezői (a Google leírása szerint, a felirat kicsit eltérhet):
   - **Personal mode project** → **Create a new project**. Alapból `personal-mode-app` nevű projekt jön létre; ez jó így.
   - **Application type** → **Desktop app**. Ez a legegyszerűbb, mert nem kér átirányítási címet.
   - A *„Use this client for an AI-powered agent”* négyzetet **hagyd üresen**.
   - Pipáld be a felhasználási feltételeket (Terms of Service) → **Continue**.
   - Ha a varázsló app nevet vagy support e-mailt is kér: `Orbit`, illetve a saját címed (ez csak a Google-fiókodon
     belül látszik, a repóba nem kerül).
3. A végén megjelenik egy **„OAuth client created”** ablak *Client ID*-val és *Client secret*-tel.
   - Az Orbitnak **nincs rá szüksége**: a háttér a script saját engedélyével olvas.
   - **Ne másold ki és ne töltsd le** (*Download JSON*), csak zárd be az ablakot.
   - Personal módban ezzel a klienssel úgyis csak a te fiókod adhatna engedélyt.
4. Jegyezd fel a **projekt számát** (*Project number*, csak számjegyekből áll; a *Project ID* nem jó).
   - Helye: a konzol jobb felső sarkában **⋮ (More) → Project settings**.
   - Ellenőrizd, hogy a konzol tetején a projektválasztóban ez a projekt (`personal-mode-app`) van kiválasztva.

**Ha a Personal oldal nem érhető el:** régi típusú „External” projektet is lehet használni, de akkor a
*Publishing status* legyen **In production**. *Testing* állapotban a Google 7 nap után lejárttá teszi az
engedélyt, és leáll a letöltés. Ebben az esetben az engedélykérésnél megjelenik egy „Google hasn't verified
this app” figyelmeztetés: ez a saját scripted, az **Advanced → Go to Orbit (unsafe)** úton mehetsz tovább.

## 2. A három API bekapcsolása ugyanebben a projektben

Ugyanebben a projektben (felül a projektválasztóban `personal-mode-app` legyen): **☰ menü → APIs & Services →
Enable APIs and Services** (vagy közvetlenül <https://console.cloud.google.com/apis/library>). A keresőbe írd be
az API nevét → kattints a találatra → **Enable**. Egyenként ezt a hármat:

| API | Mire kell |
|-----|-----------|
| **Google Health API** | az alvás- és egészségadat olvasása |
| **Google Drive API** | Orbit mappa és mentések (eddig is használta, de az új projektben is be kell kapcsolni) |
| **Google Sheets API** | az Orbit DB táblázat |

Ha a konzol a **Data access** oldalon a scope-ok felvételét kéri, add hozzá ezt a hármat, mást ne:
`googlehealth.sleep.readonly`, `googlehealth.health_metrics_and_measurements.readonly`,
`googlehealth.activity_and_fitness.readonly`.

További API-kulcsot vagy OAuth klienst (*Credentials → Create credentials*) **ne** hozz létre, nincs rá szükség.
(Az 1. lépés varázslója által létrehozott klienst sem használja az Orbit.)

## 3. Az Apps Script átkötése a projektre

1. Nyisd meg az Orbit háttér projektjét: <https://script.google.com> → **My Projects** → **Orbit backend**.
2. Bal oldalt **Project Settings** (fogaskerék) → **Google Cloud Platform (GCP) Project** → **Change project**.
3. Írd be az 1. lépésben feljegyzett **projektszámot** → **Set project**.

A Google dokumentációja nem írja le kifejezetten, hogy Personal típusú projekt beállítható-e itt. Ha a
**Set project** hibát ad, ne próbálkozz tovább, hanem szólj: a tartalék megoldás egy „External” projekt
*In production* állapotban (lásd az 1. lépés végét).

Ez egyirányú lépés: az Apps Script alapértelmezett projektjére nem lehet visszaváltani, de erre nincs is szükség.
A váltás után az eddigi engedély érvényét veszti. Az 5. lépésig a szinkron „server-error”-t adhat, ez várható.

## 4. Az új háttérkód feltöltése

Ezt Claude csinálja, neked csak be kell lépned:

```powershell
npm --prefix v1/backend run login
```

A böngészőben a clasp a saját engedélyeit kéri (Apps Script projektek kezelése). Utána Claude:

```powershell
npm --prefix v1/backend run push
npx --prefix v1/backend clasp update-deployment <deploymentId> --description "Orbit backend v1 + health"
```

Az `update-deployment` új verziót tesz a meglévő web app címe mögé, így a címed és a kapcsolódási kódod nem változik.

## 5. `setupHealth()` futtatása

1. Az Apps Script szerkesztőben fent a függvényválasztóban: **setupHealth** → **Run**.
2. **Review permissions** → válaszd a fiókodat.
3. **Csak ezek az engedélyek szerepelhetnek** (a pontos szöveg kicsit eltérhet):
   - *See, edit, create and delete only the specific Google Drive files you use with this app*
   - *Allow this application to run when you are not present*
   - *Connect to an external service*
   - Google Health, **olvasás**: alvásadat; egészségmérések (pulzus, HRV, SpO2, légzés, súly);
     aktivitás és edzés (lépések).

   **Ha ennél többet kér** (például Gmail, az összes Drive-fájl, az összes táblázat, Google Health *írás*),
   **ne engedélyezd**, hanem szólj.
4. Az **Execution log** végén ennek kell állnia: `Google Health is connected. Imported the last 120 days: …`.
   Számokat és dátumokat ír ki, egészségadatot nem.

A `setupHealth()` az utolsó 120 napot tölti be (a Fitbit Air kb. 3 hónapos), és beállít egy 2 óránkénti
időzítőt (`healthPull`). Újrafuttatni bármikor biztonságos.

## 6. Ellenőrzés

- **Orbit → More → Data and sync:** a *Sleep and health (Google Health)* sor **On**, és mutatja a legutóbbi
  éjszakát. A **Fetch now** azonnal lekérdez (5 percen belül másodszor nem).
- **Ma képernyő:** megjelenik a „Last night” kártya, koppintásra az Insights nyílik.
- **Orbit DB → Health lap:** egy sor ébredési naponként, *Source* = `google-health`.

Végül lépj ki a clasp-ból: `npx --prefix v1/backend clasp logout`.

## Hogyan számol az Orbit

- **Egy sor = egy ébredési nap.** A sor dátuma a fő alvás végének napja; a d. nap szokása a d+1. napi sorral
  párosul (Insights, „Habits and your sleep”).
- **Fő alvás:** amit a Google `mainSleep`-nek jelöl, különben a leghosszabb nem-szundi alvás. Ha több forrás
  ugyanazt az éjszakát jelenti, csak egy számít.
- **Szundik:** a *Naps (min)* oszlopba kerülnek, egymást átfedő szundik csak egyszer.
- **Hatékonyság:** alvással töltött perc / az alvási időszak hossza.
- **Bőrhőmérséklet:** az éjszakai érték eltérése a saját alapvonaladtól (°C).
- **Súly:** a nap utolsó mérése.
- **Frissítés:** 2 óránként az utolsó 4 nap újraolvasása, mert az óra később is szinkronizálhat, és az
  alvásfázisok feldolgozása utólag véglegesedik. Csak a változott sor íródik.
- **Hiányzó mérés:** ha a Fitbit Air valamit nem mér (például SpO2), az a mező üres marad.
- **Részleges hiba:** ha egy adattípus nem olvasható, az előző értékei megmaradnak, a többi frissül
  (állapot: *health-partial*).

## Kikapcsolás

- **Letöltés leállítása:** Apps Script → `disableHealth()`. Az időzítő törlődik, a már letöltött sorok maradnak.
- **Visszakapcsolás:** `setupHealth()`.
- **Teljes visszavonás:** Google-fiók → *Security* → *Your connections to third-party apps & services* →
  **Orbit backend** → hozzáférés törlése. Figyelem: ez a Drive-szinkront is leállítja, utána a `setup()` és a
  `setupHealth()` újra engedélyt kér.

## Hibaelhárítás

| Jelenség (app vagy napló) | Teendő |
|---------------------------|--------|
| *not linked to Google Health* (`health-not-linked`) | 0. lépés: lépj be a Google Health appba ugyanazzal a fiókkal, majd `setupHealth()` újra. |
| *Google Health API is switched off* (`health-api-disabled`) | 2. lépés: Google Health API → Enable (a 3. lépésben beállított projektben). |
| *lost its Google Health permission* (`health-auth`) | `setupHealth()` újra, és engedélyezd a kért hozzáférést. Ha hetente visszatér: a projekt *Testing* állapotú (1. lépés vége). |
| *Google refused the request* (`health-denied`) | Ellenőrizd, hogy a script a te projektedet használja (3. lépés), és be van-e kapcsolva a Google Health API. |
| A szinkron `server-error`-t ad a projektváltás után | Futtasd a `setupHealth()`-t (újraengedélyezés), és ellenőrizd, hogy a Drive és a Sheets API is be van-e kapcsolva (2. lépés). |
| *Some values could not be read* (`health-partial`) | Nem kell tenni semmit; a következő futás újrapróbálja. Tartós hibánál az Apps Script **Executions** nézete mutatja, melyik típus hibázik. |
| A „Change project” hibát ad | Az 1. lépés (a varázsló) nincs befejezve, vagy rossz számot írtál be (a *Project number* kell, nem a *Project ID*). |
| Megjelenik a „Google hasn't verified this app” képernyő | A projekt nem Personal típusú. Mehetsz tovább (Advanced), de a *Publishing status* legyen *In production*. |
