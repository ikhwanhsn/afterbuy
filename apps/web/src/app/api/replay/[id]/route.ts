import { errorResponse, json } from "@/lib/http";
import { readRecording } from "@/lib/recordings";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await ctx.params;
    const r = await readRecording(id);
    if (!r) return json({ error: "recording not found" }, 404);
    return json(r);
  } catch (e) {
    return errorResponse(e);
  }
}
