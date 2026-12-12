begin;
do $qa$
declare p record; o uuid; h text; tag text:=replace(gen_random_uuid()::text,'-',''); n integer:=0; mapped text;
begin
 for p in select id,slug,price_cents,currency,storage_path from public.products where status='draft' loop
  if p.storage_path is distinct from 'qa-release/'||p.slug||'.zip' then raise exception 'Wrong package mapping: %',p.slug;end if;
  if not exists(select 1 from storage.objects so join storage.buckets b on b.id=so.bucket_id where so.bucket_id='products' and b.public=false and so.name=p.storage_path) then raise exception 'Missing private object';end if;
  insert into public.orders(product_id,amount_cents,currency,status,provider_order_id,provider_capture_id,verified_at) values(p.id,p.price_cents,p.currency,'paid','qa-map-'||tag||p.slug,'qa-cap-'||tag||p.slug,now()) returning id into o;
  h:=md5(tag||p.slug)||md5(tag||p.slug||'map');
  insert into public.download_grants(order_id,token_hash,expires_at) values(o,h,clock_timestamp()+interval '2 minutes');
  select pr.storage_path into mapped from public.orders ord join public.products pr on pr.id=ord.product_id where ord.id=o;
  if mapped is distinct from p.storage_path then raise exception 'Order resolves wrong package';end if;
  if not vave_qa.consume_synthetic_grant(o,h) then raise exception 'Synthetic authorization failed';end if;
  if vave_qa.consume_synthetic_grant(o,h) then raise exception 'Repeated authorization accepted';end if;
  n:=n+1;
 end loop;
 if n<>7 then raise exception 'Expected seven draft products';end if;
end $qa$;
select 'PASS: seven mapped products, private object existence, synthetic order resolution and single-use authorization' as result;
rollback;