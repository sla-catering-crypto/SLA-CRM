import { notFound } from "next/navigation";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { InlineNotification } from "@carbon/react";
import { ExistingDocumentActions } from "@/features/documents/document-actions";
import { requireOwner } from "@/lib/auth/owner";
import type { CustomerDocumentType } from "@/features/documents/types";

export default async function DocumentViewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requireOwner();
  const { data, error } = await supabase.from("customer_documents").select("id,document_number,document_type,customer_snapshot,data_snapshot,status,transaction_id").eq("id", id).maybeSingle();
  if (error || !data) notFound();
  const customer = data.customer_snapshot as { full_name?: string; mobile?: string };
  const details = data.data_snapshot as { booking?: { booking_code?: string; default_venue?: string }; grandTotal?: string; advanceReceived?: string; outstanding?: string; issuedAt?: string };
  const values = { customerName: customer.full_name ?? "Customer", bookingCode: details.booking?.booking_code ?? "", eventDate: "See issued PDF", venue: details.booking?.default_venue ?? "", grandTotal: details.grandTotal ?? "", advance: details.advanceReceived ?? "", outstanding: details.outstanding ?? "", quotationNumber: data.document_number };
  const { count } = data.transaction_id ? await supabase.from("money_movements").select("id", { count: "exact", head: true }).eq("original_transaction_id", data.transaction_id).eq("movement_type", "reversal") : { count: 0 };
  return <PageContainer className="documents-page"><div className="documents-page__column">
    <PageHeader title={data.document_number} current="Document preview" description={`${data.document_type} · issued snapshot`} actions={<ExistingDocumentActions documentId={data.id} documentNumber={data.document_number} documentType={data.document_type as CustomerDocumentType} phone={customer.mobile ?? ""} values={values} />} />
    {data.status !== "ready" ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Document upload pending" subtitle="Retry generation from its booking or transaction after checking Phase 7 Storage." /> : null}
    {(count ?? 0) > 0 ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Transaction reversed" subtitle="The original document remains preserved and the linked transaction has since been reversed." /> : null}
    {data.status === "ready" ? <iframe className="document-preview-frame document-preview-frame--page" src={`/api/documents/${data.id}`} title={`Preview ${data.document_number}`} /> : null}
  </div></PageContainer>;
}
