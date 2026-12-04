import { readUpload, storeUpload } from "../../../lib/uploads.mjs";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request) {
  try {
    const form = await request.formData();
    return Response.json(await storeUpload(form.get("file")));
  } catch (e) {
    return Response.json(
      { error: e.message || "Plan konnte nicht geladen werden." },
      { status: 400 },
    );
  }
}
export async function GET(request) {
  try {
    const id = new URL(request.url).searchParams.get("id");
    const { bytes, mime } = await readUpload({ id });
    return new Response(bytes, {
      headers: {
        "Content-Type": mime,
        "Cache-Control": "private, max-age=3600",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return Response.json({ error: e.message }, { status: 404 });
  }
}
