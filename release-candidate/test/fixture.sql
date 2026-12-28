-- Local substitutes for base tables, referral lookup and reversal trigger.
-- This disposable database has no Supabase accounts, sessions, production data or keys.
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema vave_qa;
grant usage on schema vave_qa to service_role;
create table public.products(
 id uuid primary key default gen_random_uuid(),slug text unique not null,title text not null,price_cents int not null check(price_cents>0),
 currency text default 'USD',status text default 'draft');
create table public.affiliates(
 id uuid primary key default gen_random_uuid(), referral_code text unique not null, display_name text not null,
 status text not null,commission_bps int default 6000);
create table public.orders(
 id uuid primary key default gen_random_uuid(),provider_order_id text unique not null,provider_capture_id text unique,
 product_id uuid references public.products(id),buyer_email text,affiliate_id uuid references public.affiliates(id),
 amount_cents int,currency text,environment text check(environment='sandbox'), status text,verified_at timestamptz);
create table public.payment_events(provider_event_id text primary key,order_id uuid references public.orders(id),event_type text,processed_at timestamptz);
create table public.commissions(order_id uuid primary key references public.orders(id),affiliate_id uuid references public.affiliates(id),
 gross_basis_cents int,commission_bps int,status text default 'sandbox_pending',
 commission_cents int generated always as (round(gross_basis_cents::numeric*commission_bps/10000)::int) stored);
create table public.download_grants(id uuid primary key default gen_random_uuid(),order_id uuid references public.orders(id),
 token_hash text unique,expires_at timestamptz,revoked_at timestamptz,consumed_at timestamptz);
create table vave_qa.referrals(visitor_token_hash text primary key,affiliate_id uuid references public.affiliates(id),
 consent_at timestamptz,created_at timestamptz default now(),expires_at timestamptz);
create function vave_qa.resolve_synthetic_referral(d text) returns uuid language sql stable as $$
 select a.id from vave_qa.referrals r join public.affiliates a on r.affiliate_id=a.id where r.visitor_token_hash=d
 and r.consent_at is not null and r.expires_at>statement_timestamp() and a.status='sandbox_approved' and a.commission_bps=6000
$$;
create function vave_qa.fixture_reversal() returns trigger language plpgsql as $$
begin
 update public.commissions set status='void' where order_id=new.id;
 update public.download_grants set revoked_at=clock_timestamp() where order_id=new.id and revoked_at is null;
 return new;
end $$;
create trigger fixture_reversal after update of status on public.orders for each row when(old.status='paid' and new.status<>'paid') execute function vave_qa.fixture_reversal();
grant select,insert,update on all tables in schema public to service_role;
grant select,insert on vave_qa.referrals to service_role;
