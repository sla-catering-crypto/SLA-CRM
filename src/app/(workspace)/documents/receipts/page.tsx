import { PageContainer, PageHeader } from "@/components/page-layout";
import { requireOwner } from "@/lib/auth/owner";
import { DocumentLibrary, type DocumentListItem } from "@/features/documents/library";

export default async function ReceiptsPage() {
  const { supabase, user } = await requireOwner();
  const [{ data, error }, lifecycle] = await Promise.all([
    supabase.from("customer_documents").select("id,document_number,document_type,booking_id,transaction_id,customer_snapshot,data_snapshot,status,created_at").eq("document_type", "receipt").order("created_at", { ascending: false }),
    supabase.from("record_lifecycle").select("entity_id").in("entity_type", ["customer_document", "document", "quotation"]).in("current_state", ["archived", "recycle_bin", "permanently_deleted"]),
  ]);
  const hidden = new Set((lifecycle.data ?? []).map((row) => row.entity_id));
  const visible = (data ?? []).filter((document) => !hidden.has(document.id));
  return <PageContainer className="documents-page"><div className="documents-page__column"><PageHeader title="Payment receipts" current="Receipts" description="Receipt snapshots attached to posted customer payments and refunds." /><DocumentLibrary documents={visible as unknown as DocumentListItem[]} filter="receipt" unavailable={Boolean(error)} userEmail={user.email ?? undefined} /></div></PageContainer>;
}
