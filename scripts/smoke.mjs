import { chromium } from "playwright";
import assert from "node:assert/strict";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import ExcelJS from "exceljs";
import { HEADERS } from "../lib/import-model.mjs";
import { readWorkbook } from "../lib/spreadsheet.mjs";
import { totals, occupancy } from "../lib/model.mjs";

const baseURL = process.env.TEST_BASE_URL || "http://localhost:3211";
for (let attempt = 0; ; attempt++) {
  try {
    const response = await fetch(baseURL, {
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    break;
  } catch (error) {
    if (attempt >= 30) throw error;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}
await mkdir("test-results", { recursive: true });
const source = await PDFDocument.create(),
  font = await source.embedFont(StandardFonts.Helvetica);
const page = source.addPage([900, 650]);
page.drawText("DEMO - INSTALLATIONSPLAN", { x: 40, y: 600, size: 20, font });
for (const [x, number, name] of [
  [70, "035", "Buero"],
  [480, "117", "Seminarraum"],
]) {
  page.drawRectangle({
    x,
    y: 80,
    width: 350,
    height: 450,
    borderColor: rgb(0.25, 0.3, 0.35),
    borderWidth: 2,
  });
  page.drawText(number, { x: x + 50, y: 450, size: 12, font });
  page.drawText(name, { x: x + 50, y: 433, size: 12, font });
  page.drawText("28,50 m2", { x: x + 50, y: 416, size: 10, font });
}
const pdf = Buffer.from(await source.save());
const browser = await chromium.launch({
  headless: true,
  ...(process.env.PLAYWRIGHT_EXECUTABLE_PATH
    ? { executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH }
    : process.platform === "win32"
      ? { channel: "msedge" }
      : {}),
});
const context = await browser.newContext({
  viewport: { width: 1600, height: 1100 },
  acceptDownloads: true,
});
const ui = await context.newPage(),
  errors = [];
ui.on("pageerror", (e) => errors.push(e.message));
ui.on("dialog", (d) => d.accept());
const state = () =>
  ui.evaluate(() =>
    JSON.parse(localStorage.getItem("netzwerkplaner-project-v2")),
  );
async function click(x, y) {
  const b = await ui.locator(".plan-content").boundingBox();
  await ui.mouse.click(b.x + (b.width * x) / 100, b.y + (b.height * y) / 100);
}
async function download(button, name) {
  const promise = ui.waitForEvent("download");
  await button.click();
  const d = await promise;
  await d.saveAs(`test-results/${name}`);
  return readFile(`test-results/${name}`);
}
try {
  await ui.goto(baseURL);
  await ui.getByLabel("Projektname").fill("Demo Installationen");
  await ui.locator(".empty-plan input").setInputFiles({
    name: "Demo.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await ui.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem("netzwerkplaner-project-v2"))?.floors[0]
        ?.rooms.length === 2,
  );
  assert.deepEqual(
    (await state()).floors[0].rooms.map((r) => r.number).sort(),
    ["035", "117"],
  );
  // Define reliable regions, then place and snap markers with the real pointer handlers.
  await ui.getByRole("button", { name: "Raum", exact: true }).click();
  for (const [number, x1, x2] of [
    ["035", 8, 46],
    ["117", 54, 92],
  ]) {
    await ui.getByLabel("Neue Raumnummer").fill(number);
    await click(x1, 16);
    await click(x2, 87);
  }
  await ui.getByRole("button", { name: "Kanal", exact: true }).click();
  await click(12, 21);
  await click(42, 21);
  await ui.getByRole("button", { name: "Installationen", exact: true }).click();
  await click(20, 21);
  await ui.waitForFunction(
    () =>
      JSON.parse(localStorage.getItem("netzwerkplaner-project-v2")).floors[0]
        .markers.length === 1,
  );
  let f = (await state()).floors[0];
  assert.ok(f.markers[0].channelId);
  assert.equal(f.markers[0].roomSource, "region");
  for (const [i, kind] of [
    "schuko",
    "zukoSocket",
    "zukoCable",
    "intercom",
    "video",
    "patch",
  ].entries()) {
    await ui.getByLabel("Installation", { exact: true }).selectOption(kind);
    await ui.getByLabel("Montage", { exact: true }).selectOption("wall");
    await ui
      .locator(".left-sidebar")
      .getByLabel("Anzahl", { exact: true })
      .fill(kind === "schuko" ? "3" : kind === "patch" ? "24" : "1");
    await click(18 + (i % 3) * 10, 43 + Math.floor(i / 3) * 14);
  }
  f = (await state()).floors[0];
  assert.equal(f.markers.length, 7);
  assert.equal(totals(f.markers).simplex, 4);
  assert.equal(totals(f.markers).ports, 26);
  // Real drag reassigns a region-based marker when crossing rooms.
  const marker = ui.locator("[data-marker]").nth(1),
    bbox = await marker.boundingBox(),
    surface = await ui.locator(".plan-content").boundingBox();
  await ui.mouse.move(bbox.x + bbox.width / 2, bbox.y + bbox.height / 2);
  await ui.mouse.down();
  await ui.mouse.move(
    surface.x + surface.width * 0.7,
    surface.y + surface.height * 0.65,
    { steps: 10 },
  );
  await ui.mouse.up();
  await ui.waitForTimeout(100);
  f = (await state()).floors[0];
  assert.equal(f.rooms.find((r) => r.id === f.markers[1].roomId).number, "117");
  await ui.reload();
  await ui.locator("[data-marker]").first().waitFor();
  await ui.locator('canvas[data-rendered="true"]').waitFor();
  assert.equal((await state()).floors[0].markers.length, 7);
  await ui.screenshot({ path: "test-results/manual.png", fullPage: true });
  await ui.getByRole("button", { name: /Mit Excel planen/ }).click();
  const template = await download(
    ui.getByRole("link", { name: "Muster-Excel herunterladen" }),
    "Muster.xlsx",
  );
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(template);
  const row = {
    Etage: "EG",
    PDF_Seite: 1,
    Raumnummer: "117",
    Raumname: "Seminarraum",
    RJ45_BK: 10,
    RJ45_Decke: 6,
    Schuko_BK: 12,
    Schuko_Decke: 3,
    ZUKO_mit_Dose: 1,
    ZUKO_ohne_Dose: 1,
    Schneider_Intercom: 2,
    Video: 2,
  };
  workbook.getWorksheet("Belegung").getRow(2).values = HEADERS.map(
    (h) => row[h] ?? "",
  );
  const input = Buffer.from(await workbook.xlsx.writeBuffer());
  const excelInput = ui.locator(".import-panel input[type=file]");
  await excelInput.setInputFiles({
    name: "Belegung.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: input,
  });
  await ui
    .getByRole("button", { name: "Belegung als Vorschlag einzeichnen" })
    .click();
  await ui.waitForFunction(() =>
    JSON.parse(
      localStorage.getItem("netzwerkplaner-project-v2"),
    ).floors[0].markers.some((m) => m.importRoom),
  );
  const first = totals((await state()).floors[0].markers);
  assert.equal(first.ports, 42);
  assert.equal(first.schuko, 18);
  assert.equal(first.simplex, 10);
  await excelInput.setInputFiles({
    name: "Belegung.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: input,
  });
  await ui
    .getByRole("button", { name: "Belegung als Vorschlag einzeichnen" })
    .click();
  await ui.waitForFunction(() => !document.querySelector(".import-preview"));
  assert.deepEqual(totals((await state()).floors[0].markers), first);
  const xlsx = await download(
    ui.getByRole("button", { name: "Belegung Excel", exact: true }),
    "Belegung.xlsx",
  );
  const parsed = await readWorkbook(xlsx);
  assert.deepEqual(parsed.errors, []);
  assert.equal(parsed.rows.length, 2);
  const exported = await download(
    ui.getByRole("button", { name: "Plan + Belegung PDF", exact: true }),
    "Installationsplan.pdf",
  );
  const output = await PDFDocument.load(exported);
  assert.equal(
    output.getPageCount(),
    2 + Math.ceil(occupancy(await state()).length / 17),
  );
  assert.deepEqual(output.getPage(0).getSize(), { width: 900, height: 650 });
  await ui.screenshot({ path: "test-results/excel.png", fullPage: true });
  await ui.setViewportSize({ width: 390, height: 844 });
  await ui.waitForTimeout(200);
  await ui.locator('canvas[data-rendered="true"]').waitFor();
  await ui.screenshot({ path: "test-results/mobile.png", fullPage: true });
  assert.equal(
    await ui.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth,
    ),
    false,
  );
  assert.deepEqual(errors, []);
  await writeFile(
    "test-results/summary.json",
    JSON.stringify(
      {
        result: "passed",
        totals: first,
        pdfPages: output.getPageCount(),
        rooms: parsed.rows.map((r) => r.Raumnummer),
        browserErrors: errors,
      },
      null,
      2,
    ),
  );
  console.log(
    "Browser smoke passed: PDF upload, room detection, channel snapping, 7 kinds, drag, persistence, Excel round trip, PDF export, mobile layout.",
  );
} finally {
  await browser.close();
}
