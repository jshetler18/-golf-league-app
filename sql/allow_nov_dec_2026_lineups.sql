create or replace function public.validate_monthly_lineup() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.team_id,old.league_month_id) is distinct from (new.team_id,new.league_month_id) then raise exception 'Choose the team and month again.'; end if;
 if (select count(*) from public.players p join public.teams t on t.id=p.team_id join public.seasons s on s.id=t.season_id join public.league_months m on m.season_id=s.id where t.id=new.team_id and m.id=new.league_month_id and (m.month_start in (date '2026-11-01',date '2026-12-01') or m.month_start>=date_trunc('month',now() at time zone 'America/New_York')::date) and s.is_active and not s.is_closed and t.is_active and p.is_active and p.id=any(new.player_ids))<>4 then raise exception 'Select four different players from this team for an editable league month.'; end if;
 return new;
end $$;
