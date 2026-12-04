import test from "node:test";
import assert from "node:assert/strict";
import ExcelJS from "exceljs";
import {
  newProject,
  normalizeProject,
  totals,
  occupancy,
  snapPoint,
} from "../lib/model.mjs";
import { detectRooms, assignRoom } from "../lib/rooms.mjs";
import {
  FIELDS,
  HEADERS,
  applyImport,
  previewImport,
  projectWorkbookRows,
} from "../lib/import-model.mjs";
import { makeWorkbook, readWorkbook } from "../lib/spreadsheet.mjs";
import { symbolGeometry } from "../lib/symbols.mjs";

function project() {
  const p = newProject(),
    f = p.floors[0];
  f.plan = { page: 1, width: 1000, height: 700 };
  f.rooms = [
    {
      id: "room",
      number: "035",
      name: "Büro",
      x: 30,
      y: 30,
      bounds: { x1: 10, x2: 60, y1: 10, y2: 70 },
    },
  ];
  f.channels = [
    { id: "bk", x1: 10, y1: 15, x2: 60, y2: 15, roomId: "room", side: 1 },
  ];
  return p;
}
const row = (extra = {}) => ({
  Etage: "EG",
  PDF_Seite: 1,
  Raumnummer: "035",
  Raumname: "Büro",
  ...extra,
});

test("all installation types and mounts survive an Excel round trip", async () => {
  const input = row(
    Object.fromEntries(FIELDS.map(([h], i) => [h, (i % 3) + 1])),
  );
  const parsed = await readWorkbook(await makeWorkbook([input]));
  assert.deepEqual(parsed.errors, []);
  let p = applyImport(parsed.rows, project());
  const out = projectWorkbookRows(p)[0];
  for (const [field] of FIELDS) assert.equal(out[field], input[field], field);
  const before = totals(p.floors[0].markers);
  p = applyImport(parsed.rows, p);
  assert.deepEqual(totals(p.floors[0].markers), before);
  assert.ok(p.floors[0].markers.every((m) => m.placementReview));
});
test("five network ports become two double and one single outlet; Schuko and simplex are separate", () => {
  const p = applyImport(
      [
        row({
          RJ45_BK: 5,
          Schuko_BK: 12,
          Schuko_Decke: 3,
          ZUKO_mit_Dose: 1,
          ZUKO_ohne_Dose: 1,
          Video: 2,
        }),
      ],
      project(),
    ),
    f = p.floors[0];
  assert.deepEqual(
    f.markers.filter((m) => m.kind === "data").map((m) => m.ports),
    [2, 2, 1],
  );
  const t = totals(f.markers);
  assert.equal(t.ports, 5);
  assert.equal(t.schuko, 15);
  assert.equal(t.simplex, 4);
  assert.equal(t.duplex, 3);
  assert.ok(
    f.markers
      .filter((m) => m.kind === "data")
      .every((m) => m.channelId === "bk"),
  );
  assert.equal(occupancy(p).filter((r) => r.mount === "ceiling")[0].schuko, 3);
});
test("import is atomic, preserves manual points and refuses unknown rooms or overcrowding", () => {
  const p = project();
  p.floors[0].markers.push({
    id: "manual",
    kind: "schuko",
    mount: "wall",
    quantity: 1,
    x: 80,
    y: 80,
    roomId: "room",
  });
  const result = applyImport([row({ RJ45_BK: 4 })], p);
  assert.equal(result.floors[0].markers[0].id, "manual");
  assert.equal(p.floors[0].markers.length, 1);
  assert.ok(previewImport([row({ PDF_Seite: 2 })], p)[0].error);
  assert.throws(() => applyImport([row({ Raumnummer: "999" })], p));
  p.floors[0].rooms[0].bounds = { x1: 10, x2: 11, y1: 10, y2: 11 };
  p.floors[0].channels = [];
  assert.throws(
    () => applyImport([row({ RJ45_Wand: 50 })], p),
    /zu wenig Platz/,
  );
  assert.equal(p.floors[0].markers.length, 1);
});
test("spreadsheet rejects formulas, duplicate rooms, renamed columns and numeric room IDs", async () => {
  for (const [mutate, message] of [
    [
      (w) =>
        (w.getWorksheet("Belegung").getCell("E2").value = { formula: "1+1" }),
      /Formeln/,
    ],
    [(w) => (w.getWorksheet("Belegung").getCell("C2").value = 35), /als Text/],
    [
      (w) =>
        w.getWorksheet("Belegung").addRow(HEADERS.map((h) => row()[h] ?? "")),
      /mehrfach/,
    ],
  ]) {
    const w = new ExcelJS.Workbook();
    await w.xlsx.load(await makeWorkbook([row()]));
    mutate(w);
    const parsed = await readWorkbook(await w.xlsx.writeBuffer());
    assert.match(parsed.errors[0].message, message);
  }
  const w = new ExcelJS.Workbook();
  await w.xlsx.load(await makeWorkbook());
  w.getWorksheet("Belegung").getCell("A1").value = "Floor";
  await assert.rejects(readWorkbook(await w.xlsx.writeBuffer()), /Spalten/);
});
test("room recognition excludes dimensions and room assignments distinguish region / suggestion / ambiguity", () => {
  const items = [
    { text: "035", x: 100, y: 150, width: 20, height: 10 },
    { text: "Büro", x: 100, y: 163, width: 30, height: 10 },
    { text: "12,30 m²", x: 100, y: 177, width: 40, height: 10 },
    { text: "200", x: 500, y: 40, width: 20, height: 10 },
  ];
  const rooms = detectRooms(items, 1000, 700);
  assert.equal(rooms.length, 1);
  assert.equal(rooms[0].number, "035");
  assert.equal(
    assignRoom({ x: 12, y: 23 }, rooms, { width: 1000, height: 700 })
      .roomSource,
    "suggested",
  );
  const r = { ...rooms[0], bounds: { x1: 5, x2: 25, y1: 15, y2: 35 } };
  assert.equal(assignRoom({ x: 12, y: 23 }, [r]).roomSource, "region");
  assert.equal(
    assignRoom({ x: 12, y: 23 }, [r, { ...r, id: "another" }]).roomId,
    null,
  );
  assert.equal(assignRoom({ x: 95, y: 95 }, rooms).roomId, null);
});
test("legacy totals survive repeated persistence and channels rotate symbols in physical coordinates", () => {
  const p = normalizeProject({
    floors: [
      {
        id: "old",
        name: "EG",
        markers: [{ type: "decke", ports: 5, x: 30, y: 30 }],
      },
    ],
  });
  assert.equal(totals(p.floors[0].markers).ports, 5);
  assert.equal(totals(p.floors[0].markers).duplex, 3);
  assert.equal(totals(normalizeProject(p).floors[0].markers).duplex, 3);
  const f = project().floors[0];
  f.channels[0] = { id: "bk", x1: 10, y1: 10, x2: 10, y2: 70, side: 1 };
  const a = snapPoint({ x: 10, y: 30 }, f, null, 1);
  f.markers = [{ ...a, id: "a" }];
  const b = snapPoint({ x: 10, y: 30 }, f, null, 1);
  assert.notEqual(a.y, b.y);
  const g = symbolGeometry({ ...a, kind: "schuko", quantity: 3 }, f, 1);
  assert.equal(g.lines[0][0].x, 100);
  assert.ok(g.lines[0][1].x < 100);
  assert.equal(g.texts[0].text, "3");
});
