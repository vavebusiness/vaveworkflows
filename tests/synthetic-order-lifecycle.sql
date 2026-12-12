-- Synthetic checkout regression only. Never call a payment provider or release a product.
begin;
do $qa$
declare p record; a uuid; o uuid; g uuid; n int:=0; expected int; paid_cents int; failed boolean; tag text; runid text:=replace(gen_random_uuid()::text,'-','');
begin
 insert into public.affiliates(referral_code,display_name,status,commission_bps)
 values('qa-flow-'||runid,'Synthetic QA partner','sandbox_approved',6000) returning id into a;
 for p in select id,slug,price_cents,currency from public.products where status='draft' loop
  tag:='qa-'||runid||'-'||p.slug;
  insert into public.orders(product_id,affiliate_id,amount_cents,currency,status,provider_order_id)
  values(p.id,a,p.price_cents,p.currency,'pending',tag) returning id into o;
  failed:=false;
  begin insert into public.commissions(order_id,affiliate_id,gross_basis_cents,commission_bps) values(o,a,p.price_cents,6000);
  exception when check_violation or raise_exception then failed:=true;end;
  if not failed then raise exception 'Unpaid commission allowed: %',p.slug;end if;
  failed:=false;
  begin insert into public.download_grants(order_id,token_hash,expires_at) values(o,md5(tag)||md5(tag||'grant'),now()+interval '2 minutes');
  exception when check_violation or raise_exception then failed:=true;end;
  if not failed then raise exception 'Unpaid grant allowed: %',p.slug;end if;
  -- Fixture evidence only. This is not a verified provider payment.
  update public.orders set status='paid',provider_capture_id=tag||'-capture',verified_at=now() where id=o;
  insert into public.payment_events(provider_event_id,order_id,event_type,processed_at) values(tag||'-event',o,'QA_SYNTHETIC_CAPTURE',now());
  failed:=false;
  begin insert into public.payment_events(provider_event_id,order_id,event_type) values(tag||'-event',o,'QA_SYNTHETIC_CAPTURE');
  exception when unique_violation then failed:=true;end;
  if not failed then raise exception 'Duplicate event accepted: %',p.slug;end if;
  insert into public.commissions(order_id,affiliate_id,gross_basis_cents,commission_bps) values(o,a,p.price_cents,6000) returning commission_cents into paid_cents;
  expected:=round(p.price_cents::numeric*0.6)::int;
  if paid_cents<>expected then raise exception 'Commission mismatch: %',p.slug;end if;
  failed:=false;
  begin insert into public.commissions(order_id,affiliate_id,gross_basis_cents,commission_bps) values(o,a,p.price_cents,6000);
  exception when unique_violation then failed:=true;end;
  if not failed then raise exception 'Duplicate commission accepted: %',p.slug;end if;
  insert into public.download_grants(order_id,token_hash,expires_at) values(o,md5(tag)||md5(tag||'grant'),now()+interval '2 minutes') returning id into g;
  if not exists(select 1 from public.download_grants where id=g and revoked_at is null) then raise exception 'Valid grant missing';end if;
  update public.orders set status='refunded' where id=o;
  if not exists(select 1 from public.commissions where order_id=o and status='void') then raise exception 'Refund did not void commission: %',p.slug;end if;
  if not exists(select 1 from public.download_grants where id=g and revoked_at is not null) then raise exception 'Refund did not revoke grant: %',p.slug;end if;
  n:=n+1;
 end loop;
 if n<>7 then raise exception 'Expected 7 draft products, got %',n;end if;
end $qa$;
select 'PASS: seven synthetic order lifecycles; unpaid blocks, duplicate event and commission blocks, correct commissions, grant creation and refund revocation' as result;
rollback;