import {
  makeWorkbook,
  readWorkbook,
  projectWorkbookRows,
} from "../../../lib/spreadsheet.mjs";
import { normalizeProject } from "../../../lib/model.mjs";
export const runtime = "nodejs";
export async function GET() {
  return new Response(await makeWorkbook(), {
    headers: {
      "Content-Type":
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition":
        'attachment; filename="Netzwerkplaner_Muster.xlsx"',
    },
  });
}
export async function POST(request) {
  try {
    if (request.headers.get("content-type")?.includes("application/json")) {
      const project = normalizeProject((await request.json()).project);
      if (
        project.floors.some((f) =>
          f.markers.some((m) => !f.rooms.some((r) => r.id === m.roomId)),
        )
      )
        throw new Error(
          "Für den Excel-Export zuerst alle Installationen einem Raum zuordnen.",
        );
      return new Response(await makeWorkbook(projectWorkbookRows(project)), {
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": 'attachment; filename="Belegungsplan.xlsx"',
        },
      });
    }
    const form = await request.formData(),
      file = form.get("file");
    if (!file?.arrayBuffer || file.size > 8 * 1024 * 1024)
      throw new Error("Eine XLSX-Datei mit höchstens 8 MB auswählen.");
    return Response.json(await readWorkbook(await file.arrayBuffer()));
  } catch (e) {
    return Response.json(
      {
        error: e.message || "Die Excel-Datei konnte nicht verarbeitet werden.",
      },
      { status: 400 },
    );
  }
}
