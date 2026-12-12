begin;
do $qa$
declare p record; o uuid; g uuid; h text; h2 text; wrong uuid:=gen_random_uuid(); tag text:=gen_random_uuid()::text; n integer:=0; blocked boolean;
begin
 for p in select id,slug,price_cents,currency from public.products where status='draft' loop
 insert into public.orders(product_id,amount_cents,currency,status,provider_order_id,provider_capture_id,verified_at) values(p.id,p.price_cents,p.currency,'paid','qa-'||tag||p.slug,'qa-cap-'||tag||p.slug,now()) returning id into o;
 h:=md5(tag||p.slug)||md5(tag||p.slug||'1');h2:=md5(tag||p.slug||'2')||md5(tag||p.slug||'3');
 insert into public.download_grants(order_id,token_hash,expires_at) values(o,h,clock_timestamp()+interval '2 minutes') returning id into g;
 if vave_qa.consume_synthetic_grant(wrong,h) then raise exception 'wrong order accepted'; end if;
 if vave_qa.consume_synthetic_grant(o,repeat('f',64)) then raise exception 'wrong token accepted'; end if;
 if vave_qa.consume_synthetic_grant(o,'not-a-hash') then raise exception 'invalid token accepted'; end if;
 if not vave_qa.consume_synthetic_grant(o,h) then raise exception 'first redemption failed'; end if;
 if vave_qa.consume_synthetic_grant(o,h) then raise exception 'replay accepted'; end if;
 blocked:=false;begin update public.download_grants set consumed_at=null where id=g;exception when raise_exception then blocked:=true;end;if not blocked then raise exception 'consumption reset allowed';end if;
 blocked:=false;begin update public.download_grants set expires_at=clock_timestamp()+interval '3 minutes' where id=g;exception when raise_exception then blocked:=true;end;if not blocked then raise exception 'expiry extension allowed';end if;
 insert into public.download_grants(order_id,token_hash,expires_at) values(o,h2,clock_timestamp()+interval '2 minutes');
 update public.orders set status='refunded' where id=o;
 if vave_qa.consume_synthetic_grant(o,h2) then raise exception 'refund redemption accepted'; end if;
 if exists(select 1 from public.download_grants where order_id=o and revoked_at is null) then raise exception 'unrevoked refund grant'; end if;
 blocked:=false;begin update public.download_grants set revoked_at=null where id=g;exception when raise_exception then blocked:=true;end;if not blocked then raise exception 'revocation reset allowed';end if;
 n:=n+1;
 end loop;
 if n<>7 then raise exception 'Expected seven products'; end if;
 -- Independently verify elapsed expiry using wall clock.
 select id,slug,price_cents,currency into p from public.products where slug='content-repurposer';
 insert into public.orders(product_id,amount_cents,currency,status,provider_order_id,provider_capture_id,verified_at) values(p.id,p.price_cents,p.currency,'paid','qa-exp-'||tag,'qa-exp-cap-'||tag,now()) returning id into o;
 h:=md5(tag||'expiry')||md5(tag||'expiry2');
 insert into public.download_grants(order_id,token_hash,expires_at) values(o,h,clock_timestamp()+interval '500 milliseconds');
 perform pg_sleep(0.6);
 if vave_qa.consume_synthetic_grant(o,h) then raise exception 'expired grant accepted';end if;
end $qa$;
select 'PASS: 70 seven-product assertions plus elapsed-expiry assertion' as result;
rollback;