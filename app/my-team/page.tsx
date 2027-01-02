'use client'

import {resolveLineup,currentKey,type Lineup} from '@/lib/monthly-lineup'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { PlayerPage } from '@/components/PlayerMobileChrome'
import { TeamRawStats } from '@/components/TeamRawStats'
import {calculateHandicap,scoreLabel} from '@/lib/handicap'

type Player={id:string;full_name:string;team_id:string|null;official_tee_color:string|null;is_active:boolean}
type PlayerAvatar={player_id:string;avatar_url:string|null}
type Team={id:string;name:string;season_id:string;captain_player_id:string|null}
type Month={id:string;month_start:string;course_name:string}
type Score={league_month_id:string;team_id:string;week_number:number;official_total:number|null;raw_stableford:number|null;status:string}
type Handicap={league_month_id:string;team_id:string;handicap_points:number}
type CupPoint={league_month_id:string;team_id:string;points:number}
type Matchup={league_month_id:string;seed_high:number;seed_low:number;team_high_id:string;team_low_id:string;winner_team_id:string|null;high_points_awarded:number|null;low_points_awarded:number|null}
type TrophyCounts={cup:number;monthly:number}
type RawRow={canonical_team_name:string;season_label:string;score_month:string;round_number?:number|null;raw_score:number|string}

function monthLabel(date:string){return new Date(date+'T12:00:00').toLocaleDateString('en-US',{month:'long',year:'numeric'})}
function scoreText(v:number|null|undefined){return v==null?'—':Number(v).toFixed(1)}
const teeLabels:Record<string,string>={turquoise:'Forward Tees',red:'Senior Tees',yellow:'Middle Tees',blue:'Back Tees',black:'Tips'}

export default function MyTeam(){
  const [loading,setLoading]=useState(true)
  const [linkedPlayer,setLinkedPlayer]=useState<Player|null>(null)
  const [team,setTeam]=useState<Team|null>(null)
  const [lineups,setLineups]=useState<Lineup[]>([])
  const [lineupError,setLineupError]=useState(false)
  const [roster,setRoster]=useState<Player[]>([])
  const [teams,setTeams]=useState<Team[]>([])
  const [months,setMonths]=useState<Month[]>([])
  const [scores,setScores]=useState<Score[]>([])
  const [handicaps,setHandicaps]=useState<Handicap[]>([])
  const [cupPoints,setCupPoints]=useState<CupPoint[]>([])
  const [matchups,setMatchups]=useState<Matchup[]>([])
  const [playerAvatars,setPlayerAvatars]=useState<Record<string,string>>({})
  const [trophies,setTrophies]=useState<Record<string,TrophyCounts>>({})
  const [rawRows,setRawRows]=useState<RawRow[]>([])
  const [seasonName,setSeasonName]=useState('')
  const [scoreCap,setScoreCap]=useState(30)
  const [handicapStandard,setHandicapStandard]=useState(27)

  useEffect(()=>{(async()=>{
    const {data:{user}}=await supabase.auth.getUser()
    if(!user){setLoading(false);return}
    const {data:profile}=await supabase.from('profiles').select('player_id').eq('id',user.id).maybeSingle()
    if(!profile?.player_id){setLoading(false);return}
    const {data:player}=await supabase.from('players').select('id,full_name,team_id,official_tee_color,is_active').eq('id',profile.player_id).maybeSingle()
    if(!player?.team_id){setLinkedPlayer((player||null) as Player|null);setLoading(false);return}
    setLinkedPlayer(player as Player)
    const {data:teamData}=await supabase.from('teams').select('id,name,season_id,captain_player_id').eq('id',player.team_id).maybeSingle()
    if(!teamData){setLoading(false);return}
    setTeam(teamData as Team)
    const [{data:seasonRow},{data:rawData}]=await Promise.all([supabase.from('seasons').select('name,standings_score_cap,handicap_standard').eq('id',teamData.season_id).maybeSingle(),supabase.from('team_raw_score_history').select('canonical_team_name,season_label,score_month,round_number,raw_score')])
    setSeasonName(seasonRow?.name||'')
    setScoreCap(Number(seasonRow?.standings_score_cap||30))
    setHandicapStandard(Number(seasonRow?.handicap_standard||27))
    setRawRows((rawData||[]) as RawRow[])

    const [{data:rosterData},{data:teamDataAll},{data:monthData}]=await Promise.all([
      supabase.from('players').select('id,full_name,team_id,official_tee_color,is_active').eq('season_id',teamData.season_id).eq('is_active',true).order('full_name'),
      supabase.from('teams').select('id,name,season_id,captain_player_id').eq('season_id',teamData.season_id).eq('is_active',true),
      supabase.from('league_months').select('id,month_start,course_name').eq('season_id',teamData.season_id).order('month_start')
    ])
    const lineupReply=await supabase.from('monthly_lineups').select('team_id,league_month_id,player_ids').eq('team_id',teamData.id)
    setLineupError(!!lineupReply.error)
    setLineups((lineupReply.data||[]) as Lineup[])
    setRoster((rosterData||[]) as Player[])
    const {data:avatarData}=await supabase.rpc('get_league_player_avatars')
    const avatarMap:Record<string,string>={}
    ;((avatarData||[]) as PlayerAvatar[]).forEach(a=>{if(a.avatar_url)avatarMap[a.player_id]=a.avatar_url})
    setPlayerAvatars(avatarMap)
    setTeams((teamDataAll||[]) as Team[])
    setMonths((monthData||[]) as Month[])

    const [{data:champions},{data:closedSeasons},{data:allTeams}]=await Promise.all([
      supabase.from('monthly_champions').select('team_id'),
      supabase.from('seasons').select('id').eq('is_closed',true),
      supabase.from('teams').select('id,name')
    ])
    const trophyCounts:Record<string,TrophyCounts>={}
    const teamNameById=new Map(((allTeams||[]) as {id:string;name:string}[]).map(t=>[t.id,t.name]))
    const teamKey=(name:string)=>name.trim().toLowerCase()
    ;((champions||[]) as {team_id:string}[]).forEach(c=>{
      const name=teamNameById.get(c.team_id); if(!name)return
      const key=teamKey(name); trophyCounts[key]=trophyCounts[key]||{cup:0,monthly:0}; trophyCounts[key].monthly+=1
    })
    const closedIds=((closedSeasons||[]) as {id:string}[]).map(x=>x.id)
    if(closedIds.length){
      const {data:closedMonths}=await supabase.from('league_months').select('id,season_id').in('season_id',closedIds)
      const closedMonthIds=((closedMonths||[]) as {id:string;season_id:string}[]).map(m=>m.id)
      if(closedMonthIds.length){
        const {data:historicPoints}=await supabase.from('cup_points').select('league_month_id,team_id,points').in('league_month_id',closedMonthIds)
        const seasonByMonth=new Map(((closedMonths||[]) as {id:string;season_id:string}[]).map(m=>[m.id,m.season_id]))
        const totals:Record<string,Record<string,number>>={}
        ;((historicPoints||[]) as {league_month_id:string;team_id:string;points:number}[]).forEach(r=>{
          const sid=seasonByMonth.get(r.league_month_id); if(!sid)return
          totals[sid]=totals[sid]||{}; totals[sid][r.team_id]=(totals[sid][r.team_id]||0)+Number(r.points||0)
        })
        Object.values(totals).forEach(teamTotals=>{
          const entries=Object.entries(teamTotals).sort((a,b)=>b[1]-a[1]); if(!entries.length)return
          const winnerName=teamNameById.get(entries[0][0]); if(!winnerName)return
          const key=teamKey(winnerName); trophyCounts[key]=trophyCounts[key]||{cup:0,monthly:0}; trophyCounts[key].cup+=1
        })
      }
    }
    setTrophies(trophyCounts)

    const monthIds=(monthData||[]).map(m=>m.id)
    if(monthIds.length){
      const [{data:scoreData},{data:handicapData},{data:cupData},{data:matchData}]=await Promise.all([
        supabase.from('weekly_scores').select('league_month_id,team_id,week_number,official_total,raw_stableford,status').in('league_month_id',monthIds).eq('status','approved'),
        supabase.from('monthly_team_handicaps').select('league_month_id,team_id,handicap_points').in('league_month_id',monthIds),
        supabase.from('cup_points').select('league_month_id,team_id,points').in('league_month_id',monthIds),
        supabase.from('week4_matchups').select('league_month_id,seed_high,seed_low,team_high_id,team_low_id,winner_team_id,high_points_awarded,low_points_awarded').in('league_month_id',monthIds)
      ])
      setScores((scoreData||[]) as Score[])
      setHandicaps((handicapData||[]) as Handicap[])
      setCupPoints((cupData||[]) as CupPoint[])
      setMatchups((matchData||[]) as Matchup[])
    }
    setLoading(false)
  })()},[])

  const selectedMonth=useMemo(()=>{
    if(!months.length)return null
    // Compare month keys, not the first day of each month against today's date.
    // Otherwise November 2 incorrectly selects December 1 as the next upcoming month.
    const currentMonth=currentKey()
    const current=months.find(m=>m.month_start.slice(0,7)===currentMonth)
    if(current)return current
    const past=months.filter(m=>m.month_start.slice(0,7)<currentMonth)
    return past.length?past[past.length-1]:months[0]
  },[months])

  const activeIds=team&&selectedMonth&&!lineupError?resolveLineup(team.id,roster.filter(p=>p.team_id===team.id).map(p=>p.id),months,selectedMonth.id,lineups).ids:[]
  const monthInfo=useMemo(()=>{
    if(!team||!selectedMonth)return null
    const monthScores=scores.filter(s=>s.league_month_id===selectedMonth.id&&s.status==='approved'&&s.week_number<=3)
    const myScores=scores.filter(s=>s.league_month_id===selectedMonth.id&&s.team_id===team.id).sort((a,b)=>a.week_number-b.week_number)
    const mySeedScores=myScores.filter(s=>s.week_number<=3)
    const teamRows=teams.map(t=>({id:t.id,total:monthScores.filter(s=>s.team_id===t.id).reduce((a,s)=>a+Number(s.official_total||0),0)})).sort((a,b)=>b.total-a.total)
    const myMonthlyRank=Math.max(1,teamRows.findIndex(r=>r.id===team.id)+1)
    const monthHandicap=handicaps.find(h=>h.league_month_id===selectedMonth.id&&h.team_id===team.id)?.handicap_points
    const latest=myScores.length?myScores[myScores.length-1]:null
    const matchup=matchups.find(m=>m.league_month_id===selectedMonth.id&&(m.team_high_id===team.id||m.team_low_id===team.id))||null
    const opponentId=matchup?(matchup.team_high_id===team.id?matchup.team_low_id:matchup.team_high_id):null
    const opponent=teams.find(t=>t.id===opponentId)?.name||null
    const teamPoints=matchup?(matchup.team_high_id===team.id?matchup.high_points_awarded:matchup.low_points_awarded):null
    const opponentPoints=matchup?(matchup.team_high_id===team.id?matchup.low_points_awarded:matchup.high_points_awarded):null
    return {myScores,mySeedScores,myMonthlyRank,monthHandicap:monthHandicap==null?null:Number(monthHandicap),latest,matchup,opponent,teamPoints,opponentPoints}
  },[team,selectedMonth,teams,scores,handicaps,matchups,scoreCap])

  const cupInfo=useMemo(()=>{
    if(!team)return {rank:null,total:0}
    const totals=teams.map(t=>({id:t.id,total:cupPoints.filter(p=>p.team_id===t.id).reduce((a,p)=>a+Number(p.points||0),0)})).sort((a,b)=>b.total-a.total)
    const rank=totals.findIndex(x=>x.id===team.id)
    return {rank:rank<0?null:rank+1,total:totals.find(x=>x.id===team.id)?.total||0}
  },[team,teams,cupPoints])

  if(loading)return <PlayerPage title=""><div className="card">Loading your team…</div></PlayerPage>
  if(!linkedPlayer||!team)return <PlayerPage title=""><div className="card my-team-empty"><h2>Team link needed</h2><p>Your account has not been linked to a league player/team yet. Ask the league administrator to link your account.</p></div></PlayerPage>

  return <PlayerPage title="">
    <div className="my-team-hero card">
      <div><div className="eyebrow">Team</div><select className="my-team-select" value={team.id} onChange={e=>{const next=teams.find(t=>t.id===e.target.value);if(next)setTeam(next)}} aria-label="Select team">{teams.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></div>
    </div>

    <div className="my-team-stats">
      <div className="card my-team-stat"><small>Monthly Position</small><strong>{monthInfo?`#${monthInfo.myMonthlyRank}`:'—'}</strong><span>{selectedMonth?monthLabel(selectedMonth.month_start):'No month set'}</span></div>
      <div className="card my-team-stat"><small>Cup Position</small><strong>{cupInfo.rank?`#${cupInfo.rank}`:'—'}</strong><span>{cupInfo.total} Cup points</span></div>
      <div className="card my-team-stat"><small>Monthly Handicap</small><strong>{monthInfo?.monthHandicap==null?'—':`${monthInfo.monthHandicap>=0?'+':''}${monthInfo.monthHandicap.toFixed(1)}`}</strong><span>Applied to each round</span></div>
      <div className="card my-team-stat"><small>Latest Round</small><strong>{scoreText(monthInfo?.latest?.official_total==null?null:Math.min(Number(monthInfo.latest.official_total),scoreCap))}</strong><span>{monthInfo?.latest?`Week ${monthInfo.latest.week_number}`:'No score yet'}</span></div>
    </div>

    <div className="my-team-grid">
      <div className="card">
        <div className="section-title compact"><div><div className="eyebrow">Current month</div><h2>{selectedMonth?monthLabel(selectedMonth.month_start):'League Month'}</h2></div></div>
        {selectedMonth?<><p className="my-team-course">⛳ <strong>{selectedMonth.course_name}</strong></p><div style={{marginTop:12}}><h3 style={{fontSize:"1rem",marginBottom:10}}>Current Month Team Scores</h3><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontVariantNumeric:"tabular-nums"}}><thead><tr><th scope="col" style={{textAlign:"left",padding:"8px 4px",borderBottom:"1px solid var(--border, #d1d5db)"}}>Week</th><th scope="col" style={{textAlign:"center",padding:"8px 4px",borderBottom:"1px solid var(--border, #d1d5db)"}}>Raw Score</th><th scope="col" style={{textAlign:"center",padding:"8px 4px",borderBottom:"1px solid var(--border, #d1d5db)"}}>Adjusted Score</th></tr></thead><tbody>{[1,2,3,4].map(w=>{const s=monthInfo?.myScores.find(x=>x.week_number===w);return <tr key={w}><th scope="row" style={{textAlign:"left",padding:"10px 4px",fontWeight:500,borderBottom:"1px solid var(--border, #e5e7eb)"}}>Week {w}</th><td style={{textAlign:"center",padding:"10px 4px",borderBottom:"1px solid var(--border, #e5e7eb)"}}>{scoreText(s?.raw_stableford)}</td><td style={{textAlign:"center",padding:"10px 4px",fontWeight:700,borderBottom:"1px solid var(--border, #e5e7eb)"}}>{scoreText(s?.official_total)}</td></tr>})}</tbody></table></div></div></>:<p className="muted">Monthly setup has not been entered yet.</p>}
        <Link href="/results" className="my-team-link">View Monthly Standings ›</Link>
      </div>

      <div className="card">
        <div className="section-title compact"><div><div className="eyebrow">Week 4</div><h2>Match Play</h2></div></div>
        {!monthInfo?.matchup?<p className="muted">This team's Week 4 matchup has not been set yet.</p>:<div className="cup-match-card-v1256 my-team-cup-match-v1296"><div className="cup-seed-banner-v1256">#{monthInfo.matchup.seed_high} Seed <span>HEAD TO HEAD</span> #{monthInfo.matchup.seed_low} Seed</div><div className="cup-head-to-head-v1256"><div className={`cup-fighter-v1256 ${monthInfo.matchup.winner_team_id===team.id?'winner':''}`}><strong>{team.name}</strong><b>{monthInfo.teamPoints==null?'—':monthInfo.teamPoints.toLocaleString()}</b><small>Cup Points</small>{monthInfo.matchup.winner_team_id===team.id&&<em>🏆 WINNER</em>}</div><div className="cup-vs-badge-v1256">VS</div><div className={`cup-fighter-v1256 ${monthInfo.matchup.winner_team_id&&monthInfo.matchup.winner_team_id!==team.id?'winner':''}`}><strong>{monthInfo.opponent||'Opponent'}</strong><b>{monthInfo.opponentPoints==null?'—':monthInfo.opponentPoints.toLocaleString()}</b><small>Cup Points</small>{monthInfo.matchup.winner_team_id&&monthInfo.matchup.winner_team_id!==team.id&&<em>🏆 WINNER</em>}</div></div>{!monthInfo.matchup.winner_team_id&&<div className="cup-pending-v1256">Matchup Pending</div>}</div>}
        <Link href="/cup#match-play" className="my-team-link">View Match Play ›</Link>
      </div>
    </div>

    <div className="card my-team-championships">
      <div className="section-title compact"><div><div className="eyebrow">Championships</div><h2>{team.name} Championships</h2></div></div>
      <div className="my-team-championship-grid">
        <div className="my-team-championship-box"><span className="trophy trophy-cup" aria-hidden="true">🏆</span><div><strong>{trophies[team.name.trim().toLowerCase()]?.cup||0}</strong><small>Cup Championships</small></div></div>
        <div className="my-team-championship-box"><span className="trophy trophy-monthly" aria-hidden="true">🏆</span><div><strong>{trophies[team.name.trim().toLowerCase()]?.monthly||0}</strong><small>Monthly Championships</small></div></div>
      </div>
    </div>

    <div className="card my-team-raw-score-card">
      {(()=>{const calc=calculateHandicap(rawRows.filter(r=>r.canonical_team_name.trim().toLowerCase()===team.name.trim().toLowerCase()&&(!['team smolnik','team shingler'].includes(team.name.trim().toLowerCase())||r.score_month.slice(0,7)>='2026-11')).map(r=>({score:Number(r.raw_score),season_label:r.season_label,score_month:r.score_month,round_number:r.round_number})),handicapStandard);return <div className="handicap-history-v1369 my-team-handicap-performance-v1370">
        <div className="eyebrow">Handicap Performance</div>
        <h3>{calc.available>=12?'Best 10 of Last 12 Raw Scores':'Recent Raw Scores'}</h3>
        <p className="muted">{calc.method}</p>
        <div className="handicap-average-v1369"><span>Handicap Raw Scoring Average:</span><strong>{calc.average==null?'Not Yet Available':calc.average.toFixed(2)}</strong></div>
        <div className="handicap-score-chips-v1369">{calc.recent.map((r,i)=>{const out=calc.excluded.includes(r);return <span className={out?'not-counted':''} key={`${r.score_month}-${r.round_number}-${i}`}><small>{scoreLabel(r)}</small><strong>{r.score.toFixed(1)}</strong><em>{out?'Not Counted':'Counted'}</em></span>})}</div>
      </div>})()}
      <div className="section-title compact"><div><div className="eyebrow">Raw Score Statistics <span className="raw-score-disclaimer">(Handicaps are not factored in)</span></div><h2>{team.name} Scoring History</h2></div></div>
      <TeamRawStats rows={rawRows} teamName={team.name} currentSeason={seasonName}/>
    </div>

    <div className="card">
      <div className="section-title compact"><div><div className="eyebrow">{selectedMonth?monthLabel(selectedMonth.month_start):'Roster'}</div><h2>{team.name} · Active Four</h2></div></div>
      {activeIds.length!==4&&<p>{lineupError?'Could not load lineup.':'The active four have not been selected yet.'}</p>}
      <div className="my-team-roster">{roster.filter(p=>p.team_id===team.id&&activeIds.length===4&&activeIds.includes(p.id)).sort((a,b)=>(a.id===team.captain_player_id?-1:b.id===team.captain_player_id?1:a.full_name.localeCompare(b.full_name))).map(p=><div key={p.id} className="my-team-player"><span className="my-team-avatar">{playerAvatars[p.id]?<img src={playerAvatars[p.id]} alt={`${p.full_name} profile`}/>:<span aria-hidden="true">👤</span>}</span><div><strong>{p.full_name}{p.id===team.captain_player_id&&<span className="captain-mark-v1357"> (C)</span>}</strong><small className="my-team-tee">{p.official_tee_color&&<span className={`tee-square tee-${p.official_tee_color.toLowerCase()}`} aria-hidden="true"></span>}<span>{p.official_tee_color?(teeLabels[p.official_tee_color.toLowerCase()]||`${p.official_tee_color} Tees`):'Tee not set'}</span></small></div></div>)}</div>
    </div>
  </PlayerPage>
}
