import { createElement } from "react";
import { renderToBuffer } from "@react-pdf/renderer";
import { requireOwner } from "@/lib/auth/owner";
import { loadReportDataset } from "@/features/reports/read-model";
import { ReportPdf } from "@/features/reports/report-pdf";
import { validDateKey } from "@/features/reports/range";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const from = url.searchParams.get("from") ?? "";
    const to = url.searchParams.get("to") ?? "";
    const kind = url.searchParams.get("kind") ?? "overview";
    if (!validDateKey(from) || !validDateKey(to) || from > to) return new Response("Select a valid report date range.", { status: 400 });
    const { supabase } = await requireOwner();
    const dataset = await loadReportDataset(supabase, from, to);
    if (dataset.unavailable) return new Response("Authorized report data is unavailable.", { status: 503 });
    const title = kind === "events" ? "Event Profitability" : kind === "monthly" ? "Monthly Report" : "Business Overview";
    const buffer = await renderToBuffer(createElement(ReportPdf, { title, from, to, snapshot: dataset.snapshot, events: dataset.eventProfitability }));
    return new Response(new Uint8Array(buffer), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="sla-${kind}-${from}-${to}.pdf"`, "Cache-Control": "private, no-store" } });
  } catch {
    return new Response("The report PDF could not be generated for this owner session.", { status: 401 });
  }
}
