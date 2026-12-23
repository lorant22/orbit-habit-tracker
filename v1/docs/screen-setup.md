# iPhone képernyőidő beállítása (12. mérföldkő)

Az iPhone a képernyőidőt nem adja ki weboldalnak vagy szervernek, csak egy, a telefonon futó Shortcuts-parancsnak.
Ez a parancs minden éjjel elküldi az utolsó 3 nap app-perceit az Orbit backendnek. Egyszer kell beállítani.

> **Állapot (2026-12-22):** a lépések a telefonon még nincsenek végigpróbálva. A 2. rész **\*-gal jelölt** pontjai
> attól függnek, mit kínál a művelet a te iOS-eden; a próba után ezt a leírást pontosítjuk.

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

Neve legyen például **Orbit Screen Time**. A műveletek sorban:

1. **Repeat** – `3` times. A cikluson belül:
   1. **Adjust Date** – *Subtract* `Repeat Index` *days* from `Current Date`.
   2. **Format Date** – `Adjusted Date`, Date Format: *Custom*, Format String: `yyyy-MM-dd`.
   3. **Text** – `# ` és utána a `Formatted Date` (a kettőskereszt után egy szóköz).
   4. **Add to Variable** – a szöveget a `Log` változóhoz.
   5. **Get App & Website Activity** – nap: `Adjusted Date`\*, Device: ez az iPhone, Type: **Apps**\*.
   6. **Repeat with Each** – az előző művelet eredményére. Benne:
      - **Text** – `Name`\* ` | ` `Duration`\*. Mindkettő a belső ciklus elemének (Repeat Item) egy-egy adata: koppints a
        változóra, és válaszd ki, melyik adata kell.
      - **Add to Variable** – a szöveget a `Log` változóhoz.
2. **Combine Text** – `Log`, elválasztó: *New Lines*.
3. **Get Contents of URL** – ide az **Address**. Show More → Method: **POST**, Request Body: **JSON**, három *Text* mező:

   | Key | Text |
   |---|---|
   | `op` | `screenPush` |
   | `key` | a **Screen time key** |
   | `text` | `Combined Text` |
4. **Show Content** – a `Contents of URL`. Csak a próbához; ha minden jó, töröld.

Eltérések (\*):
- **Nincs egyedi dátum, csak *Yesterday*:** a külső Repeat elmarad, a dátum a tegnapi nap (Subtract `1` day), az időszak
  *Yesterday*. Ilyenkor egy kimaradt éjszaka nem pótlódik.
- **Nincs külön *Apps* típus:** maradhat az *Apps & Websites*. A backend a weboldalakat felismeri, a nevüket eldobja,
  és csak a perceik összegét tartja meg.
- **Nincs külön Name / Duration adat:** a Text-be maga a `Repeat Item` kerüljön. A „Notes 1h 5m” alakot is érti.

## 3. Az első futtatás

Futtasd kézzel. Az iPhone engedélyt kér a képernyőidőhöz és a `script.google.com` eléréséhez; engedélyezd (*Always Allow*).
Jó válasz: `{"ok":true,"days":3,"written":3,"skipped":0}`.

Az előzményhez írd át a Repeat számát `28`-ra, futtasd le egyszer, majd állítsd vissza `3`-ra. (Az iPhone kb. négy hetet
őriz meg részletesen.) Utána az Orbitban: Sync now → Stats → Health → **Screen time**.

## 4. Éjszakai automatizmus

Automation → **Time of Day**, `0:30`, Daily → **Run Immediately** → az *Orbit Screen Time* parancs. iOS 27-en a parancs
szerkesztőjében adj hozzá *Time of Day* indítót. A parancs (i) gombja alatt, Privacy: **Allow Running When Locked** legyen bekapcsolva.

Másnap a More → Data and sync alatt látszik, mikor jött az utolsó jelentés.

## Ha nem működik

| Amit látsz | Ok és teendő |
|---|---|
| `unauthorized` | Hibás a `key` mező, vagy közben új kulcsot készítettél. Másold be újra a kulcsot. |
| `bad-request` | Hiányzik a `text` mező, vagy nem JSON a Request Body. |
| `days: 0`, `skipped` nagy szám | A sorok alakja nem jó: a dátumsor `# 2026-12-21`, az appsor `Instagram \| 52m`. |
| `skipped` néhány | Pár sort nem értett a backend; ezeket kihagyja, nem találgat. |
| HTML-szöveg a válaszban | Nem a teljes, `/exec` végű cím van a parancsban. |
| Az Orbit szerint két napnál régebbi az utolsó jelentés | Futtasd kézzel, és nézd meg az automatizmust. Az utolsó 3 nap így pótlódik. |

## Biztonság

- **Ne oszd meg a parancsot**, mert benne van a kulcs. Ha mégis kikerült: Orbit → More → Data and sync → iPhone screen time →
  **New key**, és az új kulcs a parancsba. A régi azonnal érvénytelen.
- A kulccsal legfeljebb hamis perceket lehetne beírni az utolsó 45 napra. Olvasni, szinkronizálni vagy mást írni nem tud.
- Kikapcsolás: **Turn off** ugyanitt. Az addigi napok megmaradnak. App nélkül: `removeScreenKey()` az Apps Script szerkesztőben.
- Részletek: [security.md](security.md).
