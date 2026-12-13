begin;
do $qa$
declare s uuid; expired uuid; c uuid; c2 uuid; tag text:=replace(gen_random_uuid()::text,'-',''); h text; h2 text; blocked boolean;
begin
 h:=md5(tag)||md5(tag||'confirm');h2:=md5(tag||'exp')||md5(tag||'expired');
 insert into vave_qa.subscribers(email,confirmation_token_hash,confirmation_expires_at) values('qa-'||tag||'@example.invalid',h,now()+interval '1 hour') returning id into s;
 insert into vave_qa.subscribers(email,confirmation_token_hash,requested_at,confirmation_expires_at) values('qa-exp-'||tag||'@example.invalid',h2,now()-interval '2 hours',now()-interval '1 hour') returning id into expired;
 insert into vave_qa.campaigns(campaign_code,approved_at) values('qa-'||tag,now()) returning id into c;
 insert into vave_qa.campaigns(campaign_code) values('qa-unapproved-'||tag) returning id into c2;
 blocked:=false;begin insert into vave_qa.email_queue(campaign_id,subscriber_id) values(c,s);exception when raise_exception or check_violation then blocked:=true;end;if not blocked then raise exception 'Pending subscriber queued';end if;
 if vave_qa.confirm_synthetic_subscription(null) or vave_qa.confirm_synthetic_subscription('invalid') or vave_qa.confirm_synthetic_subscription(repeat('f',64)) then raise exception 'Invalid token accepted';end if;
 if vave_qa.confirm_synthetic_subscription(h2) then raise exception 'Expired token accepted';end if;
 if not vave_qa.confirm_synthetic_subscription(h) then raise exception 'Confirmation failed';end if;
 if vave_qa.confirm_synthetic_subscription(h) then raise exception 'Token replay accepted';end if;
 if not exists(select 1 from vave_qa.subscribers where id=s and status='confirmed' and confirmation_token_hash is null) then raise exception 'Confirmation state wrong';end if;
 blocked:=false;begin insert into vave_qa.email_queue(campaign_id,subscriber_id) values(c2,s);exception when raise_exception or check_violation then blocked:=true;end;if not blocked then raise exception 'Unapproved campaign queued';end if;
 insert into vave_qa.email_queue(campaign_id,subscriber_id) values(c,s);
 blocked:=false;begin insert into vave_qa.email_queue(campaign_id,subscriber_id) values(c,s);exception when unique_violation then blocked:=true;end;if not blocked then raise exception 'Duplicate queued';end if;
 update vave_qa.subscribers set status='unsubscribed',unsubscribed_at=now(),confirmation_token_hash=null where id=s;
 if not exists(select 1 from vave_qa.email_queue where campaign_id=c and subscriber_id=s and status='suppressed_test') then raise exception 'Unsubscribe did not suppress';end if;
 if vave_qa.confirm_synthetic_subscription(h) then raise exception 'Opt-out reversed by replay';end if;
 update vave_qa.campaigns set approved_at=now() where id=c2;
 blocked:=false;begin insert into vave_qa.email_queue(campaign_id,subscriber_id) values(c2,s);exception when raise_exception or check_violation then blocked:=true;end;if not blocked then raise exception 'Opted-out subscriber queued';end if;
 blocked:=false;begin insert into vave_qa.subscribers(email,confirmation_token_hash,confirmation_expires_at) values('real@example.com',repeat('a',64),now()+interval '1 hour');exception when check_violation then blocked:=true;end;if not blocked then raise exception 'Real address accepted';end if;
end $qa$;
select 'PASS: synthetic newsletter consent, token validity, expiry, replay prevention, campaign approval, deduplication and unsubscribe suppression' as result;
rollback;