import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth/owner";
import { loadReportDataset } from "@/features/reports/read-model";
import { buildReportCsv } from "@/features/reports/export";
import { validDateKey } from "@/features/reports/range";
import { reportCsvToXlsx } from "@/features/reports/xlsx";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const from = url.searchParams.get("from") ?? "";
    const to = url.searchParams.get("to") ?? "";
    const type = url.searchParams.get("type") ?? "";
    if (!validDateKey(from) || !validDateKey(to) || from > to) return NextResponse.json({ message: "Select a valid report date range." }, { status: 400 });
    const { supabase } = await requireOwner();
    const report = await loadReportDataset(supabase, from, to);
    if (report.unavailable) return NextResponse.json({ message: "Authorized report data is unavailable." }, { status: 503 });
    const result = buildReportCsv(type, report, from, to);
    if (!result) return NextResponse.json({ message: "That export type is unavailable." }, { status: 404 });
    const xlsx = reportCsvToXlsx(result.csv, type);
    return new Response(new Uint8Array(xlsx), { headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${result.filename.replace(/\.csv$/, ".xlsx")}"`,
      "Cache-Control": "private, no-store",
    } });
  } catch {
    return NextResponse.json({ message: "The report could not be exported. Verify your owner session and hosted data access." }, { status: 401 });
  }
}
