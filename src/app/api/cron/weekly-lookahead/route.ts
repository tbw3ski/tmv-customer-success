import { NextResponse } from "next/server";
import { runWeeklyLookAhead } from "@/lib/core-loop-automation";

// Monday-morning read-only preview of the coming week, per person. Scheduled
// separately from the daily/due-today jobs (see vercel.json) — only fires once a week.
export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization");

  if (!expected || provided !== `Bearer ${expected}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const result = await runWeeklyLookAhead();
  return NextResponse.json({ ok: true, ...result });
}
