import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const migrationPath = resolve(root, "supabase/migrations/20261227001500_015_phase5_finance_expenses_and_reconciliation.sql");
const manualDir = resolve(root, "supabase/manual");
const migration = await readFile(migrationPath, "utf8");
const boundary = (name) => {
  const index = migration.indexOf(`create function public.${name}(`);
  if (index < 0) throw new Error(`Migration boundary not found: ${name}`);
  return index;
};

const expense = boundary("save_finance_expense");
const supplierPayment = boundary("record_supplier_payment");
const ownerMovement = boundary("record_owner_transaction");
if (!(expense < supplierPayment && supplierPayment < ownerMovement)) throw new Error("Migration function order changed; review the manual stage boundaries.");

const stageGuard = (label, checks) => `-- ${label}\nbegin;\ndo $$ begin\n${checks.map((check) => `  if ${check.condition} then raise exception '${check.message}'; end if;`).join("\n")}\nend;\n$$;\n\n`;
const noPhase5Marker = { condition: "exists(select 1 from public.app_schema_versions where version='20261227001500')", message: "Phase 5 marker exists; verify hosted objects and do not rerun this stage" };
const stages = [
  {
    name: "install_phase5_part01_foundation.sql",
    sql: `${migration.slice(0, expense)}\ncommit;\n`,
  },
  {
    name: "install_phase5_part02_expenses_and_suppliers.sql",
    sql: `${stageGuard("Phase 5 stage 2 requires the complete committed foundation stage.", [noPhase5Marker, { condition: "to_regclass('public.suppliers') is null or to_regclass('public.expense_items') is null or to_regclass('public.account_reconciliations') is null or to_regprocedure('private.phase5_transactions_enabled()') is null", message: "Phase 5 foundation objects are missing; inspect the previous stage" }])}${migration.slice(expense, supplierPayment)}\ncommit;\n`,
  },
  {
    name: "install_phase5_part03_settlements_and_bills.sql",
    sql: `${stageGuard("Phase 5 stage 3 requires the complete committed expense and supplier RPC stage.", [noPhase5Marker, { condition: "to_regprocedure('public.save_finance_expense(jsonb,jsonb,jsonb,jsonb,uuid,text)') is null or to_regprocedure('public.save_supplier(jsonb,uuid,text)') is null", message: "Phase 5 expense and supplier RPCs are missing; inspect stage 2" }])}${migration.slice(supplierPayment, ownerMovement)}\ncommit;\n`,
  },
  {
    name: "install_phase5_part04_owner_transfers_and_marker.sql",
    sql: `${stageGuard("Phase 5 stage 4 requires the complete committed payment and attachment RPC stage.", [noPhase5Marker, { condition: "to_regprocedure('public.record_supplier_payment(uuid,numeric,uuid,text,date,time,text,text,uuid,text,uuid,text)') is null or to_regprocedure('public.register_expense_attachment(uuid,text,text,text,bigint,text,uuid,uuid,text)') is null", message: "Phase 5 settlement and attachment RPCs are missing; inspect stage 3" }])}${migration.slice(ownerMovement)}`,
  },
];

await mkdir(manualDir, { recursive: true });
await copyFile(migrationPath, resolve(manualDir, "install_phase5.sql"));
for (const stage of stages) await writeFile(resolve(manualDir, stage.name), stage.sql, "utf8");
console.log(`Generated the consolidated installer and ${stages.length} sequential SQL Editor stages from migration 015.`);
