CREATE OR REPLACE FUNCTION public.publish_week4_matchups_if_ready(p_month_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare v_season uuid; v_cap numeric; v_teams int; v_complete int; v_ties int; v_existing int;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_month_id::text, 2026));
 select lm.season_id,coalesce(s.standings_score_cap,30) into v_season,v_cap
 from league_months lm join seasons s on s.id=lm.season_id where lm.id=p_month_id;
 if v_season is null then return false; end if;
 select count(*) into v_teams from teams where season_id=v_season and is_active=true;
 if v_teams<>10 then return false; end if;
 select count(*) into v_existing from week4_matchups where league_month_id=p_month_id;
 if v_existing>0 then return false; end if;
 select count(*) into v_complete from (
  select t.id from teams t join weekly_scores ws on ws.team_id=t.id and ws.league_month_id=p_month_id
   and ws.week_number between 1 and 3 and ws.status='approved' and ws.official_total is not null
  where t.season_id=v_season and t.is_active=true group by t.id having count(distinct ws.week_number)=3
 ) complete;
 if v_complete<>10 then return false; end if;
 with ranked as (
  select t.id, sum(least(ws.official_total,v_cap)) as total
  from teams t join weekly_scores ws on ws.team_id=t.id and ws.league_month_id=p_month_id
   and ws.week_number between 1 and 3 and ws.status='approved'
  where t.season_id=v_season and t.is_active=true group by t.id
 ), positions as (
  select total, row_number() over(order by total desc,id) as seed,
         lag(total) over(order by total desc,id) as previous_total
  from ranked
 )
 -- Only a tie spanning two different matches can change opponents.
 select count(*) into v_ties from positions
 where seed in (3,5,7,9) and total=previous_total;
 if v_ties>0 then return false; end if;
 insert into week4_matchups(league_month_id,seed_high,seed_low,team_high_id,team_low_id)
 with ranked as (
  select t.id, row_number() over(order by sum(least(ws.official_total,v_cap)) desc,t.name asc) as seed
  from teams t join weekly_scores ws on ws.team_id=t.id and ws.league_month_id=p_month_id
   and ws.week_number between 1 and 3 and ws.status='approved'
  where t.season_id=v_season and t.is_active=true group by t.id,t.name
 )
 select p_month_id,a.seed,a.seed+1,a.id,b.id from ranked a join ranked b on b.seed=a.seed+1 where a.seed in (1,3,5,7,9);
 return true;
end; $function$;

create or replace function public.admin_week4_alerts()
returns table(month_id uuid, starts date, blocked text)
language sql stable security invoker set search_path=public as $$
 with totals as (
   select m.id mid,m.month_start dt,t.name,t.id tid,
     sum(least(w.official_total,coalesce(s.standings_score_cap,30))) total
   from seasons s join league_months m on m.season_id=s.id
   join teams t on t.season_id=s.id and t.is_active
   join weekly_scores w on w.team_id=t.id and w.league_month_id=m.id
   where s.is_active and not s.is_closed and w.status='approved'
     and w.week_number between 1 and 3 and w.official_total is not null
     and exists(select 1 from profiles where id=auth.uid() and role='admin' and status='approved')
     and not exists(select 1 from week4_matchups where league_month_id=m.id)
   group by m.id,m.month_start,t.name,t.id having count(distinct w.week_number)=3
 ), ranked as (
   select *, count(*) over(partition by mid) n,
     row_number() over(partition by mid order by total desc,name,tid) pos from totals
 ), groups_by_score as (
   select mid,dt,total,
    case when (min(pos)-1)/2<>(max(pos)-1)/2 then
      string_agg(name,', ' order by pos)||' ('||total||' points, seeds '||min(pos)||'–'||max(pos)||')'
    end issue from ranked where n=10 group by mid,dt,total
 )
 select mid,dt,string_agg(issue,' / ' order by total desc) from groups_by_score group by mid,dt
$$;
revoke all on function public.admin_week4_alerts() from public,anon;
grant execute on function public.admin_week4_alerts() to authenticated;
