import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationPath = path.join(root, "supabase/migrations/20261227001700_017_pwa_notifications_and_budgets.sql");
const manualDir = path.join(root, "supabase/manual");
await mkdir(manualDir, { recursive: true });
const sourceSql = (await readFile(migrationPath, "utf8")).replace(/\r\n/g, "\n");
const invalidMonthEnd = "end_day:=(start_day+interval '1 month-1 day')::date;";
if (sourceSql.split(invalidMonthEnd).length - 1 !== 1) {
  throw new Error("Expected one Phase 8 monthly budget date-boundary expression to repair.");
}
const intervalFixedSql = sourceSql.replace(invalidMonthEnd, "end_day:=((start_day + interval '1 month')::date - 1);");
const ambiguousCategorySelect = `  select coalesce(jsonb_agg(jsonb_build_object('category_id',category_id,'label',label,'allocated',allocated::text,'incurred',incurred::text,
    'paid',paid::text,'pending',greatest(incurred-paid,0)::text,'remaining',(allocated-incurred)::text,
    'utilization_percent',case when allocated=0 and incurred>0 then null when allocated=0 then null else round(incurred/allocated*100,2) end)
    order by label),'[]'::jsonb) into category_json from categories;`;
if (intervalFixedSql.split(ambiguousCategorySelect).length - 1 !== 1) {
  throw new Error("Expected one unqualified Phase 8 category aggregation to repair.");
}
const qualifiedCategorySelect = `  select coalesce(jsonb_agg(jsonb_build_object(
    'category_id',category_row.category_id,'label',category_row.label,'allocated',category_row.allocated::text,'incurred',category_row.incurred::text,
    'paid',category_row.paid::text,'pending',greatest(category_row.incurred-category_row.paid,0)::text,'remaining',(category_row.allocated-category_row.incurred)::text,
    'utilization_percent',case when category_row.allocated=0 and category_row.incurred>0 then null when category_row.allocated=0 then null else round(category_row.incurred/category_row.allocated*100,2) end)
    order by category_row.label),'[]'::jsonb) into category_json from categories category_row;`;
const sql = intervalFixedSql.replace(ambiguousCategorySelect, qualifiedCategorySelect);
const markers = [
  "create function public.get_monthly_budget_summary",
  "create function public.notification_preferences_save",
  "create function public.claim_notification_jobs",
  "create function public.process_budget_alerts",
];
const positions = markers.map((marker) => sql.indexOf(marker));
if (positions.some((position) => position < 0) || positions.some((position, index) => index > 0 && position <= positions[index - 1])) {
  throw new Error("Phase 8 SQL section markers are missing or out of order.");
}
const [budgetFunctionsAt, notificationFunctionsAt, workerFunctionsAt, alertFunctionAt] = positions;
const parts = [
  sql.slice(0, budgetFunctionsAt).trimEnd() + "\ncommit;\n",
  `begin;\n\ndo $$ begin\n  if exists(select 1 from public.app_schema_versions where version='20261227001700') or to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is not null then\n    raise exception 'Phase 8 budget RPC stage already exists; verify before continuing';\n  end if;\n  if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname in ('notifications','notification_preferences','push_subscriptions','notification_jobs','notification_deliveries','monthly_budgets','budget_allocations','budget_revisions','budget_alerts') and c.relrowsecurity)=9 then null;\n    else raise exception 'Phase 8 table stage is incomplete; verify before continuing'; end if;\nend; $$;\n\n` + sql.slice(budgetFunctionsAt, notificationFunctionsAt).trimEnd() + "\ncommit;\n",
  `begin;\n\ndo $$ begin\n  if exists(select 1 from public.app_schema_versions where version='20261227001700') or to_regprocedure('public.notification_preferences_save(jsonb)') is not null then\n    raise exception 'Phase 8 notification RPC stage already exists; verify before continuing';\n  end if;\n  if to_regprocedure('public.get_monthly_budget_summary(integer,integer)') is null or to_regprocedure('public.save_monthly_budget(jsonb,uuid,text)') is null or to_regprocedure('public.approve_monthly_budget(uuid,integer,uuid,text)') is null then\n    raise exception 'Phase 8 budget RPC stage is incomplete; run the missing reviewed stage first';\n  end if;\nend; $$;\n\n` + sql.slice(notificationFunctionsAt, workerFunctionsAt).trimEnd() + "\ncommit;\n",
  `begin;\n\ndo $$ begin\n  if exists(select 1 from public.app_schema_versions where version='20261227001700') or to_regprocedure('public.claim_notification_jobs(integer)') is not null then\n    raise exception 'Phase 8 worker stage already exists; verify before continuing';\n  end if;\n  if to_regprocedure('public.notification_preferences_save(jsonb)') is null or to_regprocedure('public.register_push_subscription(jsonb,text)') is null or to_regprocedure('public.queue_test_push()') is null then\n    raise exception 'Phase 8 notification RPC stage is incomplete; run the missing reviewed stage first';\n  end if;\nend; $$;\n\n` + sql.slice(workerFunctionsAt, alertFunctionAt).trimEnd() + "\ncommit;\n",
  `begin;\n\ndo $$ begin\n  if exists(select 1 from public.app_schema_versions where version='20261227001700') or to_regprocedure('public.process_budget_alerts()') is not null then\n    raise exception 'Phase 8 alert and marker stage already exists; verify before continuing';\n  end if;\n  if to_regprocedure('public.claim_notification_jobs(integer)') is null or to_regprocedure('public.notification_job_is_current(uuid)') is null or to_regprocedure('public.schedule_phase8_notifications()') is null then\n    raise exception 'Phase 8 worker stage is incomplete; run the missing reviewed stage first';\n  end if;\nend; $$;\n\n` + sql.slice(alertFunctionAt).trimStart(),
];
const names = [
  "install_phase8_part01_tables.sql",
  "install_phase8_part02_budget_rpcs.sql",
  "install_phase8_part03_notification_rpcs.sql",
  "install_phase8_part04_scheduler.sql",
  "install_phase8_part05_alerts_and_marker.sql",
];
await writeFile(path.join(manualDir, "install_phase8.sql"), sql, "utf8");
for (let index = 0; index < names.length; index += 1) await writeFile(path.join(manualDir, names[index]), parts[index], "utf8");
console.log(`Generated consolidated Phase 8 installer and ${names.length} transactional SQL Editor stages.`);
for (const name of names) console.log(`${name}: ${Buffer.byteLength(parts[names.indexOf(name)], "utf8")} bytes`);
