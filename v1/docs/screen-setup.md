# iPhone képernyőidő beállítása (12. mérföldkő)

Az iPhone a képernyőidőt nem adja ki weboldalnak vagy szervernek, csak egy, a telefonon futó Shortcuts-parancsnak.
Ez a parancs minden éjjel elküldi az utolsó 3 nap app-perceit az Orbit backendnek. Egyszer kell beállítani.

> **Állapot (2026-12-23):** a backend 4 élesben van. A művelet menüi és a lista formája („Messenger (51m)”) iOS 27.0.1-en,
> képernyőkép alapján ellenőrizve. A teljes parancs
> a telefonon lefutott (3 nap, kihagyott sor nélkül).

## Mi kell hozzá

- iOS 26 vagy újabb, és bekapcsolt képernyőidő: Settings → Screen Time → **App & Website Activity**.
  Ha kikapcsolod, az iPhone az előzményt is törli.
- Az Orbit a telefonon a Drive-hoz csatlakoztatva, és a **backend 4** élesítve
  ([sync-setup.md](sync-setup.md), „Frissítés a 12. mérföldkőhöz”).

## 1. Cím és kulcs

Az iPhone-on, a telepített Orbitban: **More → Data and sync → iPhone screen time → Set up**.
Megjelenik két Copy gomb: **Address** és **Screen time key**. A parancs készítése közben váltogass a két app között.

A kulcs csak képernyőidőt tud beírni, olvasni semmit. Az app nem tárolja, a „Show address and key” bármikor újra lekéri.

## 2. A parancs (Shortcuts app → +)

Neve legyen például **Orbit Screen Time**. A műveletek sorban (az új művelet mindig a végére kerül; a ciklusba tartozókat
húzd a *Repeat* és az *End Repeat* közé):

1. **Repeat** – `3` times. A cikluson belül:
   1. **Adjust Date** – *Subtract* `Repeat Index` *days* from `Current Date`.
   2. **Format Date** – `Adjusted Date`, Date Format: *Custom*, Format String: `yyyy-MM-dd`.
   3. **Get app and website activity** – for: **Specified day**, a nap: `Adjusted Date`. Device: ez az iPhone.
      Type: *Apps*, ha van ilyen; ha nincs, maradhat az *Apps & Websites*.
   4. **Text** – két sor: az elsőben `# ` és a `Formatted Date` (a kettőskereszt után egy szóköz), a másodikban az
      `Activity` változó (az előző művelet eredménye, átállítás nélkül). Ebből lesz például:

      ```text
      # 2026-12-22
      Instagram (52m)
      Notes (14m)
      ```
2. **Text** (az *End Repeat* után) – egyetlen változó: `Repeat Results`.
3. **Get Contents of URL** – ide az **Address**. Show More → Method: **POST**, Request Body: **JSON**, három *Text* mező:

   | Key | Text |
   |---|---|
   | `op` | `screenPush` |
   | `key` | a **Screen time key** |
   | `text` | a 2. lépés szövege (`Text`) |
4. **Show Content** – a `Contents of URL`. Csak a próbához; ha minden jó, töröld.

- A 3. lépés nélkül is kipróbálható: a **Show Content** ilyenkor a 2. lépés szövegét mutassa. Három `# dátum` sort kell látnod,
  mindegyik alatt soronként egy appot és az idejét.
- A weboldalakat a backend felismeri, a nevüket eldobja, és csak a perceik összegét tartja meg.
- A listában a „Web” a főképernyőre tett webappok (pl. az Orbit) ideje, ez appnak számít.

## 3. Az első futtatás

Futtasd kézzel. Az iPhone engedélyt kér a képernyőidőhöz és a `script.google.com` eléréséhez; engedélyezd (*Always Allow*).
Jó válasz: `{"ok":true,"days":3,"written":3,"skipped":0}`.

Az előzményhez írd át a Repeat számát `28`-ra, futtasd le egyszer, majd állítsd vissza `3`-ra. (Az iPhone kb. négy hetet
őriz meg részletesen.) Utána az Orbitban: Sync now → Stats → Health: a felső „Screen time” csempe a **Screen time** kártyára ugrik.

## 4. Éjszakai automatizmus

- **iOS 27:** a parancs szerkesztőjében (Edit) **Automation** → **Time of Day**: `0:30`, naponta.
- **iOS 26:** Automation → **Time of Day**, `0:30`, Daily → **Run Immediately** → az *Orbit Screen Time* parancs.
- Mindkettőnél: a szerkesztő (i) gombja alatt, Privacy: **Allow Running When Locked** legyen bekapcsolva.

Másnap a More → Data and sync alatt látszik, mikor jött az utolsó jelentés.

## Ha nem működik

| Amit látsz | Ok és teendő |
|---|---|
| `unauthorized` | Hibás a `key` mező, vagy közben új kulcsot készítettél. Másold be újra a kulcsot. |
| `bad-request` | Hiányzik a `text` mező, vagy nem JSON a Request Body. |
| `days: 0`, `skipped` nagy szám | A sorok alakja nem jó: a dátumsor `# 2026-12-21`, az appsor `Instagram (52m)`, mindegyik külön sorban. |
| `skipped` néhány | Pár sort nem értett a backend; ezeket kihagyja, nem találgat. |
| HTML-szöveg a válaszban | Nem a teljes, `/exec` végű cím van a parancsban. |
| Az Orbit szerint két napnál régebbi az utolsó jelentés | Futtasd kézzel, és nézd meg az automatizmust. Az utolsó 3 nap így pótlódik. |

## Biztonság

- **Ne oszd meg a parancsot**, mert benne van a kulcs. Ha mégis kikerült: Orbit → More → Data and sync → iPhone screen time →
  **New key**, és az új kulcs a parancsba. A régi azonnal érvénytelen.
- A kulccsal legfeljebb hamis perceket lehetne beírni az utolsó 45 napra. Olvasni, szinkronizálni vagy mást írni nem tud.
- Kikapcsolás: **Turn off** ugyanitt. Az addigi napok megmaradnak. App nélkül: `removeScreenKey()` az Apps Script szerkesztőben.
- Részletek: [security.md](security.md).
