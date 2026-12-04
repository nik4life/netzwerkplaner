import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
import { KINDS, MOUNTS, occupancy, totals } from "./model.mjs";
import { symbolGeometry } from "./symbols.mjs";
const color = (hex) =>
  rgb(
    ...hex
      .replace("#", "")
      .match(/../g)
      .map((v) => parseInt(v, 16) / 255),
  );
const ink = rgb(0.08, 0.14, 0.2),
  muted = rgb(0.34, 0.4, 0.45);
function printable(text) {
  return String(text ?? "")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
}
function fit(text, font, size, width) {
  let t = printable(text);
  if (font.widthOfTextAtSize(t, size) <= width) return t;
  while (t.length && font.widthOfTextAtSize(`${t}...`, size) > width)
    t = t.slice(0, -1);
  return `${t}...`;
}
// Flatten only the selected source page's crop/rotation into its displayed coordinate system.
// This keeps the visible page size and vector source, rather than annotating the wrong PDF page.
export async function embedPlan(output, bytes, mime, pageNumber = 1) {
  if (mime === "application/pdf") {
    const source = await PDFDocument.load(bytes);
    if (pageNumber < 1 || pageNumber > source.getPageCount())
      throw new Error("Die gewählte PDF-Seite existiert nicht.");
    const original = source.getPage(pageNumber - 1),
      crop = original.getCropBox();
    const rotation = ((original.getRotation().angle % 360) + 360) % 360;
    const embedded = await output.embedPage(original, {
      left: crop.x,
      bottom: crop.y,
      right: crop.x + crop.width,
      top: crop.y + crop.height,
    });
    const w = crop.width,
      h = crop.height,
      turn = rotation === 90 || rotation === 270;
    const page = output.addPage(turn ? [h, w] : [w, h]);
    const offset =
      rotation === 90
        ? { x: 0, y: w }
        : rotation === 180
          ? { x: w, y: h }
          : rotation === 270
            ? { x: h, y: 0 }
            : { x: 0, y: 0 };
    page.drawPage(embedded, {
      ...offset,
      width: w,
      height: h,
      rotate: degrees(-rotation),
    });
    return page;
  }
  const image =
    mime === "image/png"
      ? await output.embedPng(bytes)
      : mime === "image/jpeg"
        ? await output.embedJpg(bytes)
        : null;
  if (!image)
    throw new Error(
      "Dieses Bildformat kann nicht als PDF exportiert werden. Bitte PNG oder JPG verwenden.",
    );
  const page = output.addPage([image.width, image.height]);
  page.drawImage(image, {
    x: 0,
    y: 0,
    width: image.width,
    height: image.height,
  });
  return page;
}
export function drawAnnotations(page, font, floor, scale) {
  const { width, height } = page.getSize(),
    f = { ...floor, plan: { ...floor.plan, width, height } };
  for (const c of f.channels)
    page.drawLine({
      start: { x: (c.x1 * width) / 100, y: height - (c.y1 * height) / 100 },
      end: { x: (c.x2 * width) / 100, y: height - (c.y2 * height) / 100 },
      thickness: 1,
      color: color("#008c95"),
    });
  for (const m of f.markers) {
    const g = symbolGeometry(m, f, scale);
    for (const points of g.lines)
      for (let i = 1; i < points.length; i++)
        page.drawLine({
          start: { x: points[i - 1].x, y: height - points[i - 1].y },
          end: { x: points[i].x, y: height - points[i].y },
          thickness: g.width,
          color: color(g.color),
        });
    for (const t of g.texts)
      page.drawText(printable(t.text), {
        x: t.x,
        y: height - t.y,
        font,
        size: t.size,
        color: color(g.color),
      });
  }
}
export async function createPlanPdf(project, readUpload) {
  const doc = await PDFDocument.create(),
    font = await doc.embedFont(StandardFonts.Helvetica),
    bold = await doc.embedFont(StandardFonts.HelveticaBold);
  for (const floor of project.floors) {
    if (!floor.plan) continue;
    const source = await readUpload(floor.plan),
      page = await embedPlan(
        doc,
        source.bytes,
        source.mime,
        floor.plan.page || 1,
      );
    drawAnnotations(page, bold, floor, project.symbolScale);
  }
  if (!doc.getPageCount()) throw new Error("Zuerst einen Plan hochladen.");
  const total = totals(project.floors.flatMap((f) => f.markers));
  const legend = doc.addPage([841.89, 595.28]);
  const text = (s, x, y, size = 10, b = false) =>
    legend.drawText(printable(s), {
      x,
      y,
      size,
      font: b ? bold : font,
      color: ink,
    });
  text(fit(project.projectName, bold, 20, 770), 34, 550, 20, true);
  text("Installationsplan und Belegung", 34, 527, 12);
  text(
    `${total.ports} allgemeine Netzwerkanschlüsse | ${total.schuko} Schuko | ${total.simplex} Simplex-Systemleitungen`,
    34,
    496,
    11,
    true,
  );
  text(
    `${total.duplex} Duplex-Leitungen; bei ungerader Buchsenzahl bleibt eine Leitung als Reserve.`,
    34,
    477,
    10,
  );
  let y = 435;
  for (const [kind, info] of Object.entries(KINDS)) {
    const marker = {
      kind,
      quantity: kind === "patch" ? 24 : 1,
      ports: 2,
      mount: "wall",
      x: 6,
      y: ((595.28 - y) / 595.28) * 100,
    };
    drawAnnotations(
      legend,
      bold,
      {
        plan: { width: 841.89, height: 595.28 },
        channels: [],
        markers: [marker],
      },
      1,
    );
    text(info.label, 95, y - 7, 11, true);
    text(
      info.simplex
        ? "1 Simplex-Cat je Anschluss"
        : kind === "schuko"
          ? "Zahl = einzelne Steckdosen"
          : kind === "data"
            ? "Zahl = RJ45-Buchsen"
            : "Zahl = Patchfeld-Ports",
      310,
      y - 7,
      10,
    );
    y -= 43;
  }
  text(
    "D = Deckenmontage. ZUKO ohne Dose, Intercom und Kamera: offenes Cat-Kabelende zum Gerät.",
    34,
    111,
    9,
  );
  text(
    "Zeichenbasis: IEC 60617 S00460 (Schuko), S00465 (Telekommunikation), ergänzt um Funktionsangaben.",
    34,
    94,
    9,
  );
  text(
    "Raumzuordnung aus PDF-Text ist ein Vorschlag. Raumgrenzen und importierte Positionen vor Ausführung prüfen.",
    34,
    77,
    9,
  );
  text(
    "Ungeprüfte oder nicht zugeordnete Installationen werden in der folgenden Belegung ausdrücklich ausgewiesen.",
    34,
    60,
    9,
  );
  const rows = occupancy(project),
    cols = [
      ["Etage", 50],
      ["Raum / Nutzung", 105],
      ["Installation", 125],
      ["Montage", 100],
      ["Menge", 40],
      ["RJ45", 40],
      ["Schuko", 45],
      ["Simplex", 45],
      ["Prüfung", 124],
    ];
  const perPage = 17;
  for (let start = 0; start < Math.max(rows.length, 1); start += perPage) {
    const page = doc.addPage([841.89, 595.28]);
    page.drawText("Belegungsplan", {
      x: 34,
      y: 552,
      size: 18,
      font: bold,
      color: ink,
    });
    page.drawText(fit(project.projectName, font, 10, 770), {
      x: 34,
      y: 534,
      size: 10,
      font,
      color: muted,
    });
    let xx = 34;
    for (const [label, width] of cols) {
      page.drawText(label, { x: xx, y: 505, size: 8, font: bold, color: ink });
      xx += width;
    }
    rows.slice(start, start + perPage).forEach((r, i) => {
      const y = 481 - i * 25;
      let x = 34;
      const values = [
        r.floor,
        r.room,
        KINDS[r.kind].label,
        MOUNTS[r.mount],
        String(r.quantity),
        String(r.ports || "-"),
        String(r.schuko || "-"),
        String(r.simplex || "-"),
        r.review ? `${r.review} Punkt(e) prüfen` : "zugeordnet",
      ];
      values.forEach((v, j) => {
        page.drawText(fit(v, font, 8, cols[j][1] - 7), {
          x,
          y,
          size: 8,
          font,
          color: j === 8 && r.review ? rgb(0.65, 0.25, 0) : ink,
        });
        x += cols[j][1];
      });
      if (r.roomName)
        page.drawText(fit(r.roomName, font, 6.6, 98), {
          x: 84,
          y: y - 9,
          size: 6.6,
          font,
          color: muted,
        });
      page.drawLine({
        start: { x: 34, y: y - 14 },
        end: { x: 808, y: y - 14 },
        thickness: 0.3,
        color: rgb(0.83, 0.86, 0.89),
      });
    });
    page.drawText(
      `Belegung ${Math.floor(start / perPage) + 1}/${Math.max(1, Math.ceil(rows.length / perPage))}`,
      { x: 34, y: 27, size: 8, font, color: muted },
    );
  }
  doc.setTitle(project.projectName);
  doc.setSubject("Netzwerk, Schuko, ZUKO, Intercom und Video");
  doc.setCreator("Netzwerkplaner");
  return doc.save();
}
