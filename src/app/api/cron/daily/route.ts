import { NextResponse } from "next/server";
import { runDailyAutomation } from "@/lib/playbook-automation";

// Vercel Cron sends `Authorization: Bearer $CRON_SECRET` automatically when
// CRON_SECRET is set as an env var — this also lets an admin trigger the same
// job manually (`curl -H "Authorization: Bearer $CRON_SECRET" .../api/cron/daily`)
// to verify it without waiting for the schedule.
export async function GET(request: Request) {
  const expected = process.env.CRON_SECRET;
  const provided = request.headers.get("authorization");

  if (!expected || provided !== `Bearer ${expected}`) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const result = await runDailyAutomation();
  return NextResponse.json({ ok: true, ...result });
}
