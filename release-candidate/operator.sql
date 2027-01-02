-- Candidate only: operator-controlled receipt recovery and manual payout tracking. No transfers.
-- Apply after reviewed release.sql; only a database owner can invoke the operator functions.
begin;
create table vave_release.operator_audit(
 id uuid primary key default gen_random_uuid(), kind text not null, target uuid not null,
 reason text not null check(length(reason) between 12 and 300), created timestamptz not null default clock_timestamp()
);
create table vave_release.payouts(
 id uuid primary key default gen_random_uuid(), partner uuid not null references vave_release.partners(id),
 cutoff timestamptz not null, cents bigint not null check(cents>0), destination text not null,
 state text not null default 'prepared' check(state in ('prepared','review','paid','failed','cancelled')),
 reference text unique, created timestamptz not null default clock_timestamp(),
 check((state='paid')=(reference is not null))
);
create unique index release_one_open_payout on vave_release.payouts(partner) where state in ('prepared','review');
create unique index release_one_paid_period on vave_release.payouts(partner,cutoff) where state='paid';
alter table vave_release.operator_audit enable row level security;
alter table vave_release.payouts enable row level security;
revoke all on vave_release.operator_audit,vave_release.payouts from public,anon,authenticated,service_role;
create function vave_release.operator_reissue(p_order uuid,p_reason text) returns boolean
language plpgsql security invoker set search_path='' as $$
declare j vave_release.jobs%rowtype;
begin
 if p_reason is null or length(trim(p_reason)) not between 12 and 300 then raise exception 'Reason required';end if;
 perform 1 from vave_release.orders where id=p_order and state='paid' and verified is not null for update;
 if not found then return false;end if;
 select * into j from vave_release.jobs where oid=p_order for update;
 if not found or j.state not in ('sent','review') then return false;end if;
 -- Operator must verify customer identity and provider email result before authorizing reissue.
 update vave_release.grants set revoked=coalesce(revoked,clock_timestamp()) where oid=p_order;
 update vave_release.jobs set state='queued',lease=null,lease_until=null,message_id=null where oid=p_order;
 insert into vave_release.operator_audit(kind,target,reason) values('receipt_reissue',p_order,p_reason);
 return true;
end $$;
create function vave_release.operator_approve_commission(p_order uuid,p_reason text) returns boolean
language plpgsql security invoker set search_path='' as $$
declare a uuid;
begin
 if p_reason is null or length(trim(p_reason)) not between 12 and 300 then raise exception 'Reason required';end if;
 select affiliate into a from vave_release.orders where id=p_order and state='paid' and verified is not null for update;
 if not found or a is null then return false;end if;
 perform 1 from vave_release.partners where id=a and enabled for update;
 if not found then return false;end if;
 update vave_release.commissions c set state='approved' from vave_release.orders o,vave_release.partners p
 where c.oid=p_order and c.oid=o.id and c.partner=a and p.id=a and c.state='held'
 and lower(o.buyer_email)<>lower(p.payout_email) and c.cents=round(o.cents::numeric*0.6)::int;
 if not found then return false;end if;
 insert into vave_release.operator_audit(kind,target,reason) values('commission_reviewed',p_order,p_reason);
 return true;
end $$;
create function vave_release.operator_cutoff() returns timestamptz
language sql stable security invoker set search_path='' as $$
 select date_bin(interval '14 days',statement_timestamp(),timestamptz '2026-12-18 00:00:00+00')
$$;
create function vave_release.operator_due(p_partner uuid,p_cutoff timestamptz) returns bigint
language sql stable security invoker set search_path='' as $$
 select coalesce((select sum(c.cents) from vave_release.commissions c join vave_release.orders o on o.id=c.oid where c.partner=p_partner and c.state='approved' and o.state='paid' and o.verified<p_cutoff),0)
 -coalesce((select sum(cents) from vave_release.payouts where partner=p_partner and state='paid'),0)
$$;
create function vave_release.operator_prepare(p_reason text) returns int
language plpgsql security invoker set search_path='' as $$
declare a record; amount bigint; boundary timestamptz:=vave_release.operator_cutoff(); n int:=0; k uuid;
begin
 if p_reason is null or length(trim(p_reason)) not between 12 and 300 then raise exception 'Reason required';end if;
 for a in select * from vave_release.partners where enabled order by id for update loop
  if exists(select 1 from vave_release.payouts where partner=a.id and (state in ('prepared','review') or (state='paid' and cutoff=boundary))) then continue;end if;
  amount:=vave_release.operator_due(a.id,boundary);
  if amount>0 then
   insert into vave_release.payouts(partner,cutoff,cents,destination) values(a.id,boundary,amount,a.payout_email) returning id into k;
   insert into vave_release.operator_audit(kind,target,reason) values('payout_prepared',k,p_reason);n:=n+1;
  end if;
 end loop;
 return n;
end $$;
create function vave_release.operator_payout(p_ticket uuid,p_state text,p_reference text,p_reason text) returns text
language plpgsql security invoker set search_path='' as $$
declare a uuid; b vave_release.payouts%rowtype;
begin
 if p_reason is null or length(trim(p_reason)) not between 12 and 300 then raise exception 'Reason required';end if;
 select partner into strict a from vave_release.payouts where id=p_ticket;
 perform 1 from vave_release.partners where id=a for update;
 select * into strict b from vave_release.payouts where id=p_ticket for update;
 if b.state='paid' and p_state='paid' and p_reference=b.reference then return 'duplicate';end if;
 if b.state='prepared' and p_state='review' then
  if b.cents<>vave_release.operator_due(a,b.cutoff) or not exists(select 1 from vave_release.partners where id=a and enabled and payout_email=b.destination) then p_state:='cancelled';end if;
 elsif b.state='prepared' and p_state='cancelled' then null;
 elsif b.state='review' and p_state in ('paid','failed') then
  -- Record actual provider reference only after independently checking the external transfer.
  if p_state='paid' and (p_reference is null or p_reference !~ '^[A-Za-z0-9_-]{8,100}$') then raise exception 'Verified transaction reference required';end if;
 else raise exception 'Invalid payout transition';end if;
 update vave_release.payouts set state=p_state,reference=case when p_state='paid' then p_reference end where id=p_ticket;
 insert into vave_release.operator_audit(kind,target,reason) values('payout_'||p_state,p_ticket,p_reason);
 return p_state;
end $$;
-- The service role need not read payout emails or execute any manual payout functions.
do $$declare f regprocedure;begin
 for f in select oid::regprocedure from pg_proc where pronamespace='vave_release'::regnamespace and proname like 'operator_%' loop
  execute format('revoke all on function %s from public,anon,authenticated,service_role',f);
 end loop;
end $$;
commit;
