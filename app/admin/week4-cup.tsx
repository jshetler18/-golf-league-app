'use client'

import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'

type Team={id:string;name:string}
type Month={id:string;month_start:string;course_name:string}
type Score={team_id:string;week_number:number;official_total:number|null}
type Matchup={id?:string;league_month_id:string;seed_high:number;seed_low:number;team_high_id:string;team_low_id:string;winner_team_id:string|null;high_points_awarded:number|null;low_points_awarded:number|null}

const pointMap:Record<number,[number,number]>={1:[1000,800],3:[700,600],5:[500,400],7:[300,200],9:[100,0]}

export default function Week4Cup({seasonId,teams,scoreCap}:{seasonId:string;teams:Team[];scoreCap:number}){
  const [months,setMonths]=useState<Month[]>([])
  const [monthId,setMonthId]=useState('')
  const [scores,setScores]=useState<Score[]>([])
  const [matchups,setMatchups]=useState<Matchup[]>([])
  const [msg,setMsg]=useState('')
  const [busy,setBusy]=useState(false)

  async function loadMonths(){
    if(!seasonId)return
    const {data}=await supabase.from('league_months').select('id,month_start,course_name').eq('season_id',seasonId).order('month_start')
    setMonths((data||[]) as Month[])
    if(data?.length&&!monthId)setMonthId(data.find(m=>m.id===new URLSearchParams(window.location.search).get('month'))?.id||data[0].id)
  }

  async function loadMonthData(){
    if(!monthId)return
    const [{data:s},{data:m}]=await Promise.all([
      supabase.from('weekly_scores').select('team_id,week_number,official_total').eq('status','approved').not('official_total','is',null).eq('league_month_id',monthId),
      supabase.from('week4_matchups').select('*').eq('league_month_id',monthId).order('seed_high')
    ])
    setScores((s||[]) as Score[])
    setMatchups((m||[]) as Matchup[])
  }

  useEffect(()=>{loadMonths()},[seasonId])
  useEffect(()=>{loadMonthData()},[monthId])

  const [order,setOrder]=useState<string[]>([])
  const [confirmed,setConfirmed]=useState(false)
  const seedRows=useMemo(()=>teams.map(t=>{
    const s=scores.filter(x=>x.team_id===t.id&&x.week_number<=3)
    return {team:t,played:s.length,total:Math.round(100*s.reduce((a,x)=>a+Math.min(Number(x.official_total||0),scoreCap),0))/100}
  }).sort((a,b)=>b.total-a.total||order.indexOf(a.team.id)-order.indexOf(b.team.id)||a.team.name.localeCompare(b.team.name)),[scores,teams,scoreCap,order])

  const allThree=teams.length===10&&seedRows.every(r=>r.played===3)
  const tiedPairs=seedRows.flatMap((r,i)=>i>0&&i%2===0&&r.total===seedRows[i-1].total?[`${seedRows[i-1].team.name} and ${r.team.name} (${r.total.toFixed(1)})`]:[])
  const tied=tiedPairs.length>0
  function moveUp(i:number){
    const ids=seedRows.map(r=>r.team.id)
    ids.splice(i-1,0,...ids.splice(i,1))
    setOrder(ids)
    setConfirmed(false)
  }
  const teamName=(id:string)=>teams.find(t=>t.id===id)?.name||'Team'
  const week4=(id:string)=>scores.find(s=>s.team_id===id&&s.week_number===4);const standingScore=(s:Score|undefined)=>s?.official_total==null?null:Math.min(Number(s.official_total),scoreCap)

  async function resolveTie(matchup:Matchup,winnerId:string){
    if(!matchup.id)return
    setBusy(true);setMsg('')
    const [winnerPts,loserPts]=pointMap[matchup.seed_high]
    const highWins=winnerId===matchup.team_high_id
    const highPts=highWins?winnerPts:loserPts
    const lowPts=highWins?loserPts:winnerPts
    const highPlacement=highWins?matchup.seed_high:matchup.seed_low
    const lowPlacement=highWins?matchup.seed_low:matchup.seed_high
    const {error:e1}=await supabase.from('week4_matchups').update({winner_team_id:winnerId,high_points_awarded:highPts,low_points_awarded:lowPts}).eq('id',matchup.id)
    if(e1){setBusy(false);setMsg(e1.message);return}
    const {error:e2}=await supabase.from('cup_points').upsert([
      {league_month_id:monthId,team_id:matchup.team_high_id,points:highPts,placement:highPlacement},
      {league_month_id:monthId,team_id:matchup.team_low_id,points:lowPts,placement:lowPlacement}
    ],{onConflict:'league_month_id,team_id'})
    if(e2){setBusy(false);setMsg(e2.message);return}
    if(matchup.seed_high===1){
      const {error:e3}=await supabase.from('monthly_champions').upsert({league_month_id:monthId,team_id:winnerId},{onConflict:'league_month_id'})
      if(e3){setBusy(false);setMsg(e3.message);return}
    }
    setBusy(false)
    setMsg(`${teamName(winnerId)} selected as the tiebreak winner. Cup points have been updated.`)
    await loadMonthData()
  }

  async function generate(){
    if(!allThree){setMsg('All 10 teams need Weeks 1–3 scores before Week 4 matchups can be generated.');return}
    if(tied&&!confirmed){setMsg('Confirm the tiebreak order first.');return}
    if(matchups.length && !window.confirm('Replace existing matchups and clear their recorded winners?'))return
    setBusy(true);setMsg('')
    const pairs:[[number,number],[number,number],[number,number],[number,number],[number,number]]=[[1,2],[3,4],[5,6],[7,8],[9,10]]
    const payload=pairs.map(([hi,lo])=>({league_month_id:monthId,seed_high:hi,seed_low:lo,team_high_id:seedRows[hi-1].team.id,team_low_id:seedRows[lo-1].team.id,winner_team_id:null,high_points_awarded:null,low_points_awarded:null}))
    const table=supabase.from('week4_matchups')
    const {error}=matchups.length?await table.upsert(payload,{onConflict:'league_month_id,seed_high,seed_low'}):await table.insert(payload)
    setBusy(false);setMsg(error?error.message:'Week 4 matchups generated from Weeks 1–3 standings. Cup points will now update automatically as each head-to-head matchup is completed.')
    if(!error)loadMonthData()
  }

  const month=months.find(m=>m.id===monthId)
  return <section>
    <div className="section-title"><div><h2>Week 4 Matchups & Cup Points</h2><p className="muted">Weeks 1–3 determine the seeds using the standings score cap of {scoreCap.toFixed(1)} per round. Week 4 head-to-head scores use the same cap.</p></div></div>
    {msg&&<p className="message">{msg}</p>}
    <div className="card">
      <div className="form-grid"><label className="field">Month<select value={monthId} disabled={busy} onChange={e=>{setMonthId(e.target.value);setOrder([]);setConfirmed(false);setScores([]);setMatchups([]);setMsg('')}}>{months.map(m=><option key={m.id} value={m.id}>{new Date(m.month_start+'T12:00:00').toLocaleDateString('en-US',{month:'long'})} — {m.course_name}</option>)}</select></label></div>
      {!month?<p className="muted">Save a Monthly League Setup first.</p>:<>
        <h3>Weeks 1–3 Seeding</h3>
        <div className="table-wrap"><table><thead><tr><th>Seed</th><th>Team</th><th>Rounds</th><th>Adjusted Total</th></tr></thead><tbody>{seedRows.map((r,i)=><tr key={r.team.id}><td className="rank">{i+1}</td><td>{r.team.name} {allThree&&tied&&i>0&&r.total===seedRows[i-1].total&&<button type="button" className="btn secondary small" disabled={busy} onClick={()=>moveUp(i)}>Move up</button>}</td><td>{r.played}/3</td><td><strong>{r.total.toFixed(1)}</strong></td></tr>)}</tbody></table></div>
        <p className="muted">Matchups: 1 vs 2, 3 vs 4, 5 vs 6, 7 vs 8, 9 vs 10.</p>
        {allThree&&tied&&<div className="message" role="alert">
          {!matchups.length&&<p><strong>Publication paused.</strong> {tiedPairs.join(' / ')}. These ties affect opponents. Use Move up in the table to apply the league tiebreaker without editing scores.</p>}
          <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I confirm the displayed seed order follows the league tiebreaker.</label>
        </div>}
        <button className="btn" disabled={busy||!allThree||(tied&&!confirmed)} onClick={generate}>{matchups.length?'Regenerate Week 4 Matchups':'Generate Week 4 Matchups'}</button>
      </>}
    </div>
    {matchups.length>0&&<div className="card"><div className="section-title compact"><div><h3>Week 4 Head-to-Head</h3><p className="muted">You do not need to wait for all five matchups. Each result appears as soon as both teams have a Week 4 score.</p></div><button className="btn secondary small" onClick={loadMonthData}>Refresh Results</button></div><div className="table-wrap"><table><thead><tr><th>Matchup</th><th>Higher Seed</th><th>W4 Score</th><th>Lower Seed</th><th>W4 Score</th><th>Result</th></tr></thead><tbody>{matchups.map(m=>{const hs=week4(m.team_high_id),ls=week4(m.team_low_id);const highStanding=standingScore(hs),lowStanding=standingScore(ls);const both=highStanding!=null&&lowStanding!=null;const liveWinner=both&&highStanding!==lowStanding?(highStanding > lowStanding?m.team_high_id:m.team_low_id):null;const winner=m.winner_team_id||liveWinner;const tiedScore=both&&highStanding===lowStanding;return <tr key={m.id}><td>{m.seed_high} vs {m.seed_low}</td><td>{teamName(m.team_high_id)}</td><td>{hs?.official_total==null?'—':highStanding?.toFixed(1)}</td><td>{teamName(m.team_low_id)}</td><td>{ls?.official_total==null?'—':lowStanding?.toFixed(1)}</td><td>{winner?<strong>{teamName(winner)} wins</strong>:tiedScore?<div><strong>Tied — choose winner</strong><div style={{display:'flex',gap:'.5rem',flexWrap:'wrap',marginTop:'.5rem'}}><button className="btn secondary small" disabled={busy} onClick={()=>resolveTie(m,m.team_high_id)}>{teamName(m.team_high_id)}</button><button className="btn secondary small" disabled={busy} onClick={()=>resolveTie(m,m.team_low_id)}>{teamName(m.team_low_id)}</button></div></div>:'Pending'}</td></tr>})}</tbody></table></div><p className="muted">Cup awards: 1000/800, 700/600, 500/400, 300/200, and 100/0. Completed matchup points appear on the Cup Standings immediately.</p></div>}
  </section>
}
