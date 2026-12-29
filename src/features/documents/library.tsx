import Link from "next/link";
import { InlineNotification } from "@carbon/react";
import { ResponsiveDataTable } from "@/components/responsive-data-table";
import type { CustomerDocumentType } from "./types";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";

export type DocumentListItem = {
  id: string; document_number: string; document_type: CustomerDocumentType; booking_id: string; transaction_id: string | null;
  customer_snapshot: { full_name?: string; mobile?: string }; data_snapshot: { booking?: { booking_code?: string } };
  status: string; created_at: string; reversed?: boolean;
};

export function DocumentLibrary({ documents, filter, unavailable = false, userEmail }: { documents: DocumentListItem[]; filter?: CustomerDocumentType; unavailable?: boolean; userEmail?: string }) {
  const filtered = filter ? documents.filter((document) => document.document_type === filter) : documents;
  const title = filter === "quotation" ? "Quotations" : filter === "confirmation" ? "Booking confirmations" : filter === "receipt" ? "Payment receipts" : "Documents";
  const rows = filtered.map((document) => ({
    id: document.id,
    searchText: `${document.document_number} ${document.document_type} ${document.customer_snapshot.full_name ?? ""} ${document.data_snapshot.booking?.booking_code ?? ""}`,
    cells: [<Link key={`${document.id}-number`} href={`/documents/view/${document.id}`}>{document.document_number}</Link>, document.document_type, document.customer_snapshot.full_name ?? "Customer unavailable", document.data_snapshot.booking?.booking_code ?? "—", new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(document.created_at)), document.reversed ? "Reversed transaction" : document.status, <RecordActionsMenu key={`${document.id}-record-actions`} entityType={document.document_type === "quotation" ? "quotation" : "customer_document"} entityId={document.id} label={document.document_type === "quotation" ? "quotation" : "issued document"} viewHref={`/documents/view/${document.id}`} userEmail={userEmail} />],
  }));
  return <section className="document-library">
    <nav className="document-library__tabs" aria-label="Document types"><Link href="/documents" prefetch={false}>All</Link><Link href="/documents/quotations" prefetch={false}>Quotations</Link><Link href="/documents/confirmations" prefetch={false}>Confirmations</Link><Link href="/documents/receipts" prefetch={false}>Receipts</Link></nav>
    {unavailable ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Document storage is not installed or unavailable" subtitle="Review the Phase 7 migration marker, document table and private storage bucket." /> : null}
    {!unavailable && rows.length ? <ResponsiveDataTable label={title} headers={["Document number", "Type", "Customer", "Booking", "Issue date", "Status", "Record actions"]} rows={rows} searchable pageSize={10} priorityColumns={[0, 2, 6]} /> : null}
    {!unavailable && !rows.length ? <div className="empty-state"><h2>No {filter ? `${title.toLowerCase()} yet` : "documents yet"}</h2><p>Quotations, confirmations and receipts will appear here after an authorized document is issued.</p></div> : null}
  </section>;
}
