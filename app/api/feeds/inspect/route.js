import { inspectFeed } from "../../../../lib/news.js";

export const dynamic = "force-dynamic";

export async function POST(request) {
  const body = await request.json().catch(() => ({}));
  const url = String(body.url || "").trim();
  if (!url) return Response.json({ error: "Enter a feed or website URL." }, { status: 400 });

  try {
    const info = await inspectFeed(url);
    return Response.json(info);
  } catch (e) {
    return Response.json({ error: e.message || "Could not read feed." }, { status: 400 });
  }
}
