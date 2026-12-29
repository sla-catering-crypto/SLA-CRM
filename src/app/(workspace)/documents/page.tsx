import { PageContainer, PageHeader } from "@/components/page-layout";
import { requireOwner } from "@/lib/auth/owner";
import { DocumentLibrary, type DocumentListItem } from "@/features/documents/library";

async function loadDocuments() {
  const { supabase, user } = await requireOwner();
  const records: DocumentListItem[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await supabase.from("customer_documents").select("id,document_number,document_type,booking_id,transaction_id,customer_snapshot,data_snapshot,status,created_at").order("created_at", { ascending: false }).range(from, from + 499);
    if (error) return { records: [], unavailable: true, userEmail: user.email ?? undefined };
    const page = (data ?? []) as unknown as DocumentListItem[];
    records.push(...page);
    if (page.length < 500) break;
  }
  const transactionIds = records.flatMap((record) => record.transaction_id ? [record.transaction_id] : []);
  if (transactionIds.length) {
    const { data: reversals } = await supabase.from("money_movements").select("original_transaction_id").eq("movement_type", "reversal").in("original_transaction_id", transactionIds);
    const reversed = new Set((reversals ?? []).map((row) => row.original_transaction_id));
    records.forEach((record) => { record.reversed = Boolean(record.transaction_id && reversed.has(record.transaction_id)); });
  }
  const lifecycle = await supabase.from("record_lifecycle").select("entity_type,entity_id").in("entity_type", ["customer_document", "document", "quotation"]).in("current_state", ["archived", "recycle_bin", "permanently_deleted"]);
  const hidden = new Set((lifecycle.data ?? []).map((row) => row.entity_id));
  return { records: records.filter((record) => !hidden.has(record.id)), unavailable: false, userEmail: user.email ?? undefined };
}

export default async function DocumentsPage() {
  const result = await loadDocuments();
  return <PageContainer className="documents-page"><div className="documents-page__column">
    <PageHeader title="Documents" current="Documents" description="Customer quotations, booking confirmations and payment receipts." />
    <DocumentLibrary documents={result.records} unavailable={result.unavailable} userEmail={result.userEmail} />
  </div></PageContainer>;
}
