# Netzwerkplaner

PDF-Grundrisse mit Netzwerkdosen, Schuko-Steckdosen, ZUKO, Schneider Intercom und Video/Kamera planen. Zwei getrennte Arbeitsabläufe verwenden dasselbe Projekt und denselben automatisch aktualisierten Belegungsplan.

## 1. Im Plan zeichnen

1. Etage anlegen, PDF hochladen und die passende Seite auswählen. Für weitere Seiten desselben PDFs **PDF wiederverwenden** wählen.
2. Erkannte Raumnummern unter **Räume → Prüfen** kontrollieren. Mit dem Werkzeug **Raum** und zwei gegenüberliegenden Ecken einen Raum eindeutig abgrenzen. Eine bereits erkannte Nummer erhält dadurch genauere Grenzen.
3. Unter **Kanal** die Brüstungskanäle mit Start- und Endpunkt nachzeichnen. Dem Kanal einen Raum zuordnen und bei Bedarf **Symbolseite wechseln**.
4. Installation, Montage und Anzahl auswählen; im Plan setzen und mit Ziehen verschieben. Symbole in Kanalnähe rasten ein und drehen sich mit dem Kanal. Die Mengen stehen neben den Zeichen.
5. Eine Installation auswählen, um Raum, Menge, Montage, Drehung oder Notiz zu bearbeiten. Vorgeschlagene Zuordnungen mit **Raum und Position bestätigen** übernehmen.

Der PDF-Text wird lokal im Browser nach Raumnummern mit benachbarter Raumbezeichnung durchsucht. Eine Zuordnung über die Nähe zum Raumtext bleibt als Vorschlag gekennzeichnet. Eindeutige manuell markierte Raumflächen haben Vorrang. Scans und Bildpläne benötigen manuell markierte Räume; es gibt keinen OCR-Dienst und keine automatische Wand- oder Fenstererkennung. Brüstungskanäle werden ebenfalls vom Benutzer festgelegt.

## 2. Mit Excel planen

1. **Mit Excel planen** wählen und die **Muster-Excel herunterladen**.
2. Nur das Blatt **Belegung** ausfüllen. Das Blatt **Beispiele** wird nicht importiert. Schema und Spaltenüberschriften unverändert lassen.
3. PDFs, Etagen und Räume vorbereiten. Etagenname, PDF-Seite und Raumnummer müssen eindeutig zusammenpassen.
4. Excel hochladen, die Zuordnungsvorschau prüfen und **Belegung als Vorschlag einzeichnen** wählen.
5. Positionen prüfen und anpassen. BK-Anschlüsse werden an einem dem Raum zugeordneten Kanal verteilt. Ohne Kanal erscheinen sie als frei platzierte Vorschläge innerhalb des Raumbereichs. Bei Platzmangel wird der gesamte Import abgebrochen, ohne das Projekt zu verändern.

Ein erneuter Import ersetzt nur frühere Excel-Punkte der enthaltenen Räume. Manuell gezeichnete Punkte und nicht enthaltene Räume bleiben erhalten. Nullwerte entfernen damit frühere Importpunkte der jeweiligen Installation; eine ausgelassene Raumzeile löscht nichts.

### Festes Excel-Schema

Die Vorlage trägt die Kennung `netzwerkplaner-belegung-v1` im Blatt Anleitung, Zelle B2. Jede Zeile beschreibt einen Raum.

| Spalte | Inhalt |
| --- | --- |
| Etage | Etagenname wie im Projekt, z. B. EG oder OG |
| PDF_Seite | Seitenzahl ab 1, leer entspricht 1 |
| Raumnummer | **Text**, z. B. `035`, `-107`, `020a`; führende Nullen erhalten |
| Raumname | Freie Beschreibung |
| RJ45_BK / RJ45_Wand / RJ45_Decke | Einzelne Netzwerkbuchsen, keine Dosenanzahl |
| Patchfeld_Ports | Allgemeine Netzwerkanschlüsse am Patchfeld |
| Schuko_BK / Schuko_Wand / Schuko_Decke | Einzelne Steckdosen, keine Rahmenanzahl |
| ZUKO_mit_Dose / ZUKO_ohne_Dose | Je eine Simplex-Cat-Leitung, zunächst Wandmontage |
| Schneider_Intercom / Video | Je eine Simplex-Cat-Leitung zum Gerät, zunächst Wandmontage |
| Weitere Montagespalten | `_BK`, `_Decke`, `_Sonstige` für Systeme und Patchfeld, `_Sonstige` für RJ45 und Schuko |
| Hinweis | Freier Text für die importierten Installationen |

Leere Mengenfelder zählen als 0. Es gelten ganze Zahlen zwischen 0 und 500, höchstens 500 Raumzeilen und 10000 Installationspunkte im Projekt. Formeln, doppelte Raumzeilen, geänderte Spalten und numerisch gespeicherte Raumnummern werden mit Zeilennummer beanstandet.

Beispiel: `RJ45_BK = 5` erzeugt zwei Doppeldosen und eine Einfachdose. `RJ45_BK = 10`, `RJ45_Decke = 6`, `Schuko_BK = 12`, `Schuko_Decke = 3` erzeugen fünf BK-Doppeldosen, drei Decken-Doppeldosen, zwölf BK-Schuko und drei Decken-Schuko. Die feste Vorlage enthält dieses Seminarraum-Beispiel.

**Belegung Excel** exportiert dieselben Mengen- und Montagespalten und kann wieder importiert werden. Der Excel-Export setzt eine Raumzuordnung für alle Punkte voraus. Excel überträgt Mengen je Raum; einzelne Koordinaten, Gruppenaufteilung, Bestätigungen und Punktnotizen werden mit der Projektdatei gesichert.

## Zeichen und Zählweise

- Netzwerkdose: Telekommunikations-Grundzeichen mit Buchsenzahl. Doppel- oder Einfachdose; allgemeine Netzwerkleitungen werden als Duplex gezählt. Bei der Einfachdose bleibt eine Cat-Leitung des Duplex-Kabels als Reserve.
- Schuko: Steckdosen-Grundzeichen mit Schutzkontakt und Anzahl einzelner Steckdosen. Mehrere Schuko können als eine beschriftete Gruppe erscheinen.
- ZUKO mit Dose: Telekommunikationsdose mit `ZUKO`, eine Buchse je Simplex-Leitung.
- ZUKO ohne Dose, Intercom und Kamera: Kabelende mit `ZUKO`, `IC` bzw. `KAM`. Diese Funktionskennzeichnungen beschreiben die Cat-Anschlüsse, keine herstellerspezifischen Gerätesymbole.
- Patchfeld: `PF` mit Portzahl, ohne Raumdosen.
- `D` kennzeichnet Deckenmontage. Montageort und Installationstyp sind unabhängig voneinander.

Die selbst gezeichneten Vektor-Grundzeichen orientieren sich an IEC 60617 **S00460** (Steckdose mit Schutzkontakt) und **S00465** (Telekommunikationsdose). Referenzen: [IEC-Symbolverzeichnis](https://webstore.iec.ch/en/iec_catalog/product/preview/?id=L3B1Yi9wZGYvcHJldmlldy9pbmZvX2llYzYwNjE3e2VkMS4wfWIucGRm), [Übersicht der tschechischen Normungsagentur, Seite 100](https://www.agenturacas.gov.cz/wp-content/uploads/Graficke-znacky-na-schematech.pdf#page=100). Ergänzte Mengen, Funktionskürzel und Montageangaben werden in der PDF-Legende erläutert. Browser und PDF verwenden dieselbe Symbolgeometrie.

## Ausgabe und Speicherung

- **Plan + Belegung PDF:** gewählte Planseite jeder Etage, anschließend separate Legende und mehrseitiger Belegungsplan. Quell-PDFs bleiben unverändert; Zuschnitt und Seitendrehung werden berücksichtigt. Die Legende verdeckt den Grundriss nicht.
- **Belegung Excel / CSV:** Mengen nach Raum, Installation und Montage. Nicht zugeordnete bzw. noch ungeprüfte Punkte sind in der Oberfläche, CSV und PDF erkennbar.
- **Projektdatei:** Räume, Punkte, Kanäle, Koordinaten und Verweise auf Originalpläne als JSON speichern/öffnen. Zusätzlich automatische lokale Speicherung im Browser. Alte v1-Projekte werden übernommen.
- Originalpläne liegen im Serververzeichnis `data/uploads`, mit `NETZWERKPLANER_DATA_DIR` umstellbar. **Für ein vollständiges Backup sowohl Projektdatei als auch Server-Datenverzeichnis sichern.** Ein JSON-Export enthält nicht die PDF-Dateien.

PDF, PNG und JPG bis 40 MB werden unterstützt. Bei PDF-Dateien sind bis zu 500 Seiten auswählbar. XLSX-Dateien dürfen höchstens 8 MB groß sein. Der Server benötigt ein dauerhaft beschreibbares Datenverzeichnis. Wie die bisherige Anwendung hat diese Version keine Benutzeranmeldung; ein öffentlich erreichbarer Betrieb benötigt vorgeschaltete Zugriffskontrolle.

## Lokal starten

Node.js 24 und pnpm 11.25.0:

```sh
npm install -g pnpm@11.25.0
pnpm install --frozen-lockfile
pnpm dev
```

Dann `http://localhost:3000` öffnen. Der PDF.js-Worker wird durch `predev` bzw. `prebuild` automatisch ins öffentliche Verzeichnis kopiert.

```sh
pnpm test
pnpm build
pnpm start
```

Unter Windows verwendet der Build `next start`, da Standalone-Bundles mit pnpm zusätzliche Symlink-Berechtigungen benötigen können. Linux und Docker erzeugen ein Standalone-Bundle. `sharp`-Installationsskripte sind ausdrücklich deaktiviert; Pläne werden mit PDF.js bzw. normalen Bild-Elementen angezeigt.

```sh
docker compose up -d --build
```

Docker stellt die Anwendung unter `http://localhost:3210` bereit und bewahrt Uploads im Volume `netzwerkplaner_data` auf.

## Tests

`pnpm test` prüft Mengen, Migration, Excel-Rundlauf für sämtliche Montagearten, Fehlerfälle, Raumzuordnung, Kanalanker und mehrseitige/gedrehte PDF-Exporte.

Für den Browsertest einen Server auf Port 3211 starten und anschließend ausführen:

```sh
pnpm dev --port 3211
# In einem zweiten Terminal:
pnpm exec playwright install chromium
pnpm test:browser
```

Unter Windows verwendet der Test das vorhandene Microsoft Edge. Über `PLAYWRIGHT_EXECUTABLE_PATH` lässt sich ein anderer Chromium-Pfad angeben; `TEST_BASE_URL` überschreibt die Serveradresse. Der Test erzeugt ausschließlich synthetische Pläne und prüft beide Modi, automatische Raumerkennung, Zeichnen, Kanalanker, Verschieben, Speicherung, Excel-Import/-Export und PDF-Ausgabe. Screenshots und PDFs landen im ignorierten Verzeichnis `test-results`.

`pnpm format:check` prüft die Quellcodeformatierung.
