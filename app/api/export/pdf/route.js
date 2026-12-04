import { normalizeProject } from "../../../../lib/model.mjs";
import { readUpload } from "../../../../lib/uploads.mjs";
import { createPlanPdf } from "../../../../lib/pdf-export.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request) {
  try {
    const body = await request.json();
    const project = normalizeProject(
      body.project || { projectName: body.projectName, floors: [body.floor] },
    );
    const bytes = await createPlanPdf(project, readUpload);
    return new Response(Buffer.from(bytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="Installationsplan.pdf"',
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return Response.json(
      { error: e.message || "PDF-Export fehlgeschlagen." },
      { status: 400 },
    );
  }
}
