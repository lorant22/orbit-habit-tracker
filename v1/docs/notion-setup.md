# Teendők a Notionnel összekötve

Ez a leírás az Orbit 14. mérföldkövéhez tartozik: a Tasks fül teendői és a Notion feladatlistád ugyanazok lesznek, oda-vissza.
**Fontos dokumentum, ne töröld** (az app „Notion guide” linkje is ide mutat). Előfeltétele a működő Drive-szinkron
([sync-setup.md](sync-setup.md)) 5-ös vagy újabb háttérrel.

A Notion nélkül is használható a teendőlista; ez a beállítás nem kötelező.

```
Notion (feladatok, projektek) ⇄ „Orbit Notion” script (5 percenként)
  ⇄ teendő-kulccsal ⇄ „Orbit backend” → Orbit DB „To-dos” lap ⇄ szinkron ⇄ appok
```

**A te részed kb. 10 perc:** 1. Notion-kapcsolat, 2. a két adatbázis megosztása, 3. három érték bemásolása, 4. egy futtatás.

## Röviden a biztonságról

- **A Notion-token csak az Orbit Notion script tárolójában van.** Se az app, se az internetről elérhető Orbit backend nem látja.
  A scriptnek nincs web címe, kívülről nem hívható.
- **A token csak azt éri el, amit megosztasz vele:** a feladat- és a projekt-adatbázist. A Notion többi részét nem.
- **Az Orbit a Notionben soha nem töröl.** Új feladatot vesz fel, és a feladat mezőit módosítja; az oldalak szövegéhez nem nyúl.
- **A teendő-kulccsal csak teendőt lehet olvasni és írni.** Szokást, naplót, alvást nem.
- A tokent és a kulcsokat ne írd be a chatbe, és ne küldd el senkinek. Részletek: [security.md](security.md).

## 1. Notion-kapcsolat létrehozása

A Notion időnként átnevezi a menüit; a lényeg a félkövér adat. A fióknak a munkaterület tulajdonosának (Workspace Owner) kell lennie.

1. Nyisd meg: <https://app.notion.com/developers/connections> → **Developer connections** → **New connection**.
2. Név: `Orbit`. Authentication method: **API token**. → **Create connection**.
3. **Configuration** fül:
   - **Capabilities:** Read content, Update content, Insert content **be**. User information: **No user information**. Megjegyzés (comment) **ki**.
   - Az API tokent majd a 3. lépésben másold át. Mentened máshová nem kell, itt később is megvan.

## 2. A két adatbázis megosztása

1. Ugyanitt: **Content access** fül → **Edit access**.
2. Válaszd ki a **feladat-adatbázisodat** és a **projekt-adatbázisodat**. Mást ne.
   (Máshogy: nyisd meg az adatbázist teljes oldalként → jobb felül ••• → Connections → `Orbit`.)

## 3. A három érték

**Az Orbit Notion script létrehozása és feltöltése (Claude csinálja).** Neked csak be kell lépned a clasp-ba:

```powershell
npm --prefix v1/backend run login
```

- Első alkalommal, egy üres mappában: `clasp create-script --type standalone --title "Orbit Notion"`. A kapott `scriptId` egy
  `v1/backend/notion/.clasp.json` fájlba kerül (`"rootDir": "."`). Ez a fájl nincs a repóban.
- Feltöltés, később is: `npm --prefix v1/backend run push:notion`.

**Utána te:**

1. Nyisd meg az **Orbit backend** scriptet (<https://script.google.com>), válaszd ki felül a `showTodosKey` függvényt → **Run**.
   A napló kiírja a teendő-kulcsot.
2. Nyisd meg az **Orbit Notion** scriptet → fogaskerék (**Project Settings**) → **Script Properties** → **Add script property**, háromszor:

| Property | Value |
|----------|-------|
| `ORBIT_BACKEND_URL` | az Orbit backend web címe (`https://script.google.com/macros/s/…/exec`); ugyanaz, mint az Orbit Health-ben |
| `ORBIT_TODOS_KEY` | az előző pontban kiírt teendő-kulcs |
| `ORBIT_NOTION_TOKEN` | a Notion-kapcsolat API tokenje (Configuration fül) |

3. **Save script properties**.

## 4. Indítás

1. Az Orbit Notion szerkesztőjében (`Main`) válaszd ki a `checkNotion` függvényt → **Run**.
   - Első alkalommal a Google engedélyt kér. Pontosan ez a kettő szerepelhet:
     *Connect to an external service* és *Allow this application to run when you are not present*. **Ha többet kér, ne engedélyezd.**
   - A napló kiírja, melyik Notion-mezőt mire használja. Itt még semmi nem változik. Nézd át, hogy stimmel-e.
2. Válaszd ki a `setupNotion` függvényt → **Run**. Ez elvégzi az első szinkront, és elindítja az 5 perces időzítőt.
3. Az appban: Tasks fül. More → Data and sync alatt a „To-dos in Notion” állapota **On**.

## Mit tudni kell a működésről

- **Mi jön át:** minden nyitott feladat, és ami ezután készül el. A beállítás előtt lezárt feladatok nem.
- **Ha mindkét oldalon módosítasz:** mezőnként a későbbi szerkesztés marad. Ha az egyik helyen kipipálod, a másikon átteszed a
  határidejét, mindkettő megmarad.
- **Késés:** legfeljebb kb. 5 perc a script, plusz az app saját szinkronja (nyitáskor, változtatás után, 5 percenként).
- **Mezők:** cím, kész, határidő (időponttal), terület, időigény, kinél van, szülőfeladat, projekt. Claude jegyzete csak olvasható.
  Ami a Notionben hiányzik, az csak az Orbitban él.
- **Terület:** új területet az Orbit nem hoz létre a Notionben; vedd fel ott, és egy órán belül megjelenik az appban.
- **Törlés:** a Notionben törölt feladat legfeljebb egy óra múlva az Orbitból is eltűnik. Az Orbitban olyan teendő törölhető, ami még
  nincs a Notionben.
- **Fék:** ha a feladatok több mint fele (és legalább 11) egyszerre tűnik el, a script nem változtat semmit, és az app szól.
- **Határidő-tartomány** (kezdet és vég): az Orbit a kezdetet mutatja; ha áthelyezed, a hossza megmarad.

## Hibaelhárítás

| Üzenet az appban vagy a naplóban | Ok és teendő |
|----------------------------------|--------------|
| `not-configured` | Hiányzik vagy elírt Script Property (3. lépés). |
| `notion-auth` | A Notion nem fogadja el a tokent. Másold át újra a Configuration fülről. |
| `notion-denied` | Hiányzó jogosultság: Read, Update és Insert content kell (1. lépés). |
| `notion-no-tasks`, `notion-not-found` | A feladat-adatbázis nincs megosztva a kapcsolattal (2. lépés), vagy nincs benne jelölőnégyzet és dátum. |
| `notion-many-tasks` | Több megosztott adatbázis is feladatlistának látszik. Vegyél fel egy negyedik értéket: `ORBIT_NOTION_TASKS` = a jó adatbázis linkje. |
| `notion-many-gone` | Szokatlanul sok feladat tűnt el egyszerre. Nézd meg, hogy az adatbázis a helyén van-e, és meg van-e még osztva. |
| `notion-partial` | Néhány módosítást a Notion visszautasított; a többi rendben, a script újra próbálja. |
| `backend-unauthorized` | Rossz teendő-kulcs, vagy a háttér 5-ösnél régebbi. Futtasd újra a `showTodosKey()`-t. |
| `backend-unavailable`, `backend-bad-redirect` | Rossz `ORBIT_BACKEND_URL` (`/exec`-re végződjön). |
| *No news from Orbit Notion for more than 6 hours* | Az Orbit Notion szerkesztőjében: **Executions**. A `setupNotion()` újrafuttatása általában megoldja. |

## Kikapcsolás

- **Szünet:** `disableNotion()` az Orbit Notion scriptben. A teendők mindkét oldalon megmaradnak. Vissza: `setupNotion()`.
- **Végleg:** utána a Notionben töröld az `Orbit` kapcsolatot (a token azonnal érvénytelen), és az Orbit backendben futtasd a
  `removeTodosKey()`-t.
- **Ha a token kiszivárgott:** a Notionben a Configuration fülön készíts újat, és írd át az `ORBIT_NOTION_TOKEN`-t.
- **Ha a teendő-kulcs szivárgott ki:** `resetTodosKey()` az Orbit backendben, az új kulcs az `ORBIT_TODOS_KEY`-be.
