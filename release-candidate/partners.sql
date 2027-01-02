-- Candidate only. Apply after release.sql and operator.sql, with explicit owner approval.
begin;
-- Service-role only; the server must obtain p_subject from a verified Supabase Auth user.
-- Security definer is needed for the narrow payout report; no arbitrary SQL or buyer fields.
create function public.vave_release_partner_rpc(p_subject uuid,p_action text,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p vave_release.partners%rowtype; n text; e text;
begin
 if p_subject is null then return null;end if;
 if p_action='apply' then
  if not exists(select 1 from vave_release.gate where singleton and partner_applications) then return null;end if;
  n:=trim(p_data->>'name');e:=lower(trim(p_data->>'email'));
  if n is null or length(n) not between 2 and 80 or n~'[[:cntrl:]]' or e is null or length(e)>254 or e !~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+$' then return null;end if;
  insert into vave_release.partners(subject,display_name,code,payout_email)
  values(p_subject,n,'vave-'||replace(gen_random_uuid()::text,'-',''),e) on conflict(subject) do nothing;
 end if;
 if p_action not in ('apply','report') then return null;end if;
 select * into p from vave_release.partners where subject=p_subject;
 if not found then return null;end if;
 if not p.enabled then return jsonb_build_object('status',p.status);end if;
 return jsonb_build_object('status','approved','name',p.display_name,'code',p.code,
  'sales',coalesce((select jsonb_agg(jsonb_build_object('product',o.slug,'amountCents',o.cents,'commissionCents',case when c.state='void' then 0 else c.cents end,'state',c.state,'verified',o.verified) order by o.verified desc)
   from vave_release.commissions c join vave_release.orders o on o.id=c.oid where c.partner=p.id),'[]'::jsonb),
  'payouts',coalesce((select jsonb_agg(jsonb_build_object('cutoff',cutoff,'amountCents',cents,'state',state) order by created desc) from vave_release.payouts where partner=p.id),'[]'::jsonb),
  'balanceCents',vave_release.operator_due(p.id,vave_release.operator_cutoff()),'cutoff',vave_release.operator_cutoff());
end $$;
revoke all on function public.vave_release_partner_rpc(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.vave_release_partner_rpc(uuid,text,jsonb) to service_role;
-- Owner-only approval after independently verifying identity and payout destination.
create function vave_release.operator_partner(p_id uuid,p_decision text,p_reason text) returns boolean
language plpgsql security invoker set search_path='' as $$
begin
 if p_reason is null or length(trim(p_reason)) not between 12 and 300 or p_decision is null or p_decision not in ('approve','suspend') then raise exception 'Invalid decision';end if;
 update vave_release.partners set enabled=p_decision='approve',status=case when p_decision='approve' then 'approved' else 'suspended' end
 where id=p_id and status=case when p_decision='approve' then 'pending' else 'approved' end;
 if not found then return false;end if;
 if p_decision='suspend' then update vave_release.payouts set state='cancelled' where partner=p_id and state='prepared';end if;
 insert into vave_release.operator_audit(kind,target,reason) values('partner_'||p_decision,p_id,p_reason);
 return true;
end $$;
revoke all on function vave_release.operator_partner(uuid,text,text) from public,anon,authenticated,service_role;
commit;
