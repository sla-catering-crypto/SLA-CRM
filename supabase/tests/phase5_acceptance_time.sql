-- Run in Supabase SQL Editor. These checks never invoke a business RPC.
-- PREPARE resolves argument signatures; no prepared statement is EXECUTED.
begin transaction read only;

do $$
declare
  ist_local timestamp := current_timestamp at time zone 'Asia/Kolkata';
  test_day date := ist_local::date;
  test_time time without time zone := ist_local::time;
begin
  if pg_typeof(current_time) <> 'time with time zone'::regtype
     or pg_typeof(test_time) <> 'time without time zone'::regtype
     or pg_typeof(test_day) <> 'date'::regtype then
    raise exception 'Acceptance date/time types do not match RPC inputs';
  end if;
  -- In UTC this is the prior date; both IST inputs must use the same local instant.
  ist_local := timestamptz '2026-12-28 20:00:00+00' at time zone 'Asia/Kolkata';
  if ist_local::date <> date '2026-12-29' or ist_local::time <> time '01:30:00' then
    raise exception 'IST date rollover is inconsistent';
  end if;
end;
$$;

prepare sla_accept_booking(jsonb,numeric,uuid,date,time,uuid,text) as
  select public.confirm_booking_with_payment_details($1,$2,'cash',$3,$4,$5,
    '','Synthetic acceptance advance','',null,null,'',$6,$7);
prepare sla_accept_salary(uuid,numeric,uuid,date,time,uuid,text) as
  select public.record_staff_salary_payment($1,$2,'cash',$3,$4,$5,
    '',null,'','','','Synthetic salary',$6,$7);
prepare sla_accept_supplier(uuid,numeric,uuid,date,time,uuid,text) as
  select public.record_supplier_payment($1,$2,$3,'cash',$4,$5,
    '','Synthetic settlement',null,null,$6,$7);
prepare sla_accept_owner(numeric,uuid,date,time,uuid,text) as
  select public.record_owner_transaction('contribution',$1,$2,'cash',$3,$4,
    '','Synthetic contribution','',null,null,$5,$6);
prepare sla_accept_transfer(uuid,uuid,numeric,date,time,uuid,text) as
  select public.transfer_funds($1,$2,$3,$4,$5,'','Synthetic transfer',$6,$7);

deallocate sla_accept_booking;
deallocate sla_accept_salary;
deallocate sla_accept_supplier;
deallocate sla_accept_owner;
deallocate sla_accept_transfer;
rollback;
