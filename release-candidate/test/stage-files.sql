create table vave_qa.customer_packages (
  version_key text not null check(version_key ~ '^customer-[0-9]{8}$'),
  product_id uuid not null references public.products(id),
  slug text not null check(slug ~ '^[a-z0-9-]+$'),
  archive bytea not null check(octet_length(archive) between 1 and 1048576),
  checksum text not null check(checksum=encode(sha256(archive),'hex')),
  created_at timestamptz not null default now(),
  primary key(version_key,slug), unique(version_key,product_id)
);
alter table vave_qa.customer_packages enable row level security;
revoke all on table vave_qa.customer_packages from public,anon,authenticated,service_role;
grant select on table vave_qa.customer_packages to service_role;
