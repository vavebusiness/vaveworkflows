begin;
do $qa$
declare a uuid; b uuid; pending uuid; h text; tag text:=replace(gen_random_uuid()::text,'-',''); p record; o uuid; n integer:=0; total integer:=0; actual integer; rr record;
begin
 h:=md5(tag)||md5(tag||'ref');
 insert into public.affiliates(referral_code,display_name,status) values('qa-ref-'||tag,'Fictional A','sandbox_approved') returning id into a;
 insert into public.affiliates(referral_code,display_name,status) values('qa-other-'||tag,'Fictional B','sandbox_approved') returning id into b;
 insert into public.affiliates(referral_code,display_name,status) values('qa-pending-'||tag,'Fictional pending','pending') returning id into pending;
 if vave_qa.resolve_synthetic_referral(h) is not null or vave_qa.resolve_synthetic_referral('invalid') is not null then raise exception 'Unknown referral accepted';end if;
 insert into vave_qa.referrals(affiliate_id,visitor_token_hash,consent_at,expires_at) values(a,h,now(),now()+interval '7 days');
 if vave_qa.resolve_synthetic_referral(h) is distinct from a then raise exception 'Valid referral failed';end if;
 insert into vave_qa.referrals(affiliate_id,visitor_token_hash,consent_at,expires_at) values(b,h,now(),now()+interval '7 days');
 if vave_qa.resolve_synthetic_referral(h) is not null then raise exception 'Ambiguous referral accepted';end if;
 delete from vave_qa.referrals where affiliate_id=b and visitor_token_hash=h;
 insert into vave_qa.referrals(affiliate_id,visitor_token_hash,consent_at,expires_at) values(pending,repeat('b',64),now(),now()+interval '7 days');
 if vave_qa.resolve_synthetic_referral(repeat('b',64)) is not null then raise exception 'Pending affiliate accepted';end if;
 insert into vave_qa.referrals(affiliate_id,visitor_token_hash,consent_at,created_at,expires_at) values(b,repeat('c',64),now()-interval '2 hours',now()-interval '2 hours',now()-interval '1 hour');
 if vave_qa.resolve_synthetic_referral(repeat('c',64)) is not null then raise exception 'Expired referral accepted';end if;
 update public.affiliates set status='disabled' where id=a;
 if vave_qa.resolve_synthetic_referral(h) is not null then raise exception 'Disabled affiliate accepted';end if;
 update public.affiliates set status='sandbox_approved' where id=a;
 for p in select id,slug,price_cents,currency from public.products where status='draft' loop
 insert into public.orders(product_id,affiliate_id,amount_cents,currency,status,provider_order_id,provider_capture_id,verified_at) values(p.id,vave_qa.resolve_synthetic_referral(h),p.price_cents,p.currency,'paid','qa-ref-'||tag||p.slug,'qa-ref-cap-'||tag||p.slug,now()) returning id into o;
 insert into public.commissions(order_id,affiliate_id,gross_basis_cents,commission_bps) values(o,a,p.price_cents,6000) returning commission_cents into actual;
 if actual<>round(p.price_cents*0.6)::integer then raise exception 'Incorrect synthetic commission';end if;
 total:=total+actual;n:=n+1;
 end loop;
 if n<>7 then raise exception 'Expected seven products';end if;
 select * into rr from public.vave_staging_partner_report where affiliate_id=a;
 if not found or rr.qualifying_test_orders<>7 or rr.pending_test_cents<>total or rr.approved_test_cents<>0 then raise exception 'Report mismatch';end if;
 update public.orders set status='refunded' where affiliate_id=a;
 select * into rr from public.vave_staging_partner_report where affiliate_id=a;
 if rr.qualifying_test_orders<>0 or rr.pending_test_cents<>0 or rr.void_test_orders<>7 then raise exception 'Refund report mismatch';end if;
end $qa$;
select 'PASS: synthetic referral resolution, seven product commissions, aggregate reporting and refund reversal' as result;
rollback;