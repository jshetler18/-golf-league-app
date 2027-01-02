'use client'
import {resolveLineup,currentKey,type Period,type Lineup} from '@/lib/monthly-lineup'
import {useEffect,useState} from 'react'
import {supabase} from '@/lib/supabase'
import {AdminDenied,AdminFrame,useAdminGuard} from '../admin-shared'
type Team={id:string;name:string;season_id?:string;captain_player_id:string|null};type Player={id:string;team_id:string|null;full_name:string;official_tee_color:string|null}
const teeOptions=[{value:'',label:'Not Set'},{value:'turquoise',label:'Forward Tees'},{value:'red',label:'Senior Tees'},{value:'yellow',label:'Middle Tees'},{value:'blue',label:'Back Tees'},{value:'black',label:'Tips'}]
export default function TeamsAdmin(){const guard=useAdminGuard();const [teams,setTeams]=useState<Team[]>([]),[players,setPlayers]=useState<Player[]>([]),[newNames,setNewNames]=useState<Record<string,string>>({}),[msg,setMsg]=useState('')
 const season=teams[0]?.season_id||''
 const [months,setMonths]=useState<Period[]>([]),[month,setMonth]=useState('')
 const [rows,setRows]=useState<Lineup[]>([])
 const [drafts,setDrafts]=useState<Record<string,string[]>>({}),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
 useEffect(()=>{
  if(!season)return
  let live=true
  async function init(){
   const [m,r]=await Promise.all([supabase.from('league_months').select('id,month_start').eq('season_id',season).order('month_start'),supabase.from('monthly_lineups').select('team_id,league_month_id,player_ids')])
   if(!live)return
   if(m.error||r.error){setNotice('Unable to load lineups. Refresh to try again.');return}
   const list=(m.data||[]) as Period[]
   setRows((r.data||[]) as Lineup[]);setMonths(list)
   setMonth(list.find(p=>p.month_start.slice(0,7)>=currentKey())?.id||list[list.length-1]?.id||'')
  }
  void init();return ()=>{live=false}
 },[season])
 const period=months.find(m=>m.id===month)

 const monthKey=period?.month_start.slice(0,7)||''
 const editable=monthKey>=currentKey()||monthKey==='2026-11'||monthKey==='2026-12'
 const [feedback,setFeedback]=useState<Record<string,string>>({})
 function changeMonth(id:string){
  if(Object.keys(drafts).length&&!window.confirm('Discard unsaved player selections and switch months?'))return
  setDrafts({});setFeedback({});setMonth(id)
 }
 async function save(teamId:string,picked:string[]){
  if(!editable||busy||picked.length!==4||!period)return
  setBusy(true)
  const message=(value:string)=>setFeedback(old=>({...old,[teamId]:value}))
  message('Saving…')
  try{
   const row={team_id:teamId,league_month_id:month,player_ids:picked}
   const {error}=await supabase.from('monthly_lineups').upsert(row,{onConflict:'team_id,league_month_id'}).select().single()
   if(error){message('Save failed. '+error.message);return}
   setRows(old=>[...old.filter(r=>r.team_id!==teamId||r.league_month_id!==month),row])
   setDrafts(old=>{const next={...old};delete next[teamId];return next})
   message('Saved for '+label(period))
  }catch{message('Could not confirm save. Refresh before trying again.')}finally{setBusy(false)}
 }
 async function load(){if(!guard.admin)return;const {data:s}=await supabase.from('seasons').select('id').eq('is_active',true).eq('is_closed',false).limit(1).maybeSingle();const {data:t}=s?.id?await supabase.from('teams').select('id,name,season_id,captain_player_id').eq('season_id',s.id).eq('is_active',true).order('name'):await supabase.from('teams').select('id,name,season_id,captain_player_id').eq('is_active',true).order('name');setTeams((t||[]) as Team[]);const ids=(t||[]).map(x=>x.id);const {data:p}=ids.length?await supabase.from('players').select('id,team_id,full_name,official_tee_color').in('team_id',ids).eq('is_active',true).order('created_at'):({data:[]} as any);setPlayers((p||[]) as Player[])}
 useEffect(()=>{load()},[guard.admin])
 async function renameTeam(id:string,current:string){const name=window.prompt('Team name',current)?.trim();if(!name||name===current)return;const {error}=await supabase.from('teams').update({name}).eq('id',id);setMsg(error?error.message:'Team name updated.');if(!error)load()}
 async function renamePlayer(id:string,current:string){const full_name=window.prompt('Player name',current)?.trim();if(!full_name||full_name===current)return;const {error}=await supabase.from('players').update({full_name}).eq('id',id);setMsg(error?error.message:'Player updated.');if(!error)load()}
 async function tee(id:string,color:string){const {error}=await supabase.from('players').update({official_tee_color:color||null}).eq('id',id);setMsg(error?error.message:'Official tee box updated.');if(!error)load()}
 async function setCaptain(team:Team,playerId:string){if(playerId&&!players.some(p=>p.id===playerId&&p.team_id===team.id)){setMsg('That player is not on this team.');return}const {error}=await supabase.from('teams').update({captain_player_id:playerId||null}).eq('id',team.id);setMsg(error?error.message:(playerId?'Team captain updated.':'Team captain cleared.'));if(!error)load()}
 async function remove(id:string,name:string){if(!window.confirm(`Remove ${name} from the permanent roster? For substitutions use the Active checkboxes. Past season history will remain saved.`))return;const team=teams.find(t=>t.captain_player_id===id);if(team){const {error:captainError}=await supabase.from('teams').update({captain_player_id:null}).eq('id',team.id);if(captainError){setMsg(captainError.message);return}}const {error}=await supabase.from('players').update({is_active:false}).eq('id',id);setMsg(error?error.message:'Player removed from active roster.');if(!error)load()}
 async function add(team:Team){const full_name=(newNames[team.id]||'').trim();if(!full_name)return;const {error}=await supabase.from('players').insert({season_id:team.season_id,team_id:team.id,full_name,is_active:true});setMsg(error?error.message:`${full_name} added to ${team.name}.`);if(!error){setNewNames(v=>({...v,[team.id]:''}));load()}}
 if(!guard.ready || !guard.admin)return <AdminDenied {...guard}/>;return <AdminFrame title="Players & Teams" description="Check four players per team and save each changed lineup. Selections carry forward until the next saved lineup.">{msg&&<p className="message">{msg}</p>}<div style={{marginBottom:18}}>
 {period?<label className="admin-captain-control-v1357">League Month
 <select disabled={busy} value={month} onChange={e=>changeMonth(e.target.value)}>{months.map(m=><option key={m.id} value={m.id}>{label(m)}</option>)}</select>
 </label>:<p role="status">{notice||'Loading league months…'}</p>}
 {period&&!editable&&<p>Past lineups are read-only.</p>}
 </div><div className="admin-team-grid">{teams.map(t=>{const teamPlayers=players.filter(p=>p.team_id===t.id).sort((a,b)=>(a.id===t.captain_player_id?-1:b.id===t.captain_player_id?1:a.full_name.localeCompare(b.full_name)));
 const {ids,source}=resolveLineup(t.id,teamPlayers.map(p=>p.id),months,month,rows)
 const draft=drafts[t.id]
 const picked=(draft||ids).filter(id=>teamPlayers.some(p=>p.id===id))
 function edit(next?:string[]){
  setFeedback(old=>({...old,[t.id]:''}))
  setDrafts(old=>{const copy={...old};if(next)copy[t.id]=next;else delete copy[t.id];return copy})
 }
 return <div className="card admin-team-card" key={t.id}><div className="admin-team-header"><div><div className="eyebrow">Active Team</div><h3>{t.name}</h3><label className="admin-captain-control-v1357">Team Captain<select value={t.captain_player_id||''} onChange={e=>setCaptain(t,e.target.value)}><option value="">Not Set</option>{teamPlayers.map(p=><option key={p.id} value={p.id}>{p.full_name}</option>)}</select></label></div><button className="btn secondary small" onClick={()=>renameTeam(t.id,t.name)}>Edit Team Name</button></div>{period&&<div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',padding:'8px 0'}} >
 <strong style={{color:picked.length===4?'#147448':'#9b4a10'}}>{picked.length} of 4 active</strong>
 <small role="status">{feedback[t.id]||(draft?'Unsaved changes':source?source.id===month?label(period):'From '+label(source):ids.length===4?'Full team':'Choose four')}</small>
 {editable&&(draft||source?.id!==month)&&<button className="btn small" disabled={busy||picked.length!==4} onClick={()=>save(t.id,picked)}>Save lineup</button>}
 {draft&&<button className="btn secondary small" disabled={busy} onClick={()=>edit()}>Cancel</button>}
 </div>}
 <div className="admin-roster-head"><span>Active · Player</span><span>Official Tee Box</span><span>Actions</span></div><div className="admin-roster-list">{teamPlayers.map(p=><div className="admin-roster-row" key={p.id}><div className="admin-player-name"><label style={{display:'flex',alignItems:'center',gap:9,minHeight:40,margin:0}}>
 {period&&<input type="checkbox" aria-label={p.full_name+' active for '+label(period)} style={{width:20,height:20,flex:'0 0 20px',margin:0,accentColor:'#147448'}} checked={picked.includes(p.id)} disabled={!editable||busy||(!picked.includes(p.id)&&picked.length>=4)} onChange={()=>edit(picked.includes(p.id)?picked.filter(id=>id!==p.id):[...picked,p.id])}/>}
 <strong>{p.full_name}{p.id===t.captain_player_id&&<span className="captain-mark-v1357"> (C)</span>}</strong></label></div><div className="admin-tee-control"><select className="tee-select" value={p.official_tee_color||''} onChange={e=>tee(p.id,e.target.value)}>{teeOptions.map(o=><option value={o.value} key={o.value}>{o.label}</option>)}</select></div><div className="admin-player-actions"><button className="btn secondary small" onClick={()=>renamePlayer(p.id,p.full_name)}>Edit Name</button><button className="btn danger small" onClick={()=>remove(p.id,p.full_name)}>Remove</button></div></div>)}</div><div className="admin-add-player"><div><strong>Add Player</strong><p className="muted">Add someone to the permanent roster.</p></div><div className="add-player"><input placeholder="Player name" value={newNames[t.id]||''} onChange={e=>setNewNames(v=>({...v,[t.id]:e.target.value}))}/><button className="btn small" onClick={()=>add(t)}>Add Player</button></div></div></div>})}</div></AdminFrame>}

function label(m:Period){return new Date(m.month_start+'T12:00:00').toLocaleDateString('en-US',{month:'long',year:'numeric'})}
