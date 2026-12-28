-- PRODUCTION CANDIDATE: do not apply against a live project before owner approval.
-- Completely separate from public sandbox orders, affiliates, grants and commissions.
begin;
create schema vave_release;
revoke all on schema vave_release from public,anon,authenticated;
grant usage on schema vave_release to service_role;
create table vave_release.gate (
 singleton boolean primary key default true check(singleton),
 new_sales boolean not null default false,
 partner_applications boolean not null default false,
 merchant text check(merchant ~ '^[A-Z0-9]{8,36}$'),
 check(not new_sales or merchant is not null)
);
insert into vave_release.gate default values;
create table vave_release.packages(
 slug text primary key check(slug ~ '^[a-z0-9-]{1,80}$'),
 title text not null, cents integer not null check(cents>0), enabled boolean not null default false,
 version text not null, checksum text not null, archive bytea not null,
 check(checksum=encode(sha256(archive),'hex')), check(octet_length(archive) between 1 and 1048576)
);
-- Copy only the seven verified 2026-12-17 artifacts. Nothing is enabled.
insert into vave_release.packages(slug,title,cents,version,checksum,archive)
select p.slug,p.title,p.price_cents,b.version_key,b.checksum,b.archive
from vave_qa.customer_packages b join public.products p on p.id=b.product_id
where b.version_key='customer-20261217' and p.status='draft' and p.currency='USD'
and (b.slug,p.price_cents,b.checksum) in (
 ('viral-hook-lab',999,'8c25ecd1df0f4addd0dc57b5580ec7e6037599fc3f08220cab275bca1a0c25b3'),
 ('carousel-reel-kit',1499,'b8465c21a2d80f0c3046701ca1f360629f9915850c831d1ed804f84bf24d06f4'),
 ('content-repurposer',1999,'9a7f5a1e9cc90e4ee2c81030743c5065bd57a52409af5c7ac350d42873425dfe'),
 ('ai-youtube-studio',2499,'fdfdee1763adad5a17d27f0d284628394c1fe20b1c3062d71098760e4fe84ea3'),
 ('ai-lead-magnet-builder',2999,'63b6621bcf16d39c40f87f85b42e1be1b0c326f49c934732c441b4b490222b3a'),
 ('ai-ugc-ad-studio',3499,'5b6f931ec6242f9de6bb55b9de27882bfca8b719ded69f941b44ff60cc2a37d7'),
 ('ai-lead-reply-assistant',3999,'5e59ed62e54c2bff01866ff8ef357a2c9e169236ffd0201d5877810eefc21062'));
do $$begin if (select count(*) from vave_release.packages)<>7 then raise exception 'Release package set mismatch';end if;end$$;
create table vave_release.partners(
 id uuid primary key default gen_random_uuid(), subject uuid unique not null, display_name text not null check(length(display_name) between 2 and 80),
 code text unique not null check(code ~ '^[a-z0-9_-]{3,64}$'),
 payout_email text not null, enabled boolean not null default false,
 status text not null default 'pending' check(status in ('pending','approved','suspended')),
 check(enabled=(status='approved'))
);
create table vave_release.referrals(
 hash text primary key check(hash ~ '^[a-f0-9]{64}$'), partner uuid not null references vave_release.partners(id),
 consent_at timestamptz not null default clock_timestamp(), expires timestamptz not null
);
create table vave_release.orders(
 id uuid primary key default gen_random_uuid(), session_hash text unique not null check(session_hash ~ '^[a-f0-9]{64}$'),
 slug text not null references vave_release.packages(slug), cents int not null check(cents>0),
 checksum text not null, merchant text not null, affiliate uuid references vave_release.partners(id),
 provider_order text unique, capture text unique, buyer_email text,
 state text not null default 'pending' check(state in ('pending','paid','refunded','review')),
 created timestamptz not null default clock_timestamp(), verified timestamptz,
 check(state<>'paid' or (capture is not null and buyer_email is not null and verified is not null)),
 check(provider_order is null or provider_order ~ '^[A-Z0-9]{8,36}$'),
 check(capture is null or capture ~ '^[A-Z0-9]{8,36}$')
);
create table vave_release.commissions(
 oid uuid primary key references vave_release.orders(id), partner uuid not null references vave_release.partners(id),
 cents int not null check(cents>=0), state text not null default 'held' check(state in ('held','approved','void','review'))
);
create table vave_release.events(
 event_id text primary key, oid uuid not null references vave_release.orders(id), kind text not null,
 created timestamptz not null default clock_timestamp()
);
create table vave_release.jobs(
 oid uuid primary key references vave_release.orders(id), state text not null default 'queued'
 check(state in ('queued','claimed','sent','review','cancelled')),
 lease uuid, lease_until timestamptz, message_id text unique,
 check((state='claimed')=(lease is not null and lease_until is not null))
);
create table vave_release.grants(
 id uuid primary key default gen_random_uuid(), oid uuid not null references vave_release.orders(id), hash text unique not null check(hash ~ '^[a-f0-9]{64}$'),
 expires timestamptz not null, consumed timestamptz, revoked timestamptz
);
create unique index release_one_active_grant on vave_release.grants(oid) where consumed is null and revoked is null;
do $$declare t text;begin
 foreach t in array array['gate','packages','partners','referrals','orders','commissions','events','jobs','grants'] loop
 execute format('alter table vave_release.%I enable row level security',t);
 execute format('revoke all on vave_release.%I from public,anon,authenticated,service_role',t);
 execute format('grant select on vave_release.%I to service_role',t);
 end loop;
end$$;
grant insert on vave_release.referrals,vave_release.orders,vave_release.commissions,vave_release.events,vave_release.jobs,vave_release.grants to service_role;
grant update on vave_release.orders,vave_release.commissions,vave_release.jobs,vave_release.grants to service_role;
-- Operator-only gate, catalog and partner approval. No sandbox identities permitted.
create function public.vave_release_rpc(action text,d jsonb default '{}'::jsonb)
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
