import { useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "../../src/features/theme/theme-provider";
import { AppShell } from "../../src/components/app-shell";
import { FormSafety } from "../../src/components/form-safety";
import { PageHeader, PageContainer, ContentColumn, SummaryTile } from "../../src/components/page-layout";
import { ResponsiveDataTable } from "../../src/components/responsive-data-table";
import { RecordActionsMenu } from "../../src/features/records/record-actions-menu";
import { AuthForm } from "../../src/features/auth/auth-form";
import { InvitationSetupForm } from "../../src/features/auth/invitation-setup-form";
import { MfaSetup } from "../../src/features/auth/mfa-setup";
import { CustomerForm } from "../../src/features/customers/customer-form";
import { BookingForm } from "../../src/features/bookings/booking-form";
import { RecordPaymentDialog } from "../../src/features/bookings/record-payment-dialog";
import { CancellationDialog, ReverseMovementDialog, CompleteSessionButton } from "../../src/features/bookings/booking-lifecycle-actions";
import { StaffPaymentDialog } from "../../src/features/staff/staff-payment-dialog";
import { ReverseSalaryPaymentDialog, ConfirmWageIncurredButton, AdjustStaffWageDialog } from "../../src/features/staff/staff-payment-dialog";
import { CloseFinancialPeriodForm, ReopenFinancialPeriodForm } from "../../src/features/finance/period-controls";
import { ReverseMovementControl } from "../../src/features/finance/reverse-movement-control";
import { SupplierStatusControl } from "../../src/features/finance/supplier-status-control";
import { ArchiveCustomerButton } from "../../src/features/customers/archive-customer-button";
import { RestoreCustomerButton } from "../../src/features/customers/restore-customer-button";
import { CalendarWorkspace } from "../../src/features/calendar/workspace";
import { OutsideVantaDirectory } from "../../src/features/outside-vanta/outside-vanta-directory";
import { DocumentLibrary } from "../../src/features/documents/library";
import { Phase5AcceptancePanel } from "../../src/features/settings/phase5-acceptance-panel";
import { DeviceControls } from "../../src/features/notifications/device-controls";
import { SessionControls } from "../../src/features/users/session-controls";
import { InvitationActions } from "../../src/features/users/forms";
import { InstallPanel } from "../../src/features/pwa/install-panel";
import { ThemePreferenceControl } from "../../src/features/theme/theme-preference-control";
import { DashboardPeriodFilter } from "../../src/features/dashboard/period-filter";
import { ReportPeriodFilter } from "../../src/features/reports/period-filter";
import { BudgetHistoryTable } from "../../src/features/budgets/history-table";
import { StaffAssignmentEditor } from "../../src/features/staff/staff-assignment-editor";
import { ExpenseForm } from "../../src/features/finance/expense-form";
import { ExpenseAdjustmentForm } from "../../src/features/finance/expense-adjustment-form";
import { ExpenseBillManager } from "../../src/features/finance/expense-bill-manager";
import { SupplierForm } from "../../src/features/finance/supplier-form";
import { SupplierPaymentForm } from "../../src/features/finance/supplier-payment-form";
import { OwnerMovementForm, TransferForm, ReconciliationForm } from "../../src/features/finance/movement-forms";
import { ExpenseBookingAllocationForm } from "../../src/features/finance/allocation-form";
import { FinancePeriodFilter } from "../../src/features/finance/finance-period-filter";
import { BudgetEditor } from "../../src/features/budgets/budget-editor";
import { BusinessSettingsForm } from "../../src/features/settings/business-settings-form";
import { BusinessPolicyForm } from "../../src/features/settings/business-policy-form";
import { PaymentAccountsManager } from "../../src/features/settings/payment-accounts-manager";
import { NotificationPreferencesForm } from "../../src/features/notifications/preferences-form";
import { InvitationForm, ProfileEditForm, PermissionOverrideForm, StaffIdentityLinkManager } from "../../src/features/users/forms";
import { UserDirectory } from "../../src/features/users/user-directory";
import { ActivityLogExplorer } from "../../src/features/users/activity-log-explorer";
import { DocumentActionButton } from "../../src/features/documents/document-actions";
import { WhatsAppComposer } from "../../src/features/whatsapp/whatsapp-composer";
import { permissionDefinitions } from "../../src/lib/auth/permissions";
import { businessPolicySchema } from "../../src/features/settings/policy-types";
import { paymentAccountListSchema } from "../../src/features/settings/payment-account-schema";
import type { ManagedProfile } from "../../src/features/users/queries";
import type { StaffAssignmentDraft } from "../../src/features/staff/staff-schema";

const id = "11111111-1111-4111-8111-111111111111";
const otherId = "22222222-2222-4222-8222-222222222222";
const timestamp = "2026-12-28T12:00:00+05:30";
const policy = businessPolicySchema.parse({ version: 1, gst_registration_status: "unregistered", gst_collection_enabled: false, gst_tax_invoices_enabled: false, per_plate_enabled: true, fixed_contract_enabled: true, advance_required: false, minimum_advance: "0", allowed_payment_methods: ["cash", "upi", "bank_transfer"], fixed_discount_enabled: true, percentage_discount_enabled: true, percentage_discount_basis: "full_subtotal", cancellation_policy: "case_by_case", customer_credit_enabled: true, vehicle_charge_mode: "separate", currency: "INR", currency_precision: 2, timezone: "Asia/Kolkata", time_format: "12_hour", effective_at: timestamp, updated_at: timestamp, updated_by: null });
const accountList = paymentAccountListSchema.parse({ accounts: [
  { id, account_name: "Synthetic cash account", account_type: "cash", account_nickname: "Demo cash", notes: "", active: true, is_default: true, account_holder_name: null, bank_name: null, masked_account_number: "", ifsc_code: null, branch_name: null, account_kind: null, opening_balance_recorded: true, opening_balance: "1000.00", current_balance: "1000.00", created_at: timestamp, updated_at: timestamp },
  { id: otherId, account_name: "Synthetic bank account", account_type: "bank", account_nickname: "Demo bank", notes: "", active: true, is_default: false, account_holder_name: "Synthetic owner", bank_name: "Synthetic bank", masked_account_number: "****1234", ifsc_code: "TEST0001234", branch_name: "Demo branch", account_kind: "current", opening_balance_recorded: true, opening_balance: "1000.00", current_balance: "1000.00", created_at: timestamp, updated_at: timestamp },
], upi_accounts: [{ id, upi_id: "synthetic@example", display_name: "Synthetic UPI", account_holder_name: "Synthetic owner", application: "other", registered_mobile: "", bank_account_id: otherId, bank_account_name: "Synthetic bank account", masked_bank_account_number: "****1234", qr_image_path: "", is_default: true, active: true, created_at: timestamp, updated_at: timestamp }] });
const accounts = accountList.accounts;
const profile: ManagedProfile = { id, profile_code: "SLA-USER-000001", email: "synthetic.long.profile@example.invalid", display_name: "Synthetic customer with a long family name", mobile_number: null, role_code: "admin", active: true, designation: "Synthetic manager", joining_date: "2026-12-28", last_sign_in_at: timestamp, created_at: timestamp, access_revision: 1, invitation_status: null };
const categories = [{ id, category_key: "other", label: "Other operating costs", cost_group: "operating" }];
const customer = { fullName: "", mobile: "", alternateMobile: "", address: "", notes: "" };
const bookingProps = { identityKey: id, requestId: id, policy, policyStatus: { installation_status: "installed" as const, verification_status: "verified" as const, active_version: 1, effective_at: timestamp, updated_at: timestamp, updated_by: null, updated_by_name: null, missing_configuration: [], allowed_payment_methods: policy.allowed_payment_methods, policy }, policyLoadError: null, accounts, upiAccounts: accountList.upi_accounts, accountLoadError: null, customerOptions: [{ id, customerCode: "CUST-0001", fullName: "Synthetic customer", mobile: "9999999999", alternateMobile: "", address: "" }], phase4PostingReady: true };
const messageValues = { customerName: "Synthetic customer", bookingCode: "SLA-000001", eventDate: "28-12-2026", venue: "Synthetic venue", grandTotal: "10000.00", advance: "1000.00", outstanding: "9000.00" };

declare global { interface Window { __uiCalls: Array<{ name: string; args: unknown[] }>; __uiMode: "success" | "error" | "network"; __uiRoute?: string; __uiReady?: boolean; } }
window.__uiCalls = []; window.__uiMode = "error";
Object.assign(globalThis, { __slaUiAction: async (name: string, args: unknown[]) => {
  window.__uiCalls.push({ name, args });
  await new Promise((done) => setTimeout(done, 40));
  if (window.__uiMode === "network") throw new Error("Synthetic connection failure");
  const ok = window.__uiMode === "success";
  return { ok, message: ok ? "Synthetic submission accepted" : "Synthetic validation error. Entered data is retained.", error: ok ? "" : "Synthetic validation error. Entered data is retained.", customerId: ok ? id : undefined, bookingId: ok ? id : undefined, budgetId: ok ? id : undefined, id: ok ? id : undefined };
} });
window.addEventListener("ui-route", (event) => { window.__uiRoute = (event as CustomEvent<string>).detail; });

function StaffEditor() {
  const [value, setValue] = useState<StaffAssignmentDraft[]>([]);
  return <StaffAssignmentEditor value={value} onChange={setValue} sessions={[{ id, name: "Synthetic lunch", date: "2026-12-28" }]} />;
}

const fixtures: Record<string, () => ReactNode> = {
  login: () => <AuthForm mode="login" action={async () => ({ error: "Synthetic sign-in error" })} />,
  recovery: () => <AuthForm mode="forgot" action={async () => ({ error: "If this account exists, a recovery link will be sent." })} />,
  password: () => <AuthForm mode="reset" action={async () => ({ error: "Synthetic password error" })} />,
  invitationPassword: () => <InvitationSetupForm invitationId={id} />,
  mfa: () => <MfaSetup hasVerifiedFactor />,
  customerNew: () => <CustomerForm mode="create" requestId={id} initialValues={customer} />,
  customerEdit: () => <CustomerForm mode="edit" requestId={id} customerId={id} revision={1} initialValues={{ ...customer, fullName: "Synthetic name", mobile: "9999999999" }} />,
  booking: () => <BookingForm {...bookingProps} />,
  outsideVanta: () => <BookingForm {...bookingProps} bookingType="outside_vanta" />,
  quotation: () => <BookingForm {...bookingProps} quotationIntent />,
  staff: () => <StaffEditor />,
  customerPayment: () => <RecordPaymentDialog bookingId={id} accounts={accounts} upiAccounts={accountList.upi_accounts} allowedMethods={policy.allowed_payment_methods} />,
  salary: () => <StaffPaymentDialog target={{ assignmentId: id, workerName: "Synthetic worker", eventCode: "SLA-000001", agreedSalary: "1000.00", paid: "300.00", pending: "700.00" }} accounts={accounts} enabled />,
  cancellation: () => <CancellationDialog bookingId={id} revision={1} netCollected="1000.00" completedSessionCharges="0.00" accounts={accounts} allowedMethods={policy.allowed_payment_methods} />,
  reversal: () => <ReverseMovementDialog bookingId={id} movementId={otherId} transactionCode="TXN-000001" amount="1000.00" />,
  completion: () => <CompleteSessionButton bookingId={id} sessionId={otherId} revision={1} sessionName="Synthetic lunch" />,
  expense: () => <ExpenseForm suppliers={[]} categories={categories} bookings={[{ id, booking_code: "SLA-000001", booking_type: "regular" }]} sessions={[]} accounts={accounts} upiAccounts={accountList.upi_accounts} existingBills={[]} postingEnabled />,
  expenseCorrection: () => <ExpenseAdjustmentForm expenseId={id} amount="1000.00" postingEnabled />,
  bills: () => <ExpenseBillManager expenseId={id} attachments={[]} missingReason="" postingEnabled />,
  supplier: () => <SupplierForm categories={["other", "groceries"]} duplicates={[]} />,
  supplierPayment: () => <SupplierPaymentForm expenseId={id} expenseCode="EXP-000001" due="1000.00" accounts={accounts} upiAccounts={accountList.upi_accounts} postingEnabled />,
  owner: () => <OwnerMovementForm accounts={accounts} upiAccounts={accountList.upi_accounts} postingEnabled />,
  transfer: () => <TransferForm accounts={accounts} postingEnabled />,
  reconciliation: () => <ReconciliationForm accounts={accounts} />,
  allocation: () => <ExpenseBookingAllocationForm expenseId={id} expenseCode="EXP-000001" expenseAmount="1000.00" bookings={[{ id, code: "SLA-000001", details: "Synthetic lunch" }, { id: otherId, code: "SLA-000002", details: "Synthetic dinner" }]} />,
  financeFilters: () => <FinancePeriodFilter label="December 2026" year={2026} month={12} action="/finance" previousMonth={{ year: 2026, month: 11 }} nextMonth={{ year: 2027, month: 1 }} />,
  budget: () => <BudgetEditor year={2026} month={12} categories={categories} />,
  business: () => <BusinessSettingsForm name="Synthetic catering business" />,
  policy: () => <BusinessPolicyForm policy={policy} />,
  paymentAccounts: () => <PaymentAccountsManager initialAccounts={accountList} />,
  notificationPreferences: () => <NotificationPreferencesForm initial={{}} />,
  userInvitation: () => <InvitationForm />,
  userProfile: () => <ProfileEditForm profile={profile} />,
  permissions: () => <PermissionOverrideForm profile={profile} currentOverrides={[]} />,
  staffLinks: () => <StaffIdentityLinkManager profileId={id} candidates={[]} links={[]} />,
  users: () => <UserDirectory profiles={[profile, { ...profile, id: otherId, role_code: "super_admin", display_name: "Synthetic owner" }]} />,
  activity: () => <ActivityLogExplorer entries={[{ id, occurredAt: timestamp, actor: "Synthetic owner", target: "Synthetic profile", action: "profile.updated", module: "users", details: "Synthetic UI fixture" }]} />,
  document: () => <DocumentActionButton documentType="quotation" bookingId={id} customerPhone="9999999999" values={messageValues} />,
  whatsapp: () => <WhatsAppComposer phone="9999999999" values={messageValues} />,
  table: () => <ResponsiveDataTable label="Synthetic records" headers={["Record ID", "Customer", "Date", "Amount", "Status"]} rows={[{ id, cells: ["SLA-000001", "Synthetic customer with a deliberately long family name", "28-12-2026", "₹1,23,45,67,890.00", "Awaiting owner approval"] }]} monetaryColumns={[3]} searchable pageSize={10} />,
  metrics: () => <section className="summary-grid dashboard-financial-metrics">{["Earned revenue", "Operating expenses", "Operating result", "Outstanding"].map((label) => <SummaryTile key={label} label={label} definition="Synthetic definition">₹1,23,45,678.00</SummaryTile>)}</section>,
  recordActions: () => <div className="finance-section"><h2>Customer record actions</h2><RecordActionsMenu entityType="customer" entityId={id} label="customer" viewHref={`/customers/${id}`} editHref={`/customers/${id}/edit`} userEmail="synthetic-owner@example.invalid" /></div>,
  dashboardFilters: () => <DashboardPeriodFilter label="December 2026" year={2026} month={12} currentYear={2026} />,
  salaryReversal: () => <ReverseSalaryPaymentDialog movementId={id} transactionCode="TXN-000001" amount="300.00" enabled />,
  wageConfirmation: () => <ConfirmWageIncurredButton assignmentId={id} enabled />,
  wageCorrection: () => <AdjustStaffWageDialog assignmentId={id} workerName="Synthetic worker" currentSalary="1000.00" enabled />,
  periodClose: () => <CloseFinancialPeriodForm defaultMonth="2026-12-01" requestKey={id} />,
  periodReopen: () => <ReopenFinancialPeriodForm periodStart="2026-12-01" requestKey={id} />,
  financeReversal: () => <ReverseMovementControl movementId={id} amount="1000.00" movementType="supplier_payment" />,
  supplierStatus: () => <SupplierStatusControl supplierId={id} active />,
  customerArchive: () => <ArchiveCustomerButton customerId={id} revision={1} requestId={otherId} />,
  customerRestore: () => <RestoreCustomerButton customerId={id} revision={1} />,
  calendar: () => <CalendarWorkspace events={[]} initialDate="2026-12-28" initialView="month" loadError={false} />,
  vantaDirectory: () => <OutsideVantaDirectory events={[]} />,
  documentLibrary: () => <DocumentLibrary documents={[{ id, document_number: "SLA-QT-000001", document_type: "quotation", booking_id: id, transaction_id: null, customer_snapshot: { full_name: "Synthetic customer with long family name" }, data_snapshot: { booking: { booking_code: "SLA-000001" } }, status: "issued", created_at: timestamp }]} />,
  acceptance: () => <Phase5AcceptancePanel initialStatus={{ database_ready: true, business_policy_verified: true, phase4_enabled: true, phase5_enabled: false, latest_run: null }} />,
  devices: () => <DeviceControls publicKey="" subscribed={false} />,
  sessions: () => <SessionControls />,
  invitationActions: () => <InvitationActions invitationId={id} status="sent" />,
  install: () => <InstallPanel />,
  theme: () => <ThemePreferenceControl />,
  reportFilters: () => <ReportPeriodFilter preset="custom" start="2026-12-01" end="2026-12-28" />,
  budgetHistory: () => <BudgetHistoryTable rows={[{ id, budget_year: 2026, budget_month: 12, total_amount: "123456789.00", status: "approved", revision: 1, updated_at: timestamp }]} />,
  ownerProfile: () => <ProfileEditForm profile={{ ...profile, role_code: "super_admin" }} />,
};
const query = new URLSearchParams(window.location.search);
const fixture = query.get("fixture") ?? "metrics";
const render = fixtures[fixture];
const wrapped = fixture.startsWith("customer") && !fixture.includes("Payment") || ["booking", "outsideVanta", "quotation"].includes(fixture);
const content = wrapped ? render?.() : <PageContainer><ContentColumn><PageHeader title={`UI audit: ${fixture}`} description="Synthetic isolated component. No hosted submission is possible." />{render?.()}</ContentColumn></PageContainer>;
document.documentElement.className = `cds--${query.get("theme") ?? "g10"}`;
window.localStorage.setItem("sla-crm.theme.v1", query.get("theme") ?? "g10");
createRoot(document.getElementById("root")!).render(<ThemeProvider><FormSafety />{query.get("shell") === "1" ? <AppShell identityKey={id} displayName="Synthetic owner" roleCode="super_admin" permissions={permissionDefinitions.map(([code]) => code)} unreadCount={0} notificationsPreview={[]}>{content}</AppShell> : content}</ThemeProvider>);
window.__uiReady = true;
