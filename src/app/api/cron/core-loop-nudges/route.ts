import { NextResponse } from "next/server";
import { runDueTodayNudges } from "@/lib/core-loop-automation";

// Vercel Cron sends `Authorization: Bearer $CRON_SECRET` automatically when
// CRON_SECRET is set — same convention as /api/cron/daily. Run this earlier
// in the morning than the existing daily job, since it's the "is anything due
// today" ping, not task generation.
export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization");

  if (!expected || provided !== `Bearer ${expected}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const result = await runDueTodayNudges();
  return NextResponse.json({ ok: true, ...result });
}
