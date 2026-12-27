import { NextResponse } from "next/server";

export function proxy(request) {
  const password = process.env.APP_PASSWORD;
  if (!password) {
    return process.env.NODE_ENV === "production"
      ? new NextResponse("Set APP_PASSWORD first.", { status: 503 })
      : NextResponse.next();
  }
  let given = "";
  try {
    const decoded = atob((request.headers.get("authorization") || "").replace("Basic ", ""));
    given = decoded.slice(decoded.indexOf(":") + 1);
  } catch {}
  if (given !== password) {
    return new NextResponse("Password needed", {
      status: 401, headers: { "WWW-Authenticate": 'Basic realm="News Mailer"' },
    });
  }
  const origin = request.headers.get("origin");
  if (request.method !== "GET" && origin && new URL(origin).host !== request.headers.get("host")) {
    return new NextResponse("Forbidden", { status: 403 });
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!api/cron|_next/|favicon.ico).*)"] };
