import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const migrationPath = resolve(root, "supabase/migrations/20261226001400_014_phase4_outside_vanta_staff_wages.sql");
const manualDirectory = resolve(root, "supabase/manual");
const lines = readFileSync(migrationPath, "utf8").split(/\r?\n/);
const phase4Gate = lines.findIndex((line) => line.startsWith("create function private.phase4_transactions_enabled"));
const firstWageRpc = lines.findIndex((line) => line.startsWith("create function public.confirm_staff_wage_incurred"));
if (phase4Gate < 0 || firstWageRpc < 0 || firstWageRpc <= phase4Gate) throw new Error("Phase 4 migration split points were not found.");

const part1 = `${lines.slice(0, phase4Gate).join("\n")}\ncommit;\n`;
const part2 = `begin;\n\ndo $$\nbegin\n  if to_regclass('private.feature_gates') is null\n     or to_regclass('public.booking_staff') is null\n     or to_regclass('public.booking_staff_sessions') is null\n     or to_regclass('public.expenses') is null\n     or to_regprocedure('public.get_business_policy_status()') is null\n     or exists (select 1 from public.app_schema_versions where version = '20261226001400') then\n    raise exception 'Phase 4 part 1 is missing, Phase 4 is already marked installed, or Phase 3.14 is not ready';\n  end if;\nend;\n$$;\n\n${lines.slice(phase4Gate, firstWageRpc).join("\n")}\ncommit;\n`;
const part3 = `begin;\n\ndo $$\nbegin\n  if to_regclass('public.booking_staff') is null\n     or to_regclass('public.expenses') is null\n     or to_regprocedure('public.save_booking_with_staff_draft(jsonb,jsonb,uuid,text)') is null\n     or to_regprocedure('public.confirm_booking_with_staff_and_payment_details(jsonb,jsonb,numeric,text,uuid,date,time,text,text,text,text,uuid,text,uuid,text)') is null\n     or exists (select 1 from public.app_schema_versions where version = '20261226001400') then\n    raise exception 'Phase 4 parts 1 and 2 are missing or the Phase 4 marker is already installed';\n  end if;\nend;\n$$;\n\n${lines.slice(firstWageRpc).join("\n")}\n`;

mkdirSync(manualDirectory, { recursive: true });
writeFileSync(resolve(manualDirectory, "install_phase4_part01_schema.sql"), part1, "utf8");
writeFileSync(resolve(manualDirectory, "install_phase4_part02_booking_rpcs.sql"), part2, "utf8");
writeFileSync(resolve(manualDirectory, "install_phase4_part03_wage_rpcs.sql"), part3, "utf8");
writeFileSync(resolve(manualDirectory, "install_phase4.sql"), readFileSync(migrationPath), "utf8");
for (const file of ["install_phase4_part01_schema.sql", "install_phase4_part02_booking_rpcs.sql", "install_phase4_part03_wage_rpcs.sql"]) {
  const path = resolve(manualDirectory, file);
  process.stdout.write(`${file}: ${readFileSync(path, "utf8").length} bytes\n`);
}
