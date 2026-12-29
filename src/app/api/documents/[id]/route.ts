import { NextResponse } from "next/server";
import { requireOwner } from "@/lib/auth/owner";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ message: "Document is unavailable." }, { status: 404 });
  try {
    const { supabase } = await requireOwner();
    const { data: document, error } = await supabase.from("customer_documents")
      .select("id,document_number,document_type,object_path,status,transaction_id").eq("id", id).maybeSingle();
    if (error || !document || document.status !== "ready") return NextResponse.json({ message: "Document is unavailable." }, { status: 404 });
    const { data: file, error: downloadError } = await supabase.storage.from("sla-private-documents").download(document.object_path);
    if (downloadError || !file) return NextResponse.json({ message: "Private document download is unavailable." }, { status: 503 });
    let reversed = false;
    if (document.transaction_id) {
      const { count } = await supabase.from("money_movements").select("id", { count: "exact", head: true })
        .eq("original_transaction_id", document.transaction_id).eq("movement_type", "reversal");
      reversed = (count ?? 0) > 0;
    }
    const disposition = new URL(request.url).searchParams.get("download") === "1" ? "attachment" : "inline";
    return new NextResponse(new Uint8Array(await file.arrayBuffer()), { headers: {
      "Content-Type": "application/pdf", "Content-Disposition": `${disposition}; filename="${document.document_number}.pdf"`,
      "Cache-Control": "private, no-store, max-age=0", "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff", "X-Transaction-Reversed": String(reversed),
    } });
  } catch {
    return NextResponse.json({ message: "Sign in with an active Super Admin MFA session to open this document." }, { status: 401 });
  }
}
