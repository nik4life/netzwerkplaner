import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { PDFDocument } from "pdf-lib";
const directory = () =>
  path.join(
    process.env.NETZWERKPLANER_DATA_DIR || path.join(process.cwd(), "data"),
    "uploads",
  );
export async function readUpload(plan) {
  if (
    !/^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i.test(
      plan?.id || "",
    )
  )
    throw new Error("Ungültige Plan-ID.");
  const dir = directory();
  await mkdir(dir, { recursive: true });
  const name = (await readdir(dir)).find((n) => n.startsWith(`${plan.id}__`));
  if (!name)
    throw new Error(
      "Originalplan fehlt auf diesem Server. Bitte den PDF-Plan erneut hochladen.",
    );
  const bytes = await readFile(path.join(dir, name));
  const mime =
    bytes.subarray(0, 5).toString() === "%PDF-"
      ? "application/pdf"
      : bytes[0] === 137
        ? "image/png"
        : bytes[0] === 255
          ? "image/jpeg"
          : "image/webp";
  return { bytes, mime };
}
export async function storeUpload(file) {
  if (!file?.arrayBuffer || file.size > 40 * 1024 * 1024)
    throw new Error("PDF, PNG oder JPG mit höchstens 40 MB auswählen.");
  const bytes = Buffer.from(await file.arrayBuffer());
  let mime,
    pageCount = 1,
    width = 1190,
    height = 842;
  if (bytes.subarray(0, 5).toString() === "%PDF-") {
    mime = "application/pdf";
    const doc = await PDFDocument.load(bytes);
    pageCount = doc.getPageCount();
    if (!pageCount || pageCount > 500)
      throw new Error("PDF-Pläne müssen 1 bis 500 Seiten enthalten.");
    const page = doc.getPage(0),
      crop = page.getCropBox(),
      turn = page.getRotation().angle % 180 !== 0;
    width = turn ? crop.height : crop.width;
    height = turn ? crop.width : crop.height;
  } else {
    const doc = await PDFDocument.create();
    let img;
    if (bytes[0] === 137 && bytes.subarray(1, 4).toString() === "PNG") {
      mime = "image/png";
      img = await doc.embedPng(bytes);
    } else if (bytes[0] === 255 && bytes[1] === 216) {
      mime = "image/jpeg";
      img = await doc.embedJpg(bytes);
    } else throw new Error("Unterstützt werden PDF, PNG und JPG.");
    width = img.width;
    height = img.height;
  }
  const id = randomUUID(),
    ext =
      mime === "application/pdf"
        ? ".pdf"
        : mime === "image/png"
          ? ".png"
          : ".jpg";
  const dir = directory();
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${id}__plan${ext}`), bytes);
  return {
    id,
    name: file.name,
    mime,
    size: bytes.length,
    url: `/api/plans?id=${id}`,
    page: 1,
    pageCount,
    width,
    height,
  };
}
