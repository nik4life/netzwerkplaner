import ExcelJS from "exceljs";
import { floorKey, roomKey } from "./model.mjs";

import { SCHEMA, FIELDS, HEADERS } from "./import-model.mjs";
export { projectWorkbookRows } from "./import-model.mjs";
function styleSheet(ws) {
  ws.views = [{ state: "frozen", ySplit: 1 }];
  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: HEADERS.length },
  };
  ws.columns = HEADERS.map((key, i) => ({
    key,
    width:
      i === 0
        ? 16
        : i === 1
          ? 12
          : i === 2
            ? 16
            : i === 3
              ? 27
              : i === HEADERS.length - 1
                ? 44
                : 24,
  }));
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF163752" },
  };
  ws.getRow(1).height = 29;
  ws.getColumn(3).numFmt = "@";
  for (let r = 2; r <= 501; r++) {
    ws.getCell(r, 2).dataValidation = {
      type: "whole",
      operator: "between",
      formulae: [1, 500],
      allowBlank: true,
      showErrorMessage: true,
      error: "Eine ganze Seitenzahl ab 1 eingeben.",
    };
    for (let c = 5; c < HEADERS.length; c++)
      ws.getCell(r, c).dataValidation = {
        type: "whole",
        operator: "between",
        formulae: [0, 500],
        allowBlank: true,
        showErrorMessage: true,
        error: "Eine ganze Anzahl zwischen 0 und 500 eingeben.",
      };
  }
}
export async function makeWorkbook(rows = []) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Netzwerkplaner";
  const info = wb.addWorksheet("Anleitung");
  const instructions = [
    ["Netzwerkplaner – feste Importvorlage"],
    ["Schema", SCHEMA],
    [
      "So geht es",
      "PDF pro Etage hochladen, passende PDF-Seite wählen, Räume erkennen oder als Bereich markieren.",
    ],
    [
      "Belegung",
      "Eine Zeile pro Etage, PDF-Seite und Raum. Spaltennamen und Schema bitte unverändert lassen.",
    ],
    [
      "Raumnummer",
      "Als Text eingeben, z. B. 035, -107 oder 020a. Führende Nullen bleiben erhalten.",
    ],
    [
      "RJ45-Spalten",
      "Anzahl BUCHSEN / Anschlüsse, nicht Anzahl Dosen: 5 = 2 Doppeldosen + 1 Einfachdose.",
    ],
    [
      "Schuko-Spalten",
      "Anzahl einzelner Schuko-Steckdosen, nicht Rahmen. Im Plan als beschriftete Gruppe dargestellt.",
    ],
    [
      "Systemleitungen",
      "ZUKO, Intercom und Video zählen jeweils einzelne Simplex-Cat-Leitungen.",
    ],
    [
      "Montage Systemleitungen",
      "Import zunächst als Wandmontage; anschließend bei Bedarf im Plan ändern.",
    ],
    [
      "Platzierung",
      "Der Import erzeugt prüfbare Vorschläge. BK-Anschlüsse nutzen einen dem Raum zugeordneten Kanal.",
    ],
    [
      "Erneuter Import",
      "Ersetzt frühere Excel-Punkte derselben Räume. Manuell gezeichnete Punkte bleiben erhalten.",
    ],
    [
      "Beispiele",
      "Nur das Blatt Belegung wird importiert. Das Blatt Beispiele dient ausschließlich zur Erklärung.",
    ],
    [
      "Grenzen",
      "Maximal 500 Räume und 500 je Mengenfeld; maximal 10000 Installationspunkte im Projekt. Keine Formeln.",
    ],
  ];
  info.addRows(instructions);
  info.columns = [{ width: 26 }, { width: 115 }];
  info.getRow(1).font = { bold: true, size: 16 };
  info.eachRow((r) => {
    r.getCell(2).alignment = { wrapText: true, vertical: "top" };
    r.height = 32;
  });
  const ws = wb.addWorksheet("Belegung");
  ws.addRow(HEADERS);
  for (const row of rows) ws.addRow(HEADERS.map((h) => row[h] ?? ""));
  styleSheet(ws);
  const examples = wb.addWorksheet("Beispiele");
  examples.addRow(HEADERS);
  for (const row of [
    {
      Etage: "EG",
      PDF_Seite: 1,
      Raumnummer: "035",
      Raumname: "Büro",
      RJ45_BK: 6,
      Schuko_BK: 10,
      Hinweis: "6 Buchsen = 3 Doppeldosen",
    },
    {
      Etage: "OG",
      PDF_Seite: 1,
      Raumnummer: "117",
      Raumname: "Seminarraum",
      RJ45_BK: 10,
      RJ45_Decke: 6,
      Schuko_BK: 12,
      Schuko_Decke: 3,
      Hinweis: "5 BK-Doppeldosen, 3 Decken-Doppeldosen, 12 + 3 Schuko",
    },
  ])
    examples.addRow(HEADERS.map((h) => row[h] ?? ""));
  styleSheet(examples);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
function cellValue(cell) {
  const v = cell.value;
  if (v && typeof v === "object") {
    if ("formula" in v || "sharedFormula" in v)
      throw new Error(
        "Formeln sind nicht erlaubt. Bitte feste Werte verwenden.",
      );
    if (v.richText) return v.richText.map((t) => t.text).join("");
    throw new Error("Nur Text oder Zahlen sind erlaubt.");
  }
  return v ?? "";
}
export async function readWorkbook(buffer) {
  if (buffer.byteLength > 8 * 1024 * 1024)
    throw new Error("Die Excel-Datei darf höchstens 8 MB groß sein.");
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  if (wb.getWorksheet("Anleitung")?.getCell("B2").text !== SCHEMA)
    throw new Error(
      "Unbekanntes Excel-Schema. Bitte die Muster-Excel aus dieser Anwendung verwenden.",
    );
  const ws = wb.getWorksheet("Belegung");
  if (!ws) throw new Error("Das Blatt Belegung fehlt.");
  if (
    HEADERS.some((h, i) => ws.getCell(1, i + 1).text !== h) ||
    ws.getRow(1).cellCount > HEADERS.length
  )
    throw new Error("Die Spalten entsprechen nicht der Muster-Excel.");
  if (ws.rowCount > 10000) throw new Error("Die Tabelle ist zu groß.");
  const rows = [],
    errors = [],
    keys = new Set();
  ws.eachRow((row, number) => {
    if (number === 1) return;
    try {
      const values = HEADERS.map((_, i) => cellValue(row.getCell(i + 1)));
      if (values.every((v) => v === "" || v === null)) return;
      const r = Object.fromEntries(HEADERS.map((h, i) => [h, values[i]]));
      r.line = number;
      r.Etage = String(r.Etage).trim();
      r.Raumnummer = String(r.Raumnummer).trim();
      r.Raumname = String(r.Raumname).trim();
      if (!r.Etage || !r.Raumnummer)
        throw new Error("Etage und Raumnummer sind Pflichtfelder.");
      if (typeof values[2] === "number")
        throw new Error(
          "Raumnummer als Text eingeben, damit führende Nullen erhalten bleiben.",
        );
      r.PDF_Seite = Number(r.PDF_Seite || 1);
      if (
        !Number.isInteger(r.PDF_Seite) ||
        r.PDF_Seite < 1 ||
        r.PDF_Seite > 500
      )
        throw new Error(
          "PDF_Seite muss eine ganze Zahl zwischen 1 und 500 sein.",
        );
      for (const [h] of FIELDS) {
        const n = Number(r[h] || 0);
        if (!Number.isInteger(n) || n < 0 || n > 500)
          throw new Error(`${h}: ganze Zahl zwischen 0 und 500 erforderlich.`);
        r[h] = n;
      }
      const key = `${floorKey(r.Etage)}/${r.PDF_Seite}/${roomKey(r.Raumnummer)}`;
      if (keys.has(key))
        throw new Error(
          "Dieser Raum ist auf derselben Etage und Seite mehrfach enthalten.",
        );
      keys.add(key);
      rows.push(r);
    } catch (error) {
      errors.push({ line: number, message: error.message });
    }
  });
  if (rows.length > 500)
    errors.push({ line: 0, message: "Höchstens 500 Raumzeilen sind erlaubt." });
  if (!rows.length && !errors.length)
    errors.push({
      line: 0,
      message: "Das Blatt Belegung enthält noch keine Raumzeilen.",
    });
  return { rows, errors };
}
