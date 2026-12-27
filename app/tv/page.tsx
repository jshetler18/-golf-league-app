'use client'
import {standingsOpen,watchStandingsStart} from '@/lib/standingsSchedule'

import { useEffect,useMemo,useState } from 'react'
import { supabase } from '@/lib/supabase'
import Week4TV from '@/components/Week4TV'

type Team={
 id:string
 name:string
}

type Month={
 id:string
 month_start:string
 course_name:string
}

type Score={
 team_id:string
 week_number:number
 official_total:number|null
 status:string
}

type Handicap={
 team_id:string
 handicap_points:number
}

type Matchup={
 id:string
 seed_high:number
 seed_low:number
 team_high_id:string
 team_low_id:string
 winner_team_id:string|null
 high_points_awarded:number|null
 low_points_awarded:number|null
}

export default function TVLeaderboard(){

 const [teams,setTeams]=useState<Team[]>([])
 const [months,setMonths]=useState<Month[]>([])
 const [monthId,setMonthId]=useState('')
 const [scores,setScores]=useState<Score[]>([])
 const [handicaps,setHandicaps]=useState<Handicap[]>([])
 const [matchups,setMatchups]=useState<Matchup[]>([])
 const [flash,setFlash]=useState<string|null>(null)
 const [scoreCap,setScoreCap]=useState(30)
 const [easternToday,setEasternToday]=useState('')
 const [easternHour,setEasternHour]=useState(0)

 useEffect(()=>{
  const updateDate=()=>{
   const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date())
   const value=(type:string)=>parts.find(p=>p.type===type)?.value||''
   setEasternToday(`${value('year')}-${value('month')}-${value('day')}`)
   setEasternHour(Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'2-digit',hourCycle:'h23'}).format(new Date())))
  }
  updateDate()
  const timer=window.setInterval(updateDate,1000)
  return()=>window.clearInterval(timer)
 },[])

 useEffect(()=>{
  if(!months.length||!easternToday||!teams.length)return
  let alive=true
  const selectMonth=async()=>{
   const ids=months.map(m=>m.id)
   const [pub,results,rounds]=await Promise.all([
    supabase.from('handicap_publications').select('league_month_id').in('league_month_id',ids),
    supabase.from('week4_matchups').select('league_month_id,team_high_id,team_low_id,high_points_awarded,low_points_awarded').in('league_month_id',ids),
    supabase.from('weekly_scores').select('league_month_id,team_id').in('league_month_id',ids).eq('week_number',4).eq('status','approved')
   ])
   if(!alive||pub.error||results.error||rounds.error)return
   const published=new Set((pub.data||[]).map(p=>p.league_month_id))
   let selected=months[0]
   if(easternToday.slice(0,7)<selected.month_start.slice(0,7)&&!published.has(selected.id))return
   for(const next of months.slice(1)){
    const matches=(results.data||[]).filter(r=>r.league_month_id===selected.id)
    const approved=new Set((rounds.data||[]).filter(r=>r.league_month_id===selected.id).map(r=>r.team_id))
    const covered=new Set(matches.flatMap(r=>[r.team_high_id,r.team_low_id]))
    const complete=matches.length===5&&teams.every(t=>approved.has(t.id)&&covered.has(t.id))&&matches.every(r=>r.high_points_awarded!=null&&r.low_points_awarded!=null)
    if(!complete||!published.has(next.id)||!standingsOpen(next.month_start))break
    selected=next
   }
   if(alive)setMonthId(selected.id)
  }
  selectMonth()
  const stopStartCheck=watchStandingsStart(selectMonth)
  const timer=window.setInterval(selectMonth,60000)
  return()=>{alive=false;stopStartCheck();window.clearInterval(timer)}
 },[months,easternToday,teams])

 // Periodically reload the full TV page so deployed styles and code are picked up.
 useEffect(()=>{
  const timer=window.setInterval(()=>{
   if(document.visibilityState==='visible'&&navigator.onLine)window.location.reload()
  },15*60*1000)
  return()=>window.clearInterval(timer)
 },[])

 useEffect(()=>{
  (async()=>{

   const {data:s}=await supabase
    .from('seasons')
    .select('id,standings_score_cap')
    .eq('is_active',true)
    .eq('is_closed',false)
    .limit(1)
    .maybeSingle()

   if(!s)return

   setScoreCap(
    Number(s.standings_score_cap||30)
   )

   const [{data:t},{data:m}]=
    await Promise.all([

     supabase
      .from('teams')
      .select('id,name')
      .eq('season_id',s.id)
      .eq('is_active',true),

     supabase
      .from('league_months')
      .select(
       'id,month_start,course_name'
      )
      .eq('season_id',s.id)
      .order('month_start')

    ])

   setTeams(
    (t||[]) as Team[]
   )

   setMonths(
    (m||[]) as Month[]
   )


  })()
 },[])

 useEffect(()=>{

  if(!monthId)return

  let alive=true

  const load=async()=>{

   const [
    {data:a},
    {data:b},
    {data:c}
   ]=await Promise.all([

    supabase
     .from('weekly_scores')
     .select(
      'team_id,week_number,official_total,status'
     )
     .eq(
      'league_month_id',
      monthId
     )
     .eq(
      'status',
      'approved'
     ),

    supabase
     .from('monthly_team_handicaps')
     .select(
      'team_id,handicap_points'
     )
     .eq(
      'league_month_id',
      monthId
     ),

    supabase
     .from('week4_matchups')
     .select(
      'id,seed_high,seed_low,team_high_id,team_low_id,winner_team_id,high_points_awarded,low_points_awarded'
     )
     .eq(
      'league_month_id',
      monthId
     )
     .order('seed_high')

   ])

   if(alive){

    setScores(
     (a||[]) as Score[]
    )

    setHandicaps(
     (b||[]) as Handicap[]
    )

    setMatchups(
     (c||[]) as Matchup[]
    )

   }
  }

  load()

  const channel=
   supabase
    .channel(
     'tv-'+monthId
    )

    .on(
     'postgres_changes',
     {
      event:'*',
      schema:'public',
      table:'weekly_scores',
      filter:
       `league_month_id=eq.${monthId}`
     },
     p=>{

      const n=
       (p.new||p.old) as any

      setFlash(
       n.team_id||null
      )

      load()

      setTimeout(
       ()=>setFlash(null),
       1600
      )

     }
    )

    .on(
     'postgres_changes',
     {
      event:'*',
      schema:'public',
      table:
       'monthly_team_handicaps',
      filter:
       `league_month_id=eq.${monthId}`
     },
     ()=>load()
    )

    .on(
     'postgres_changes',
     {
      event:'*',
      schema:'public',
      table:
       'week4_matchups',
      filter:
       `league_month_id=eq.${monthId}`
     },
     ()=>load()
    )

    .on(
     'postgres_changes',
     {
      event:'*',
      schema:'public',
      table:'cup_points',
      filter:
       `league_month_id=eq.${monthId}`
     },
     ()=>load()
    )

    .subscribe()

  /*
   * Backup refresh for the TV
   * in case Wi-Fi or realtime
   * briefly disconnects.
   */
  const refreshTimer=
   window.setInterval(
    ()=>{

     if(
      document.visibilityState===
       'visible' &&
      navigator.onLine
     ){
      load()
     }

    },
    60000
   )

  const recover=()=>load()

  window.addEventListener(
   'online',
   recover
  )

  document.addEventListener(
   'visibilitychange',
   recover
  )

  return()=>{

   alive=false

   window.clearInterval(
    refreshTimer
   )

   window.removeEventListener(
    'online',
    recover
   )

   document.removeEventListener(
    'visibilitychange',
    recover
   )

   supabase.removeChannel(
    channel
   )

  }

 },[monthId])

 /*
  * Determine which of Weeks
  * 1-3 is currently active.
  */
 const completedWeeks=
  [1,2,3].filter(
   w=>
    scores.some(
     s=>s.week_number===w
    )
  )

 const latestWeek=
  completedWeeks.length
   ?Math.max(
     ...completedWeeks
    )
   :1

 /*
  * IMPORTANT:
  *
  * Movement indicators do not
  * activate until EVERY active
  * team has an approved score
  * for the current week.
  */
 const currentWeekComplete=
  teams.length>0 &&
  teams.every(
   team=>
    scores.some(
     score=>
      score.team_id===
       team.id &&
      score.week_number===
       latestWeek
    )
  )

 /*
  * Calculate cumulative standings
  * through a particular week.
  */
 const calc=(
  through:number
 )=>
  teams
   .map(t=>({

    id:t.id,

    total:
     scores
      .filter(
       s=>
        s.team_id===t.id &&
        s.week_number<=
         through
      )
      .reduce(
       (a,s)=>
        a+
        Math.min(
         Number(
          s.official_total||0
         ),
         scoreCap
        ),
       0
      )

   }))
   .sort(
    (a,b)=>
     b.total-a.total ||
     a.id.localeCompare(
      b.id
     )
   )

 /*
  * Competition ranking.
  *
  * Example:
  *
  * 55.0 = Rank 1
  * 55.0 = Rank 1
  * 53.0 = Rank 3
  * 52.0 = Rank 4
  * 52.0 = Rank 4
  */
 const addRanks=(
  list:{
   id:string
   total:number
  }[]
 )=>{

  return list.map(
   row=>{

    const firstIndex=
     list.findIndex(
      x=>
       Math.round(x.total*10)===
        Math.round(row.total*10)
     )

    return{
     ...row,
     rank:
      firstIndex+1
    }

   }
  )

 }

 /*
  * Previous completed week's
  * rankings.
  */
 const prevRanks=
  useMemo(()=>{

   const map=
    new Map<
     string,
     number
    >()

   if(latestWeek>1){

    addRanks(
     calc(
      latestWeek-1
     )
    ).forEach(
     r=>{

      map.set(
       r.id,
       r.rank
      )

     }
    )

   }

   return map

  },[
   teams,
   scores,
   latestWeek,
   scoreCap
  ])

 /*
  * Current leaderboard rows.
  */
 const rows=
  useMemo(()=>{

   return addRanks(
    calc(latestWeek)
   ).map(
    base=>{

     const t=
      teams.find(
       x=>
        x.id===base.id
      )!

     const wk=(
      n:number
     )=>
      (()=>{

       const v=
        scores.find(
         s=>
          s.team_id===
           t.id &&
          s.week_number===
           n
        )?.official_total

       return v==null
        ?v
        :Math.min(
         Number(v),
         scoreCap
        )

      })()

     const h=
      handicaps.find(
       x=>
        x.team_id===
         t.id
      )?.handicap_points

     const old=
      prevRanks.get(
       t.id
      )

     /*
      * Movement only activates
      * after the entire week's
      * scores are approved.
      */
     const change=
      latestWeek>1 &&
      currentWeekComplete &&
      old!=null
       ?old-base.rank
       :0

     return{

      t,

      rank:
       base.rank,

      h:
       h==null
        ?null
        :Number(h),

      w1:wk(1),
      w2:wk(2),
      w3:wk(3),

      total:
       base.total,

      change

     }

    }
   )

  },[
   teams,
   scores,
   handicaps,
   latestWeek,
   prevRanks,
   scoreCap,
   currentWeekComplete
  ])

 const m=
  months.find(
   x=>
    x.id===monthId
  )

 const d=
  m
   ?new Date(
    m.month_start+
    'T12:00:00'
   )
   :null

 const monthLabel=
  d
   ?d
     .toLocaleDateString(
      'en-US',
      {
       month:'short'
      }
     )
     .toUpperCase()
     +' '+
     String(
      d.getFullYear()
     ).slice(-2)
   :''

 const fmt=(
  v:
   number|
   null|
   undefined
 )=>
  v==null
   ?'—'
   :Number(v)
     .toFixed(1)

 const teamName=(
  id:string
 )=>
  teams.find(
   t=>t.id===id
  )?.name||'Team'

 const w4=(
  id:string
 )=>
  (()=>{

   const v=
    scores.find(
     s=>
      s.team_id===id &&
      s.week_number===4
    )?.official_total

   return v==null
    ?v
    :Math.min(
     Number(v),
     scoreCap
    )

  })()

 // December 2026 has an earlier scheduled Week 4. Other months retain the fourth Monday.
 const week4Start=m?.month_start?(()=>{
  if(m.month_start.slice(0,7)==='2026-12')return '2026-12-21'
  const first=new Date(m.month_start.slice(0,7)+'-01T12:00:00Z')
  const offset=(8-first.getUTCDay())%7
  first.setUTCDate(1+offset+21)
  return first.toISOString().slice(0,10)
 })():''
 const showWeek4=!!m&&!!easternToday&&(easternToday>week4Start||(easternToday===week4Start&&easternHour>=8))
 if(showWeek4&&matchups.length===5)return <Week4TV month={d?.toLocaleDateString('en-US',{month:'long'})||''} teams={teams} scores={scores} handicaps={handicaps} matchups={matchups} scoreCap={scoreCap}/>

 /*
  * WEEKS 1-3
  * MONTHLY STANDINGS
  */
 return(

  <main
   className="tv-approved"
   style={{
    height:'100vh',
    minHeight:0,
    overflow:'hidden',
    padding:'10px 18px',
    boxSizing:'border-box'
   }}
  >

   <header
    className=
     "tv-approved-header"
   >

    <div
     className=
      "tv-approved-logo"
    >

     <img style={{ transform: 'scale(1.2)', transformOrigin: 'left center' }}
      src=
       "/Tom%20Krise%2019th%20Hole%20Golf%20League%20Logo%20(1).png"
      alt=
       "Tom Krise 19th Hole Golf League"
     />

    </div>

    <div
     className=
      "tv-approved-titles"
    >

     <div
      className=
       "tv-approved-league"
     >
      TOM KRISE 19TH HOLE GOLF LEAGUE
     </div>

     <h1>
      MONTHLY STANDINGS
     </h1>

    </div>

    <div
     className=
      "tv-approved-divider"
    />

    <div
     className=
      "tv-approved-meta"
    >

     <div
      className=
       "tv-approved-month"
     >
      {monthLabel}
     </div>

     <div
      className=
       "tv-approved-week"
     >
      WEEK {latestWeek} OF 4
     </div>

    </div>

   </header>

   <section
    className=
     "tv-approved-table"
    style={{
     display:'grid',
     gridTemplateRows:
      'auto repeat(10, minmax(0, 1fr))',
     height:
      'calc(100vh - 125px)',
     minHeight:0,
     overflow:'hidden'
    }}
   >

    <div
     className=
      "tv-approved-row tv-approved-head"
    >

     <span>
      RANK
     </span>

     <span>
      TEAM
     </span>

     <span>
      HANDICAP
     </span>

     <span>

      WEEK 1

      <small>
       ADJUSTED
      </small>

     </span>

     <span>

      WEEK 2

      <small>
       ADJUSTED
      </small>

     </span>

     <span>

      WEEK 3

      <small>
       ADJUSTED
      </small>

     </span>

     <span>

      TOTAL

      <small>
       ADJUSTED
      </small>

     </span>

    </div>

    {rows
     .slice(0,10)
     .map(
      r=>(

       <div
        className={
         'tv-approved-row '+
         (
          flash===r.t.id
           ?'tv-approved-flash'
           :''
         )
        }
        key={r.t.id}
       >

        <span
         className=
          "tv-approved-rank"
        >
         {r.rank}
        </span>

        <span
         className=
          "tv-approved-team"
        >
         {r.t.name.toUpperCase()}
        </span>

        <span
         className=
          "tv-approved-handicap"
        >

         {
          r.h==null
           ?'—'
           :`${Math.round(r.h)>0?'+':''}${Math.round(r.h)}`
         }

        </span>

        <span>
         {fmt(r.w1)}
        </span>

        <span>
         {fmt(r.w2)}
        </span>

        <span>
         {fmt(r.w3)}
        </span>

        {/* Center the total score; rank movement is intentionally hidden on TV 1. */}
        <span className="tv-approved-total" style={{display:'flex',alignItems:'center',justifyContent:'center',width:'100%',boxSizing:'border-box'}}>
         <b style={{display:'block',width:'100%',textAlign:'center',fontVariantNumeric:'tabular-nums'}}>{fmt(r.total)}</b>
        </span>

       </div>

      )
     )}

   </section>

  </main>

 )
}
