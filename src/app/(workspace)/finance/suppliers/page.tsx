import Link from "next/link";
import Decimal from "decimal.js";
import { InlineNotification } from "@carbon/react";
import { PageContainer, PageHeader, StatusTag } from "@/components/page-layout";
import { ResponsiveDataTable, type ResponsiveTableRow } from "@/components/responsive-data-table";
import { requireOwner } from "@/lib/auth/owner";
import { formatDate, formatINR } from "@/lib/format/india";
import { RecordActionsMenu } from "@/features/records/record-actions-menu";

export default async function SuppliersPage({ searchParams }: { searchParams: Promise<{ category?: string; outstanding?: string; from?: string; to?: string }> }) {
  const query = await searchParams;
  const { supabase, user } = await requireOwner();
  const [suppliersResult, expensesResult, movementsResult] = await Promise.all([
    supabase.from("suppliers").select("id,supplier_code,shop_name,contact_person,mobile_number,category,active,created_at").order("shop_name").limit(2000),
    supabase.from("expenses").select("id,supplier_id,amount,incurred_date,source_type,status").eq("source_type", "supplier_purchase").eq("status", "incurred").limit(5000),
    supabase.from("money_movements").select("id,supplier_id,expense_id,movement_type,amount,original_transaction_id,transaction_date").in("movement_type", ["supplier_payment", "reversal"]).limit(10000),
  ]);
  const lifecycleResult = await supabase.from("record_lifecycle").select("entity_id").eq("entity_type", "supplier").in("current_state", ["archived", "recycle_bin", "permanently_deleted"]);
  const hiddenSupplierIds = new Set((lifecycleResult.data ?? []).map((record) => record.entity_id));
  const activeSuppliers = (suppliersResult.data ?? []).filter((supplier) => !hiddenSupplierIds.has(supplier.id));
  const unavailable = Boolean(suppliersResult.error || expensesResult.error || movementsResult.error);
  const rows: ResponsiveTableRow[] = activeSuppliers.map((supplier) => {
    const purchases = (expensesResult.data ?? []).filter((expense) => expense.supplier_id === supplier.id);
    const total = purchases.reduce((sum, expense) => sum.plus(expense.amount), new Decimal(0));
    const expenseIds = new Set(purchases.map((expense) => expense.id));
    const paid = (movementsResult.data ?? []).reduce((sum, movement) => {
      if (!expenseIds.has(movement.expense_id ?? "")) return sum;
      if (movement.movement_type === "supplier_payment") return sum.plus(movement.amount);
      const original = (movementsResult.data ?? []).find((item) => item.id === movement.original_transaction_id);
      return original?.movement_type === "supplier_payment" ? sum.minus(movement.amount) : sum;
    }, new Decimal(0));
    const due = Decimal.max(total.minus(paid), 0);
    const latest = purchases.map((expense) => expense.incurred_date).sort().at(-1);
    return { id: supplier.id, searchText: `${supplier.supplier_code} ${supplier.shop_name} ${supplier.mobile_number} ${supplier.category}`,
      cells: [<Link key={supplier.id} href={`/finance/suppliers/${supplier.id}`}>{supplier.supplier_code}</Link>, supplier.shop_name, supplier.contact_person || "—", supplier.mobile_number || "—", supplier.category.replaceAll("_", " "), formatINR(total.toFixed(2)), formatINR(paid.toFixed(2)), formatINR(due.toFixed(2)), latest ? formatDate(latest) : "—", <StatusTag key={`${supplier.id}-active`} label={supplier.active ? "Active" : "Inactive"} type={supplier.active ? "green" : "warm-gray"} />, <RecordActionsMenu key={`${supplier.id}-record-actions`} entityType="supplier" entityId={supplier.id} label="supplier" viewHref={`/finance/suppliers/${supplier.id}`} userEmail={user.email ?? undefined} />] };
  }).filter((row) => {
    const supplierId = row.id;
    const supplier = (suppliersResult.data ?? []).find((item) => item.id === supplierId);
    const purchases = (expensesResult.data ?? []).filter((expense) => expense.supplier_id === supplierId);
    const ids = new Set(purchases.map((expense) => expense.id));
    const total = purchases.reduce((sum, expense) => sum.plus(expense.amount), new Decimal(0));
    const paid = (movementsResult.data ?? []).reduce((sum, movement) => {
      if (!ids.has(movement.expense_id ?? "")) return sum;
      if (movement.movement_type === "supplier_payment") return sum.plus(movement.amount);
      const original = (movementsResult.data ?? []).find((item) => item.id === movement.original_transaction_id);
      return original?.movement_type === "supplier_payment" ? sum.minus(movement.amount) : sum;
    }, new Decimal(0));
    const due = Decimal.max(total.minus(paid), 0);
    const newest = purchases.map((expense) => expense.incurred_date).sort().at(-1) ?? "";
    if (query.category && supplier?.category !== query.category) return false;
    if (query.outstanding === "yes" && due.isZero()) return false;
    if (query.outstanding === "no" && due.gt(0)) return false;
    if (query.from && newest && newest < query.from) return false;
    if (query.to && newest && newest > query.to) return false;
    return true;
  });
  return <PageContainer className="finance-page"><div className="booking-page__column">
    <PageHeader title="Suppliers" current="Suppliers" description="Supplier profiles stay optional for small miscellaneous cash purchases." actions={<Link href="/finance/suppliers/new" className="cds--btn cds--btn--primary">Add supplier</Link>} />
    <form className="finance-filter-form" method="get"><div className="filter-field"><label htmlFor="supplier-category-filter">Category</label><select id="supplier-category-filter" className="cds--select-input" name="category" defaultValue={query.category ?? ""}><option value="">All categories</option>{[...new Set((suppliersResult.data ?? []).map((supplier) => supplier.category))].sort().map((category) => <option key={category} value={category}>{category.replaceAll("_", " ")}</option>)}</select></div>
      <div className="filter-field"><label htmlFor="supplier-outstanding-filter">Outstanding</label><select id="supplier-outstanding-filter" className="cds--select-input" name="outstanding" defaultValue={query.outstanding ?? ""}><option value="">All</option><option value="yes">Has outstanding</option><option value="no">Settled</option></select></div>
      <div className="filter-field"><label htmlFor="supplier-from-filter">Purchase from</label><input className="cds--text-input" id="supplier-from-filter" name="from" type="date" defaultValue={query.from ?? ""} /><div className="filter-field"></div><label htmlFor="supplier-to-filter">Purchase to</label><input className="cds--text-input" id="supplier-to-filter" name="to" type="date" defaultValue={query.to ?? ""} /></div><button className="cds--btn cds--btn--secondary" type="submit">Apply filters</button></form>
    {unavailable ? <InlineNotification kind="error" lowContrast hideCloseButton title="Supplier records unavailable" subtitle="Verify Phase 5 migration objects and owner read policies before relying on supplier balances." /> : rows.length ? <ResponsiveDataTable label="Suppliers" headers={["Supplier ID", "Shop", "Contact", "Mobile", "Category", "Purchases", "Paid", "Due", "Latest purchase", "Status", "Record actions"]} rows={rows} pageSize={20} searchable priorityColumns={[0, 1, 10]} monetaryColumns={[5, 6, 7]} recordType="supplier" bulkActions={["archive", "remove"]} userEmail={user.email ?? undefined} /> : <div className="empty-state"><h2>No suppliers match</h2><p>Clear filters or create a supplier profile. One-time small purchases do not require a profile.</p><Link href="/finance/suppliers/new" className="cds--btn cds--btn--primary">Add supplier</Link></div>}
  </div></PageContainer>;
}
