import test from "node:test";
import assert from "node:assert/strict";
import { PDFDocument, degrees } from "pdf-lib";
import { embedPlan, createPlanPdf } from "../lib/pdf-export.mjs";
import { newProject } from "../lib/model.mjs";

test("PDF export honors selected page, crop and all quarter-turn rotations", async () => {
  for (const rotation of [0, 90, 180, 270]) {
    const src = await PDFDocument.create();
    src.addPage([200, 200]);
    const page = src.addPage([800, 600]);
    page.setCropBox(100, 50, 500, 300);
    page.setRotation(degrees(rotation));
    page.drawText("ROOM 035", { x: 120, y: 150 });
    const out = await PDFDocument.create();
    const placed = await embedPlan(out, await src.save(), "application/pdf", 2);
    assert.deepEqual(
      placed.getSize(),
      rotation % 180
        ? { width: 300, height: 500 }
        : { width: 500, height: 300 },
    );
    assert.equal((await PDFDocument.load(await out.save())).getPageCount(), 1);
  }
});
test("multi-floor PDF includes a separate legend and paginated occupancy", async () => {
  const src = await PDFDocument.create(),
    page = src.addPage([1000, 700]);
  page.drawText("Testplan");
  const bytes = await src.save();
  const p = newProject(),
    f = p.floors[0];
  f.plan = {
    id: "fixture",
    mime: "application/pdf",
    width: 1000,
    height: 700,
    page: 1,
  };
  for (let i = 0; i < 38; i++) {
    f.rooms.push({ id: `r${i}`, number: String(i).padStart(3, "0") });
    f.markers.push({
      id: `m${i}`,
      roomId: `r${i}`,
      roomSource: "manual",
      kind: "schuko",
      mount: "wall",
      quantity: 3,
      x: 10 + i,
      y: 20,
    });
  }
  p.floors.push({ ...f, id: "og", name: "OG", markers: [] });
  const out = await PDFDocument.load(
    await createPlanPdf(p, async () => ({ bytes, mime: "application/pdf" })),
  );
  assert.equal(out.getPageCount(), 6);
  assert.deepEqual(out.getPage(0).getSize(), { width: 1000, height: 700 });
  assert.equal(out.getPage(2).getWidth(), 841.89);
});
