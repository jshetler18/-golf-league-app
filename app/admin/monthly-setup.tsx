'use client'
import { useEffect,useMemo,useState } from 'react'
import { supabase } from '@/lib/supabase'
import {calculateHandicap,scoreLabel,type HandicapScore} from '@/lib/handicap'

type Team={id:string;name:string;captain_player_id:string|null}
type Player={id:string;team_id:string|null;full_name:string;official_tee_color:string|null}
type CourseTee={color:string;yardage:string}
type CourseProfile={
 id:string;course_name:string;course_location:string|null;bonus_hole_1:number|null;bonus_hole_2:number|null;bonus_birdie_value:number;
 elevation_ft:number;stimp_options:string[];gimmie_feet:number;wind:string;greens:string;fairways:string;game_mode:string;course_type:string;realism:string;mulligans:boolean;
 pins_week_1:string;pins_week_2:string;pins_week_3:string;pins_week_4:string
}
type MonthRow={id:string;month_start:string;course_profile_id:string|null}

const months=[['2026-11-01','November'],['2026-12-01','December'],['2027-01-01','January'],['2027-02-01','February'],['2027-03-01','March'],['2027-04-01','April']]
const teeLevels=[
 {key:'turquoise',label:'Forward'},{key:'red',label:'Senior'},{key:'yellow',label:'Middle'},{key:'blue',label:'Back'},{key:'black',label:'Tips'},
]
const teeColors=['Black','Blue','Gold','Green','Orange','Purple','Red','Turquoise','Gray','White','Yellow']
const defaultPins:Record<number,string>={1:'Thursday',2:'Friday',3:'Saturday',4:'Sunday'}
const pinDayOptions=['Thursday','Friday','Saturday','Sunday']
const normalizeOfficial=(color:string|null)=>{const c=(color||'').toLowerCase();if(c==='green')return 'yellow';if(c==='gray')return 'blue';return c}

export default function MonthlySetup({seasonId,teams,players}:{seasonId:string;teams:Team[];players:Player[]}){
 const [mode,setMode]=useState<'courses'|'months'>('courses')
 const [profiles,setProfiles]=useState<CourseProfile[]>([])
 const [profileId,setProfileId]=useState('')
 const [course,setCourse]=useState('');const [courseLocation,setCourseLocation]=useState('')
 const [b1,setB1]=useState(11);const [b2,setB2]=useState(12);const [bonus,setBonus]=useState(.1)
 const [pins,setPins]=useState<Record<number,string>>({...defaultPins})
 const [elevation,setElevation]=useState(2000);const [gimmie,setGimmie]=useState(5);const [wind,setWind]=useState('None');const [greens,setGreens]=useState('Medium');const [fairways,setFairways]=useState('Medium');const [mulligans,setMulligans]=useState(false);const [realism,setRealism]=useState('Force Realistic')
 const [courseTees,setCourseTees]=useState<Record<string,CourseTee>>({})
 const [monthStart,setMonthStart]=useState(months[0][0]);const [monthId,setMonthId]=useState('');const [assignedProfileId,setAssignedProfileId]=useState('')
 const [handicaps,setHandicaps]=useState<Record<string,string>>({});const [playerTeeLevels,setPlayerTeeLevels]=useState<Record<string,string>>({})
 const [msg,setMsg]=useState('')
 const [handicapStandard,setHandicapStandard]=useState(27)
 const [standardDraft,setStandardDraft]=useState('27')
 const [rawHistory,setRawHistory]=useState<Record<string,HandicapScore[]>>({})
 const [publishedMonthId,setPublishedMonthId]=useState('')
 const [publishing,setPublishing]=useState(false)

 const activePlayers=useMemo(()=>players.filter(p=>p.team_id),[players])
 const playersByTeam=useMemo(()=>teams.map(team=>({team,players:activePlayers.filter(p=>p.team_id===team.id).sort((a,b)=>(a.id===team.captain_player_id?-1:b.id===team.captain_player_id?1:a.full_name.localeCompare(b.full_name)))})).filter(g=>g.players.length),[teams,activePlayers])

 async function loadProfiles(selectId?:string){
   const {data,error}=await supabase.from('course_profiles').select('*').order('course_name')
   if(error){setMsg(error.message);return}
   const list=(data||[]) as CourseProfile[];setProfiles(list)
   if(selectId!==undefined)setProfileId(selectId)
 }
 useEffect(()=>{loadProfiles()},[])
 useEffect(()=>{if(!seasonId)return;(async()=>{
   const [{data:s},{data:r}]=await Promise.all([
     supabase.from('seasons').select('handicap_standard').eq('id',seasonId).single(),
     supabase.from('team_raw_score_history').select('canonical_team_name,season_label,score_month,round_number,raw_score').order('score_month',{ascending:false}).order('round_number',{ascending:false})
   ])
   const std=Number(s?.handicap_standard||27);setHandicapStandard(std);setStandardDraft(String(std))
   const by:Record<string,HandicapScore[]>={}
   ;(r||[]).forEach((x:any)=>{const k=String(x.canonical_team_name||'').trim().toLowerCase();if(['team smolnik','team shingler'].includes(k)&&String(x.score_month).slice(0,7)<'2026-11')return;(by[k]??=[]).push({score:Number(x.raw_score),season_label:x.season_label,score_month:x.score_month,round_number:x.round_number})})
   // The two rebuilt teams start fresh in November 2026. Include approved new-season
   // submissions directly, even before the historical score table is synchronized.
   const {data:rebuiltTeams}=await supabase.from('teams').select('id,name').eq('season_id',seasonId).in('name',['Team Smolnik','Team Shingler'])
   if(rebuiltTeams?.length){
     const ids=rebuiltTeams.map(t=>t.id)
     const {data:approved}=await supabase.from('round_score_submissions').select('team_id,league_month_id,week_number,raw_stableford,bonus_points').in('team_id',ids).eq('status','approved')
     const monthIds=[...new Set((approved||[]).map(x=>x.league_month_id))]
     const {data:leagueMonths}=monthIds.length?await supabase.from('league_months').select('id,month_start').in('id',monthIds):{data:[]}
     const monthById=new Map((leagueMonths||[]).map(m=>[m.id,String(m.month_start).slice(0,10)]))
     const teamById=new Map(rebuiltTeams.map(t=>[t.id,t.name.toLowerCase()]))
     for(const score of approved||[]){
       const k=teamById.get(score.team_id),ym=monthById.get(score.league_month_id)
       if(!k||!ym||ym<'2026-11-01')continue
       const entries=by[k]??=[]
       const existing=entries.find(x=>x.score_month.slice(0,7)===ym.slice(0,7)&&Number(x.round_number)===Number(score.week_number))
       const row={score:Number(score.raw_stableford||0),score_month:ym,round_number:Number(score.week_number),season_label:'2026-2027'}
       if(existing)Object.assign(existing,row);else entries.push(row)
     }
   }
   setRawHistory(by)
 })()},[seasonId])
 async function saveHandicapStandard(){const n=Number(standardDraft);if(!Number.isFinite(n)||n<=0){setMsg('Enter a valid handicap standard.');return};const {error}=await supabase.from('seasons').update({handicap_standard:n}).eq('id',seasonId);if(error){setMsg(error.message);return};setHandicapStandard(n);setMsg(`Handicap standard updated to ${n}. All recommendations have been recalculated.`)}

 function resetCourse(){
   setProfileId('');setCourse('');setCourseLocation('');setB1(11);setB2(12);setBonus(.1);setPins({...defaultPins});setElevation(2000);setGimmie(5);setWind('None');setGreens('Medium');setFairways('Medium');setMulligans(false);setRealism('Force Realistic');setCourseTees({});setMsg('')
 }
 async function loadProfile(id:string){
   setProfileId(id);setMsg('')
   if(!id){resetCourse();return}
   const p=profiles.find(x=>x.id===id);if(!p)return
   setCourse(p.course_name);setCourseLocation(p.course_location||'');setB1(p.bonus_hole_1||11);setB2(p.bonus_hole_2||12);setBonus(Number(p.bonus_birdie_value))
   setPins({1:p.pins_week_1||'Thursday',2:p.pins_week_2||'Friday',3:p.pins_week_3||'Saturday',4:p.pins_week_4||'Sunday'})
   setElevation(p.elevation_ft);setGimmie(p.gimmie_feet);setWind(p.wind);setGreens(p.greens||'Medium');setFairways(p.fairways||'Medium');setMulligans(p.mulligans);setRealism(p.realism||'Force Realistic')
   const {data:tees}=await supabase.from('course_profile_tee_boxes').select('tee_level,course_tee_color,yardage').eq('course_profile_id',id)
   setCourseTees(Object.fromEntries((tees||[]).map(t=>[t.tee_level,{color:t.course_tee_color,yardage:String(t.yardage)}])))
 }
 async function saveCourse(){
   if(!course.trim()){setMsg('Enter the course name first.');return}
   if(b1===b2){setMsg('Choose two different bonus holes.');return}
   const incomplete=teeLevels.filter(l=>courseTees[l.key]&&(!courseTees[l.key].color.trim()||!courseTees[l.key].yardage))
   if(incomplete.length){setMsg('Each course tee entry needs both a tee color/name and yardage.');return}
   setMsg('Saving course…')
   const payload={course_name:course.trim(),course_location:courseLocation.trim()||null,bonus_hole_1:b1,bonus_hole_2:b2,bonus_birdie_value:bonus,elevation_ft:elevation,stimp_options:['10','11'],gimmie_feet:gimmie,wind,greens,fairways,game_mode:'Scramble',course_type:'Parkland Soft, Bentgrass',realism,mulligans,pins_week_1:pins[1],pins_week_2:pins[2],pins_week_3:pins[3],pins_week_4:pins[4],updated_at:new Date().toISOString()}
   let id=profileId
   if(id){
     const {error}=await supabase.from('course_profiles').update(payload).eq('id',id);if(error){setMsg(error.message);return}
   }else{
     const {data,error}=await supabase.from('course_profiles').insert(payload).select('id').single();if(error){setMsg(error.message);return};id=data.id;setProfileId(id)
   }
   const teeRows=teeLevels.filter(l=>courseTees[l.key]?.color.trim()&&courseTees[l.key]?.yardage).map(l=>({course_profile_id:id,tee_level:l.key,course_tee_color:courseTees[l.key].color.trim(),yardage:Number(courseTees[l.key].yardage),updated_at:new Date().toISOString()}))
   if(teeRows.length){const {error}=await supabase.from('course_profile_tee_boxes').upsert(teeRows,{onConflict:'course_profile_id,tee_level'});if(error){setMsg(error.message);return}}
   const used=teeRows.map(r=>r.tee_level);const unused=teeLevels.filter(l=>!used.includes(l.key)).map(l=>l.key)
   if(unused.length)await supabase.from('course_profile_tee_boxes').delete().eq('course_profile_id',id).in('tee_level',unused)
   await loadProfiles(id);setMsg('Course setup saved. You can now assign this course to any league month.')
 }

 async function loadMonth(){
   if(!seasonId)return;setMsg('')
   const {data:m}=await supabase.from('league_months').select('id,month_start,course_profile_id').eq('season_id',seasonId).eq('month_start',monthStart).maybeSingle()
   if(!m){setMonthId('');setAssignedProfileId('');setHandicaps({});setPlayerTeeLevels({});setPublishedMonthId('');return}
   const x=m as MonthRow;setMonthId(x.id);setAssignedProfileId(x.course_profile_id||'')
   const [{data:h},{data:ct},{data:ta},{data:publication}]=await Promise.all([
     supabase.from('monthly_team_handicaps').select('team_id,handicap_points').eq('league_month_id',x.id),
     supabase.from('course_tee_boxes').select('tee_level,course_tee_color,yardage').eq('league_month_id',x.id),
     supabase.from('tee_assignments').select('player_id,tee_color,yardage').eq('league_month_id',x.id),
     supabase.from('handicap_publications').select('league_month_id').eq('league_month_id',x.id).maybeSingle()
   ])
   const savedHandicaps=Object.fromEntries((h||[]).map(v=>[v.team_id,String(v.handicap_points)]))
   const isPublished=Boolean(publication?.league_month_id)
   // For an unpublished month, stale/partial handicap rows should not override the current
   // calculated recommendations. A complete saved draft is preserved; otherwise every
   // eligible team starts with its current recommendation and ineligible teams remain NA.
   if(isPublished || (h||[]).length===teams.length){
     setHandicaps(savedHandicaps)
   }else{
     const recommended:Record<string,string>={}
     for(const team of teams){
       const calc=calculateHandicap(rawHistory[team.name.trim().toLowerCase()]||[],handicapStandard)
       if(calc.recommended!=null)recommended[team.id]=String(calc.recommended)
     }
     setHandicaps(recommended)
   }
   const saved:Record<string,string>={}
   for(const a of (ta||[])){const match=(ct||[]).find(v=>v.course_tee_color.trim().toLowerCase()===String(a.tee_color||'').trim().toLowerCase()&&Number(v.yardage)===Number(a.yardage));if(match)saved[a.player_id]=match.tee_level}
   setPlayerTeeLevels(saved)
   setPublishedMonthId(publication?.league_month_id||'')
 }
 useEffect(()=>{if(mode==='months')loadMonth()},[mode,seasonId,monthStart])

 async function profileTees(id:string){
   const {data}=await supabase.from('course_profile_tee_boxes').select('tee_level,course_tee_color,yardage').eq('course_profile_id',id)
   return data||[]
 }
 async function saveMonth(){
   if(!assignedProfileId){
     if(!monthId){setMsg('This month does not currently have a course assigned.');return}
     setMsg('Removing course from month…')
     const {error}=await supabase.from('league_months').delete().eq('id',monthId)
     if(error){setMsg(`Course assignment was not removed: ${error.message}`);return}
     setMonthId('');setAssignedProfileId('');setHandicaps({});setPlayerTeeLevels({});setMonthTees({})
     setMsg(`${months.find(m=>m[0]===monthStart)?.[1]} is now unassigned. It will no longer appear in Monthly Settings until a course is assigned.`)
     return
   }
   const cp=profiles.find(p=>p.id===assignedProfileId);if(!cp){setMsg('Course setup could not be found.');return}
   setMsg('Assigning course to month…')
   const payload={season_id:seasonId,month_start:monthStart,course_profile_id:cp.id,course_name:cp.course_name,course_location:cp.course_location,bonus_hole_1:cp.bonus_hole_1,bonus_hole_2:cp.bonus_hole_2,bonus_birdie_value:cp.bonus_birdie_value,elevation_ft:cp.elevation_ft,stimp_options:cp.stimp_options,gimmie_feet:cp.gimmie_feet,wind:cp.wind,greens:cp.greens,fairways:cp.fairways,game_mode:cp.game_mode||'Scramble',course_type:cp.course_type||'Parkland Soft, Bentgrass',realism:cp.realism||'Force Realistic',mulligans:cp.mulligans,pins_week_1:cp.pins_week_1,pins_week_2:cp.pins_week_2,pins_week_3:cp.pins_week_3,pins_week_4:cp.pins_week_4,round_pin_days:[cp.pins_week_1,cp.pins_week_2,cp.pins_week_3,cp.pins_week_4]}
   let id=monthId
   if(id){const {error}=await supabase.from('league_months').update(payload).eq('id',id);if(error){setMsg(error.message);return}}
   else{const {data,error}=await supabase.from('league_months').insert(payload).select('id').single();if(error){setMsg(error.message);return};id=data.id;setMonthId(id)}
   const pts=await profileTees(cp.id)
   await supabase.from('course_tee_boxes').delete().eq('league_month_id',id)
   if(pts.length){const {error}=await supabase.from('course_tee_boxes').insert(pts.map(t=>({league_month_id:id,tee_level:t.tee_level,course_tee_color:t.course_tee_color,yardage:t.yardage})));if(error){setMsg(error.message);return}}
   const hs=teams.filter(t=>handicaps[t.id]!==undefined&&handicaps[t.id]!=='NA').map(t=>({league_month_id:id,team_id:t.id,handicap_points:Number(handicaps[t.id])}))
   const na=teams.filter(t=>(handicaps[t.id]??'NA')==='NA').map(t=>t.id)
   if(na.length)await supabase.from('monthly_team_handicaps').delete().eq('league_month_id',id).in('team_id',na)
   if(hs.length){const {error}=await supabase.from('monthly_team_handicaps').upsert(hs,{onConflict:'league_month_id,team_id'});if(error){setMsg(error.message);return}}
   const teeMap=Object.fromEntries(pts.map(t=>[t.tee_level,t]))
   const assignments=activePlayers.map(p=>{const level=playerTeeLevels[p.id]??normalizeOfficial(p.official_tee_color);const tee=teeMap[level];return tee?{league_month_id:id,player_id:p.id,tee_color:tee.course_tee_color,yardage:tee.yardage}:null}).filter(Boolean)
   await supabase.from('tee_assignments').delete().eq('league_month_id',id)
   if(assignments.length){const {error}=await supabase.from('tee_assignments').insert(assignments as any);if(error){setMsg(error.message);return}}
   await loadMonth();setMsg(`${cp.course_name} is assigned to ${months.find(m=>m[0]===monthStart)?.[1]}.`)
 }


 async function saveHandicapDraft(){
   if(!monthId){setMsg('Save the month assignment before saving handicap drafts.');return false}
   const rows=teams.filter(t=>(handicaps[t.id]??'NA')!=='NA').map(t=>({league_month_id:monthId,team_id:t.id,handicap_points:Number(handicaps[t.id])}))
   const na=teams.filter(t=>(handicaps[t.id]??'NA')==='NA').map(t=>t.id)
   if(na.length){const {error}=await supabase.from('monthly_team_handicaps').delete().eq('league_month_id',monthId).in('team_id',na);if(error){setMsg(error.message);return false}}
   if(rows.length){const {error}=await supabase.from('monthly_team_handicaps').upsert(rows,{onConflict:'league_month_id,team_id'});if(error){setMsg(error.message);return false}}
   const label=months.find(m=>m[0]===monthStart)?.[1]||'Selected month'
   setMsg(`${label} handicap draft saved. Players will not see these changes until you confirm and publish them.`)
   return true
 }

 async function useAllRecommendations(){
   const next={...handicaps}
   for(const team of teams){const calc=calculateHandicap(rawHistory[team.name.trim().toLowerCase()]||[],handicapStandard);if(calc.recommended!=null)next[team.id]=String(calc.recommended)}
   setHandicaps(next)
   setMsg('All available recommended handicaps have been loaded. Review them, then save the draft or publish when ready.')
 }

 async function resetMonthHandicaps(){
   if(!monthId){setMsg('Save the month assignment before resetting handicaps.');return}
   const label=months.find(m=>m[0]===monthStart)?.[1]||'selected month'
   const wasPublished=publishedMonthId===monthId
   const warning=wasPublished
     ? `Reset published ${label} handicaps? This will remove the published handicap snapshot from the player Team Handicaps page and clear the saved ${label} handicap selections. Historical scores and calculations will not be changed.`
     : `Reset ${label} handicap draft? This will clear the saved ${label} handicap selections and reload the current calculated recommendations. Historical scores and calculations will not be changed.`
   if(!window.confirm(warning))return
   setPublishing(true);setMsg(`Resetting ${label} handicaps…`)
   try{
     const {data:{session}}=await supabase.auth.getSession();if(!session)throw new Error('Please sign in again.')
     const r=await fetch('/api/handicaps/reset',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({seasonId,monthId})})
     const out=await r.json();if(!r.ok)throw new Error(out.error||'Unable to reset handicaps.')
     setPublishedMonthId('')
     const recommended:Record<string,string>={}
     for(const team of teams){const calc=calculateHandicap(rawHistory[team.name.trim().toLowerCase()]||[],handicapStandard);if(calc.recommended!=null)recommended[team.id]=String(calc.recommended)}
     setHandicaps(recommended)
     setMsg(`${label} handicaps have been reset. Current recommendations are loaded again. Historical scoring data was not changed.`)
   }catch(e:any){setMsg(e?.message||'Unable to reset handicaps.')}finally{setPublishing(false)}
 }

 async function publishHandicaps(){
   if(!monthId){setMsg('Save the month assignment before publishing handicaps.');return}
   const unavailable=teams.filter(t=>(handicaps[t.id]??'NA')==='NA')
   setPublishing(true);setMsg('Saving final handicaps and publishing them to players…')
   try{
     const saved=await saveHandicapDraft();if(!saved)return
     const {data:{session}}=await supabase.auth.getSession();if(!session)throw new Error('Please sign in again.')
     const snapshot=teams.map(team=>{const calc=calculateHandicap(rawHistory[team.name.trim().toLowerCase()]||[],handicapStandard);const selected=handicaps[team.id]??'NA';return {team_id:team.id,team_name:team.name,average:calc.average,recommended:calc.recommended,handicap:selected==='NA'?null:Number(selected),method:calc.method,recent:calc.recent.map(r=>({...r,counted:!calc.excluded.includes(r)}))}})
     const r=await fetch('/api/handicaps/publish',{signal:AbortSignal.timeout(45000),method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`},body:JSON.stringify({seasonId,monthId,monthStart,standard:handicapStandard,snapshot})})
     const out=await r.json();if(!r.ok)throw new Error(out.error||'Unable to publish handicaps.')
     setPublishedMonthId(monthId);const naNote=unavailable.length?` ${unavailable.map(t=>t.name).join(', ')} ${unavailable.length===1?'is':'are'} published as Not Yet Available.`:'';setMsg(`${months.find(m=>m[0]===monthStart)?.[1]} handicaps are now published on the Team Handicaps page.${naNote} ${out.sent||0} player notification${out.sent===1?'':'s'} sent.`)
   }catch(e:any){
     const {data:publication}=await supabase.from('handicap_publications').select('league_month_id,published_at').eq('league_month_id',monthId).maybeSingle()
     if(publication){setPublishedMonthId(monthId);setMsg('A published handicap snapshot exists. Refresh to verify the latest values before publishing again. Notification delivery could not be confirmed.')}
     else setMsg('Publication could not be confirmed. Refresh and check the publication status before retrying. '+(e?.message||''))
   }finally{setPublishing(false)}
 }

 const assignedProfile=profiles.find(p=>p.id===assignedProfileId)
 const [monthTees,setMonthTees]=useState<Record<string,CourseTee>>({})
 useEffect(()=>{(async()=>{if(!assignedProfileId){setMonthTees({});return};const rows=await profileTees(assignedProfileId);setMonthTees(Object.fromEntries(rows.map(t=>[t.tee_level,{color:t.course_tee_color,yardage:String(t.yardage)}])))})()},[assignedProfileId])
 const selectedTeeLevel=(p:Player)=>playerTeeLevels[p.id]??normalizeOfficial(p.official_tee_color)

 return <section>
   <div className="section-title"><div><h2>League Courses &amp; Monthly Setup</h2><p className="muted">Build each course once, then assign it to the month it will be played.</p></div></div>
   <div className="card">
     <div className="admin-course-tabs-v1366">
       <button className={`btn ${mode==='courses'?'primary':''}`} onClick={()=>{setMode('courses');setMsg('')}}>Course Setup</button>
       <button className={`btn ${mode==='months'?'primary':''}`} onClick={()=>{setMode('months');setMsg('')}}>Assign Courses to Months</button>
     </div>

     {mode==='courses'&&<>
       <h3>Course Setup</h3><p className="muted">Set up the course completely without choosing a league month. You can reuse this course in any season or month.</p>
       <div className="form-grid">
         <label className="field">Saved Course<select value={profileId} onChange={e=>loadProfile(e.target.value)}><option value="">+ New Course</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.course_name}{p.course_location?` — ${p.course_location}`:''}</option>)}</select></label>
         <label className="field">Course Name<input value={course} onChange={e=>setCourse(e.target.value)} placeholder="Course name"/></label>
         <label className="field">Course Location<input value={courseLocation} onChange={e=>setCourseLocation(e.target.value)} placeholder="City, State"/></label>
         <label className="field">Bonus Par-3 Hole #1<select value={b1} onChange={e=>setB1(Number(e.target.value))}>{[11,12,13,14,15,16,17,18].map(n=><option key={n}>{n}</option>)}</select></label>
         <label className="field">Bonus Par-3 Hole #2<select value={b2} onChange={e=>setB2(Number(e.target.value))}>{[11,12,13,14,15,16,17,18].map(n=><option key={n}>{n}</option>)}</select></label>
         <label className="field">Bonus Birdie Value<input type="number" step="0.1" value={bonus} onChange={e=>setBonus(Number(e.target.value))}/></label>
       </div>
       <h3>Weekly Pin Settings</h3><div className="form-grid">{[1,2,3,4].map(w=><label className="field" key={w}>Week {w} Pins<select value={pins[w]} onChange={e=>setPins(v=>({...v,[w]:e.target.value}))}>{pinDayOptions.map(day=><option key={day}>{day}</option>)}</select></label>)}</div>
       <h3>Simulator Settings</h3><div className="form-grid">
         <label className="field">Elevation (ft)<input type="number" value={elevation} onChange={e=>setElevation(Number(e.target.value))}/></label>
         <label className="field">Stimp<input value="10 or 11 — team choice" disabled/></label>
         <label className="field">Gimmies (ft)<input type="number" value={gimmie} onChange={e=>setGimmie(Number(e.target.value))}/></label>
         <label className="field">Game Mode<select value="Scramble" disabled><option>Scramble</option></select></label><label className="field">Course Type<select value="Parkland Soft, Bentgrass" disabled><option>Parkland Soft, Bentgrass</option></select></label><label className="field">Wind<input value={wind} onChange={e=>setWind(e.target.value)}/></label><label className="field">Greens<select value={greens} onChange={e=>setGreens(e.target.value)}><option>Medium</option><option>Normal</option></select></label><label className="field">Fairways<select value={fairways} onChange={e=>setFairways(e.target.value)}><option>Medium</option><option>Normal</option></select></label>
         <label className="field">Mulligans<select value={mulligans?'on':'off'} onChange={e=>setMulligans(e.target.value==='on')}><option value="off">Off</option><option value="on">On</option></select></label><label className="field">Realism<select value={realism} onChange={e=>setRealism(e.target.value)}><option value="Force Realistic">Force Realistic</option></select></label>
       </div>
       <h3>Course Tee Boxes &amp; Yardages</h3><p className="muted">Map each league tee level to this course's actual tee color and yardage.</p>
       <div className="course-tee-grid-v1344">{teeLevels.map(l=><div className="course-tee-row-v1344" key={l.key}><strong>{l.label}</strong><label className="field">Course Tee Color<select value={courseTees[l.key]?.color||''} onChange={e=>setCourseTees(v=>({...v,[l.key]:{color:e.target.value,yardage:v[l.key]?.yardage||''}}))}><option value="">Select color</option>{teeColors.map(c=><option key={c}>{c}</option>)}</select></label><label className="field">Yardage<input type="number" value={courseTees[l.key]?.yardage||''} onChange={e=>setCourseTees(v=>({...v,[l.key]:{color:v[l.key]?.color||'',yardage:e.target.value}}))}/></label></div>)}</div>
       <p><button className="btn" onClick={saveCourse}>{profileId?'Save Course Changes':'Save New Course'}</button></p>
     </>}

     {mode==='months'&&<>
       <h3>Assign Courses to Months</h3><p className="muted">Choose a league month, then select one of your fully configured courses. Its course, pin, simulator, and tee settings will be applied automatically.</p>
       <div className="form-grid">
         <label className="field">League Month<select value={monthStart} onChange={e=>setMonthStart(e.target.value)}>{months.map(m=><option key={m[0]} value={m[0]}>{m[1]}</option>)}</select></label>
         <label className="field">Course<select value={assignedProfileId} onChange={e=>{setAssignedProfileId(e.target.value);setPlayerTeeLevels({})}}><option value="">Select course</option>{profiles.map(p=><option key={p.id} value={p.id}>{p.course_name}{p.course_location?` — ${p.course_location}`:''}</option>)}</select></label>
       </div>
       {assignedProfile&&<div className="course-assignment-summary-v1366"><strong>{assignedProfile.course_name}</strong>{assignedProfile.course_location&&<small>{assignedProfile.course_location}</small>}<span>Course settings are ready to apply to {months.find(m=>m[0]===monthStart)?.[1]}.</span></div>}
       <h3>Monthly Handicap Recommendations</h3>
       <p className="muted">Recommendations use each team's recent raw scores. Review the scores below, then confirm or adjust the handicap in Team Handicaps.</p>
       <div className="handicap-standard-admin-v1369"><label className="field">Handicap Standard<input type="number" step="1" value={standardDraft} onChange={e=>setStandardDraft(e.target.value)}/></label><button className="btn" onClick={saveHandicapStandard}>Update Standard &amp; Recalculate</button></div>
       <div className="handicap-admin-team-list-v1369">{teams.map(team=>{const calc=calculateHandicap(rawHistory[team.name.trim().toLowerCase()]||[],handicapStandard);return <section className="handicap-admin-team-v1369" key={team.id}><div className="handicap-admin-head-v1369"><div><strong>{team.name}</strong><small>{calc.method}</small></div><div><small>Average</small><strong>{calc.average==null?'—':calc.average.toFixed(2)}</strong></div><div><small>Recommended</small><strong>{calc.recommended==null?'NA':`${calc.recommended>0?'+':''}${calc.recommended}`}</strong></div>{calc.recommended!=null&&<button className="btn" onClick={()=>setHandicaps(v=>({...v,[team.id]:String(calc.recommended)}))}>Use {calc.recommended>0?'+':''}{calc.recommended}</button>}</div><div className="handicap-score-chips-v1369">{calc.recent.map((r,i)=>{const out=calc.excluded.includes(r);return <span className={out?'not-counted':''} key={`${team.id}-${r.score_month}-${r.round_number}-${i}`}><small>{scoreLabel(r)}</small><strong>{r.score.toFixed(1)}</strong><em>{out?'Not Counted':'Counted'}</em></span>})}</div></section>})}</div>
       <h3>Team Handicaps</h3><p className="muted">Review the recommendations above, then confirm or adjust each whole-number handicap. Save Draft keeps your work private. Confirm &amp; Publish is the only action that updates the player Team Handicaps page.</p>
       <p><button className="btn" onClick={useAllRecommendations}>Use All Available Recommendations</button></p>
       <div className="form-grid">{teams.map(t=><label className="field" key={t.id}>{t.name}<select value={handicaps[t.id]??'NA'} onChange={e=>setHandicaps(v=>({...v,[t.id]:e.target.value}))}><option value="NA">NA</option>{Array.from({length:21},(_,i)=>i-10).map(n=><option key={n} value={String(n)}>{n>0?`+${n}`:n}</option>)}</select></label>)}</div>
       <div className="card" style={{marginTop:16}}>
         <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'center',flexWrap:'wrap'}}><strong>{months.find(m=>m[0]===monthStart)?.[1]} Handicap Status</strong><span className={`badge ${publishedMonthId===monthId?'success':''}`}>{publishedMonthId===monthId?'Published':'Draft'}</span></div>
         <p className="muted">Save Draft as often as needed while you review the month. The player Team Handicaps page remains unchanged until you publish.</p>
         <div style={{display:'flex',gap:10,flexWrap:'wrap'}}><button className="btn" disabled={publishing||!monthId} onClick={saveHandicapDraft}>Save Draft</button><button className="btn primary" disabled={publishing||!monthId} onClick={publishHandicaps}>{publishing?'Working…':publishedMonthId===monthId?`Update & Publish ${months.find(m=>m[0]===monthStart)?.[1]} Handicaps`:`Confirm & Publish ${months.find(m=>m[0]===monthStart)?.[1]} Handicaps`}</button><button className="btn" disabled={publishing||!monthId} onClick={resetMonthHandicaps}>{publishedMonthId===monthId?`Reset Published ${months.find(m=>m[0]===monthStart)?.[1]} Handicaps`:`Reset ${months.find(m=>m[0]===monthStart)?.[1]} Handicaps`}</button></div>
         <p className="muted" style={{marginTop:10}}>Publishing saves all team handicaps, updates the player Handicap page immediately, and sends the handicap notification to players.</p>
       </div>
       <h3>Course Tee Box Key &amp; Yardages</h3><p className="muted">These are the tee boxes and yardages configured for the selected course.</p>
       {assignedProfileId?<div className="course-tee-key-admin-v1367">{teeLevels.filter(l=>monthTees[l.key]?.color&&monthTees[l.key]?.yardage).map(l=>{const tee=monthTees[l.key];return <div className="course-tee-key-row-admin-v1367" key={l.key}><span className="course-tee-key-level-admin-v1367">{l.label}</span><span className="course-tee-key-color-admin-v1367"><span className="course-tee-key-square-admin-v1367" style={{background:tee.color}}/>{tee.color}</span><strong>{Number(tee.yardage).toLocaleString()} yd</strong></div>})}</div>:<p className="muted">Select a course above to view its tee boxes and yardages.</p>}
       <h3>Player Tee Box Assignments</h3><p className="muted">Players default to their Official Tee Box. Override a player here only for this selected month.</p>
       <div className="player-team-groups-v1344">{playersByTeam.map(({team,players:roster})=><section className="player-team-group-v1344" key={team.id}><h4>{team.name}</h4><div className="table-wrap"><table><thead><tr><th>Player</th><th>Monthly Tee Box</th><th>Course Tee</th><th>Yardage</th></tr></thead><tbody>{roster.map(p=>{const level=selectedTeeLevel(p);const tee=monthTees[level];const available=teeLevels.filter(l=>monthTees[l.key]?.color&&monthTees[l.key]?.yardage);return <tr key={p.id}><td>{p.full_name}{p.id===team.captain_player_id&&<span className="captain-mark-v1357"> (C)</span>}</td><td><select value={level||''} onChange={e=>setPlayerTeeLevels(v=>({...v,[p.id]:e.target.value}))}><option value="">Not set</option>{available.map(l=><option key={l.key} value={l.key}>{l.label}</option>)}</select></td><td>{tee?.color||'—'}</td><td>{tee?.yardage?`${Number(tee.yardage).toLocaleString()} yd`:'—'}</td></tr>})}</tbody></table></div></section>)}</div>
       <p><button className="btn" onClick={saveMonth}>{!assignedProfileId&&monthId?'Remove Month Assignment':'Save Month Assignment'}</button></p>
     </>}
     {msg&&<p className="message">{msg}</p>}
   </div>
 </section>
}
