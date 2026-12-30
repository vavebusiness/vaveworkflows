-- Dormant release schema upgrade. Only a verified provider VOIDED state can close a pending order.
begin;
lock table vave_release.gate, vave_release.orders in access exclusive mode;
do $$begin if exists(select 1 from vave_release.gate where new_sales or partner_applications or merchant is not null) or exists(select 1 from vave_release.orders) then raise exception 'Release must remain dormant and empty for this migration'; end if; end$$;
alter table vave_release.orders drop constraint orders_state_check;
alter table vave_release.orders add constraint orders_state_check check(state in ('pending','paid','refunded','review','cancelled'));
create or replace function public.vave_release_rpc(action text,d jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare o vave_release.orders%rowtype; p vave_release.packages%rowtype; j vave_release.jobs%rowtype;
 g vave_release.gate%rowtype; a uuid; h text; b text; event_key text; ev_kind text; ticket uuid:=gen_random_uuid(); expiry timestamptz;
begin
 if current_user<>'service_role' then raise insufficient_privilege;end if;
 select * into strict g from vave_release.gate where singleton;
 if action='catalog' then
  return jsonb_build_object('enabled',g.new_sales,'merchant',g.merchant,'products',coalesce((select jsonb_agg(jsonb_build_object('slug',slug,'title',title,'cents',cents) order by cents) from vave_release.packages where enabled and g.new_sales),'[]'::jsonb));
 end if;
 if action='referral' then
  if not g.new_sales or d->>'consent' is distinct from 'true' or d->>'hash' is null or d->>'hash' !~ '^[a-f0-9]{64}$' then return 'false';end if;
  select id into a from vave_release.partners where code=d->>'code' and enabled;
  if not found then return 'false';end if;
  insert into vave_release.referrals(hash,partner,expires) values(d->>'hash',a,clock_timestamp()+interval '30 days') on conflict do nothing;
  return to_jsonb(found);
 end if;
 if action='redeem' then
  h:=d->>'hash';
  if h is null or h !~ '^[a-f0-9]{64}$' then return null;end if;
  select x.* into o from vave_release.orders x join vave_release.grants y on y.oid=x.id where y.hash=h and x.state='paid' and y.consumed is null and y.revoked is null and y.expires>clock_timestamp() for update of x;
  if not found then return null;end if;
  select * into strict p from vave_release.packages where slug=o.slug and checksum=o.checksum and checksum=encode(sha256(archive),'hex');
  update vave_release.grants set consumed=clock_timestamp() where oid=o.id and hash=h and consumed is null and revoked is null and expires>clock_timestamp();
  if not found then return null;end if;
  return jsonb_build_object('filename',p.slug||'.zip','checksum',p.checksum,'base64',encode(p.archive,'base64'));
 end if;
 if action='session_state' then
  select * into o from vave_release.orders where session_hash=d->>'session';
  if not found then return null;end if;
  return jsonb_build_object('state',o.state,'slug',o.slug,'order',o.provider_order);
 end if;
 if action='stage' then
  h:=d->>'session';
  if h is null or h !~ '^[a-f0-9]{64}$' then raise exception 'Invalid session';end if;
  perform pg_advisory_xact_lock(hashtextextended(h,25));
  select * into o from vave_release.orders where session_hash=h;
  if found then
   if o.slug is distinct from d->>'slug' or o.state<>'pending' then return null;end if;
  else
   if not g.new_sales or g.merchant is distinct from d->>'merchant' then return null;end if;
   perform pg_advisory_xact_lock(9223372036854775000);
   if (select count(*) from vave_release.orders where state='pending' and created>clock_timestamp()-interval '15 minutes')>=50 then return null;end if;
   select * into p from vave_release.packages where slug=d->>'slug' and enabled;
   if not found then return null;end if;
   select x.id into a from vave_release.partners x join vave_release.referrals r on r.partner=x.id where r.hash=d->>'referral' and x.enabled and r.expires>clock_timestamp();
   insert into vave_release.orders(session_hash,slug,cents,checksum,merchant,affiliate) values(h,p.slug,p.cents,p.checksum,g.merchant,a) returning * into o;
  end if;
  return jsonb_build_object('id',o.id,'slug',o.slug,'cents',o.cents,'merchant',o.merchant,'providerOrder',o.provider_order,'state',o.state);
 end if;
 if action='attach' then
  select * into o from vave_release.orders where id=(d->>'id')::uuid and session_hash=d->>'session' for update;
  if not found or o.state<>'pending' or d->>'order' is null or d->>'order' !~ '^[A-Z0-9]{8,36}$' or (o.provider_order is not null and o.provider_order is distinct from d->>'order') then return 'false';end if;
  update vave_release.orders set provider_order=d->>'order' where id=o.id;
  return 'true';
 end if;
 -- Only trusted backend can use provider/capture lookup. Browser status must include session hash.
 if action='lookup_capture' then
  select * into o from vave_release.orders where capture=d->>'capture';
  if not found then return null;end if;
  return jsonb_build_object('order',o.provider_order,'state',o.state);
 end if;
 select * into o from vave_release.orders where provider_order=d->>'order' for update;
 if not found then return null;end if;
 if action='lookup' then
  if d ? 'session' and o.session_hash is distinct from d->>'session' then return null;end if;
  return jsonb_build_object('id',o.id,'slug',o.slug,'cents',o.cents,'merchant',o.merchant,'capture',o.capture,'state',o.state);
 end if;
 if action='cancel' then
  if o.state='cancelled' and o.capture is null then return 'true';end if;
  if o.state<>'pending' or o.capture is not null or d->>'merchant' is distinct from o.merchant or d->>'slug' is distinct from o.slug or (d->>'cents')::int is distinct from o.cents then return 'false';end if;
  update vave_release.orders set state='cancelled' where id=o.id;
  insert into vave_release.events(event_id,oid,kind) values('voided:'||o.provider_order,o.id,'provider_voided') on conflict do nothing;
  return 'true';
 end if;
 if action='paid' then
  b:=d->>'buyer';
  if d->>'merchant' is distinct from o.merchant or d->>'slug' is distinct from o.slug or (d->>'cents')::int is distinct from o.cents or d->>'currency' is distinct from 'USD' or d->>'capture' is null or d->>'capture' !~ '^[A-Z0-9]{8,36}$' or b is null or length(b)>254 or b !~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+$' then raise exception 'Capture mismatch';end if;
  if o.state='paid' and o.capture=d->>'capture' then return '"duplicate"';end if;
  if o.state<>'pending' or o.capture is not null then return '"closed"';end if;
  update vave_release.orders set state='paid',capture=d->>'capture',verified=clock_timestamp(),buyer_email=b where id=o.id;
  insert into vave_release.events(event_id,oid,kind) values('capture:'||(d->>'capture'),o.id,'capture_verified');
  insert into vave_release.jobs(oid) values(o.id);
  insert into vave_release.commissions(oid,partner,cents) select o.id,x.id,round(o.cents::numeric*0.60)::int from vave_release.partners x where x.id=o.affiliate and x.enabled and lower(x.payout_email)<>lower(b);
  return '"paid"';
 end if;
 if action='adverse' then
  ev_kind:=d->>'kind'; event_key:=d->>'event';
  if d->>'capture' is null or o.capture is distinct from d->>'capture' or ev_kind is null or ev_kind not in ('full_refund','partial_refund','dispute') or event_key is null or length(event_key)>100 then raise exception 'Refund or dispute mismatch';end if;
  insert into vave_release.events(event_id,oid,kind) values('adverse:'||event_key,o.id,ev_kind) on conflict do nothing;
  if not found then return '"duplicate"';end if;
  if o.state='refunded' then return '"closed"';end if;
  update vave_release.orders set state=case when ev_kind='full_refund' then 'refunded' else 'review' end where id=o.id;
  update vave_release.commissions set state=case when ev_kind='full_refund' then 'void' else 'review' end where oid=o.id;
  update vave_release.grants set revoked=coalesce(revoked,clock_timestamp()) where oid=o.id;
  update vave_release.jobs set state='cancelled',lease=null,lease_until=null where oid=o.id and state<>'sent';
  return to_jsonb(ev_kind);
 end if;
 if action='claim' then
  if o.state<>'paid' or d->>'hash' is null or d->>'hash' !~ '^[a-f0-9]{64}$' then return null;end if;
  select * into j from vave_release.jobs where oid=o.id for update;
  if not found then return null;end if;
  if j.state='claimed' and j.lease_until<=clock_timestamp() then update vave_release.jobs set state='review',lease=null,lease_until=null where oid=o.id;return null;end if;
  if j.state<>'queued' then return null;end if;
  expiry:=clock_timestamp()+interval '24 hours';
  insert into vave_release.grants(oid,hash,expires) values(o.id,d->>'hash',expiry);
  update vave_release.jobs set state='claimed',lease=ticket,lease_until=clock_timestamp()+interval '2 minutes' where oid=o.id;
  return (select jsonb_build_object('orderRef',o.id,'lease',ticket,'product',title,'slug',o.slug,'amountCents',o.cents,'currency','USD','buyer',o.buyer_email,'expiresAt',expiry) from vave_release.packages where slug=o.slug);
 end if;
 if action='finish' then
  if o.state<>'paid' then return '"closed"';end if;
  select * into j from vave_release.jobs where oid=o.id and state='claimed' and vave_release.jobs.lease=(d->>'lease')::uuid and lease_until>clock_timestamp() for update;
  if not found then return '"closed"';end if;
  if d->>'message' is not null and d->>'outcome'='sent' then update vave_release.jobs set state='sent',message_id=d->>'message',lease=null,lease_until=null where oid=o.id;return '"sent"';end if;
  update vave_release.jobs set state='review',lease=null,lease_until=null where oid=o.id;return '"review"';
 end if;
 if action='status' then
  if o.session_hash is distinct from d->>'session' then return null;end if;
  return jsonb_build_object('payment',o.state,'receipt',(select state from vave_release.jobs where oid=o.id),'downloaded',exists(select 1 from vave_release.grants where oid=o.id and consumed is not null));
 end if;
 raise exception 'Unknown release action';
end $$;
revoke all on function public.vave_release_rpc(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.vave_release_rpc(text,jsonb) to service_role;
commit;
