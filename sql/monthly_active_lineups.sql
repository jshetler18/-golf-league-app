create table public.monthly_lineups(
 team_id uuid references public.teams(id) on delete cascade,
 league_month_id uuid references public.league_months(id) on delete cascade,
 player_ids uuid[] not null check(cardinality(player_ids)=4 and array_ndims(player_ids)=1),
 primary key(team_id,league_month_id)
);
alter table public.monthly_lineups enable row level security;
revoke all on public.monthly_lineups from public,anon,authenticated;
grant select,insert,update on public.monthly_lineups to authenticated;
create policy lineup_read on public.monthly_lineups for select to authenticated using(public.is_admin() or exists(select 1 from public.profiles f join public.players p on p.id=f.player_id where f.id=auth.uid() and f.status='approved' and p.team_id=monthly_lineups.team_id));
create policy lineup_add on public.monthly_lineups for insert to authenticated with check(public.is_admin());
create policy lineup_edit on public.monthly_lineups for update to authenticated using(public.is_admin()) with check(public.is_admin());
create function public.validate_monthly_lineup() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' and (old.team_id,old.league_month_id) is distinct from (new.team_id,new.league_month_id) then raise exception 'Choose the team and month again.'; end if;
 if (select count(*) from public.players p join public.teams t on t.id=p.team_id join public.seasons s on s.id=t.season_id join public.league_months m on m.season_id=s.id where t.id=new.team_id and m.id=new.league_month_id and m.month_start>=date_trunc('month',now() at time zone 'America/New_York')::date and s.is_active and not s.is_closed and t.is_active and p.is_active and p.id=any(new.player_ids))<>4 then raise exception 'Select four different players from this team for a current or future league month.'; end if;
 return new;
end $$;
create trigger check_monthly_lineup before insert or update on public.monthly_lineups for each row execute function public.validate_monthly_lineup();
