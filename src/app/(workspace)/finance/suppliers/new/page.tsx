import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader } from "@/components/page-layout";
import { SupplierForm } from "@/features/finance/supplier-form";
import { requireOwner } from "@/lib/auth/owner";

export default async function NewSupplierPage() {
  const { supabase } = await requireOwner();
  const [{ data, error }, duplicatesResult, lifecycleResult] = await Promise.all([
    supabase.from("expense_categories").select("category_key").eq("active", true).order("display_order"),
    supabase.from("suppliers").select("id,supplier_code,shop_name,mobile_number,alternate_mobile").eq("active", true).limit(2000),
    supabase.from("record_lifecycle").select("entity_id").eq("entity_type", "supplier").in("current_state", ["archived", "recycle_bin", "permanently_deleted"]),
  ]);
  const hiddenSupplierIds = new Set((lifecycleResult.data ?? []).map((row) => row.entity_id));
  const activeDuplicates = (duplicatesResult.data ?? []).filter((supplier) => !hiddenSupplierIds.has(supplier.id));
  return <PageContainer className="finance-page"><div className="booking-page__column"><PageHeader title="Add supplier" current="Suppliers" description="Create a reusable shop or supplier record." />
    {error ? <InlineNotification kind="error" lowContrast hideCloseButton title="Supplier categories unavailable" subtitle="Verify the Phase 5 migration and reload this page." /> : null}
    {duplicatesResult.error ? <InlineNotification kind="warning" lowContrast hideCloseButton title="Duplicate suggestions unavailable" subtitle="The supplier list could not be checked for similar names or phone numbers." /> : null}
    <SupplierForm categories={(data ?? []).map((category) => category.category_key)} duplicates={activeDuplicates} />
  </div></PageContainer>;
}
