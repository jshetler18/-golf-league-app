'use client'

import {useCallback,useEffect,useMemo,useRef,useState} from 'react'
import {PlayerPage} from '@/components/PlayerMobileChrome'

type LiveStatus={configured:boolean;isLive:boolean;videoId?:string;title?:string;liveHeadline?:string;liveSubtext?:string;error?:string}
type Recording={videoId:string;title:string;thumbnail?:string;publishedAt?:string;duration?:string;team?:string;month?:string;year?:number;roundNumber?:number;roundText?:string;season?:string;rawScore?:number;handicap?:number;adjustedScore?:number;showAdjustedScore?:boolean;matchupTeams?:string[];matchupScores?:{team:string;rawScore:number;handicap?:number;adjustedScore?:number}[];championshipRound?:boolean}
type ArchiveResponse={configured:boolean;recordings:Recording[];filters:{teams:string[];seasons:string[];months:string[];rounds:number[]};error?:string}
type ApprovedCard={id:string;team:string;weekNumber:number;score:number;rawScore:number;handicap:number;monthStart:string;archiveVideoId?:string;approvedAt?:string;imageUrl:string}

function monthLabelForCard(value:string){return new Date(value+'T12:00:00').toLocaleString('en-US',{month:'long',year:'numeric'})}

function handicapLabel(value:number|undefined){
  if(typeof value!=='number'||!Number.isFinite(value))return '—'
  const magnitude=Number.isInteger(value)?String(value):value.toFixed(1)
  return value>0?`+${magnitude}`:magnitude
}

function displayTeamName(name:string){
  return name.trim().replace(/\b[a-z][a-z'’\-]*/gi,word=>word.charAt(0).toUpperCase()+word.slice(1).toLowerCase())
}

function orderedMatchupScores(video:Recording){
  const scores=video.matchupScores||[]
  const order=video.matchupTeams||[]
  if(order.length<2)return scores
  const norm=(v:string)=>String(v||'').trim().toLowerCase()
  return [...scores].sort((a,b)=>{
    const ai=order.findIndex(x=>norm(x)===norm(a.team))
    const bi=order.findIndex(x=>norm(x)===norm(b.team))
    return (ai<0?999:ai)-(bi<0?999:bi)
  })
}

function durationText(value?:string){
  if(!value)return ''
  const m=value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/)
  if(!m)return ''
  const h=Number(m[1]||0),min=Number(m[2]||0),sec=Number(m[3]||0)
  return h?`${h}:${String(min).padStart(2,'0')}:${String(sec).padStart(2,'0')}`:`${min}:${String(sec).padStart(2,'0')}`
}

export default function LivePage(){
  const [status,setStatus]=useState<LiveStatus|null>(null)
  const previousLive=useRef<boolean|null>(null)
  const archiveInFlight=useRef(false)
  const archiveLoaded=useRef(false)
  const [archive,setArchive]=useState<ArchiveResponse|null>(null)
  const [archiveLoading,setArchiveLoading]=useState(true)
  const [archiveProgress,setArchiveProgress]=useState(8)
  const [team,setTeam]=useState('all'),[season,setSeason]=useState('all'),[month,setMonth]=useState('all'),[round,setRound]=useState('all'),[scoreOrder,setScoreOrder]=useState('all')
  const [activeVideo,setActiveVideo]=useState<string>('')
  const [visibleCount,setVisibleCount]=useState(25)
  useEffect(()=>setVisibleCount(25),[team,season,month,round,scoreOrder])
  const [scorecards,setScorecards]=useState<ApprovedCard[]>([])
  const [openScorecard,setOpenScorecard]=useState<string>('')
  const [scorecardImageLoaded,setScorecardImageLoaded]=useState(false)

  const loadLive=useCallback(async()=>{
    try{const res=await fetch('/api/youtube/live',{cache:'no-store'});const next:LiveStatus=await res.json();setStatus(next);if(previousLive.current===true&&!next.isLive){void loadArchive();void loadScorecards()}previousLive.current=next.isLive}
    catch{setStatus({configured:true,isLive:false,error:'Unable to check the livestream right now.'})}
  },[])
  const loadScorecards=useCallback(async()=>{try{const res=await fetch('/api/round-scorecards/approved',{cache:'no-store'});const j=await res.json();setScorecards(j.items||[])}catch{}},[])
  const loadArchive=useCallback(async()=>{
    if(archiveInFlight.current)return
    archiveInFlight.current=true
    const initial=!archiveLoaded.current
    if(initial){setArchiveLoading(true);setArchiveProgress(8)}
    const timer=initial?window.setInterval(()=>setArchiveProgress(p=>Math.min(88,p+(p<45?9:p<70?5:2))),220):undefined
    try{const res=await fetch('/api/youtube/recordings',{cache:'no-store'});const next:ArchiveResponse=await res.json();if(!next.error||!archiveLoaded.current){setArchive(next);archiveLoaded.current=!next.error}if(initial)setArchiveProgress(100)}
    catch{if(initial){setArchive({configured:true,recordings:[],filters:{teams:[],seasons:[],months:[],rounds:[]},error:'Unable to load recorded rounds right now.'});setArchiveProgress(100)}}
    finally{archiveInFlight.current=false;if(timer!==undefined)window.clearInterval(timer);if(initial)setArchiveLoading(false)}
  },[])

  useEffect(()=>{loadLive();loadArchive();loadScorecards();const timer=window.setInterval(loadLive,15000);const archiveTimer=window.setInterval(()=>{loadArchive();loadScorecards()},120000);const visible=()=>{if(document.visibilityState==='visible'){void loadLive()}};document.addEventListener('visibilitychange',visible);return()=>{window.clearInterval(timer);window.clearInterval(archiveTimer);document.removeEventListener('visibilitychange',visible)}},[loadLive,loadArchive,loadScorecards])

  const filtered=useMemo(()=>{
    const items=(archive?.recordings||[]).filter(x=>!(status?.isLive&&x.videoId===status.videoId))
    const matches=items.filter(x=>(team==='all'||x.team===team||x.matchupTeams?.includes(team)||x.matchupScores?.some(s=>s.team===team))&&(season==='all'||x.season===season)&&(month==='all'||x.month===month)&&(round==='all'||String(x.roundNumber)===round))
    if(scoreOrder==='all'){
      const approvalTime=(video:Recording)=>{
        const matched=scorecards.filter(c=>{
          if(c.archiveVideoId&&c.archiveVideoId===video.videoId)return true
          const d=new Date(c.monthStart+'T12:00:00')
          const monthName=d.toLocaleString('en-US',{month:'long'})
          const normalize=(value:string)=>value.toLowerCase().replace(/^team\\s+/,'').trim()
          return video.year===d.getFullYear()&&video.month===monthName&&video.roundNumber===c.weekNumber&&[video.team,...(video.matchupTeams||[])].some(t=>t&&normalize(t)===normalize(c.team))
        })
        const latest=Math.max(0,...matched.map(c=>Date.parse(c.approvedAt||'')||0))
        return latest||Date.parse(video.publishedAt||'')||0
      }
      return [...matches].sort((a,b)=>approvalTime(b)-approvalTime(a))
    }
    return [...matches].sort((a,b)=>{
      const aScore=typeof a.rawScore==='number'&&Number.isFinite(a.rawScore)?a.rawScore:null
      const bScore=typeof b.rawScore==='number'&&Number.isFinite(b.rawScore)?b.rawScore:null
      if(aScore===null&&bScore===null)return 0
      if(aScore===null)return 1
      if(bScore===null)return -1
      return scoreOrder==='high' ? bScore-aScore : aScore-bScore
    })
  },[archive,scorecards,status?.videoId,team,season,month,round,scoreOrder])
  const grouped=useMemo(()=>{
    const map=new Map<string,Recording[]>()
    for(const video of filtered.slice(0,visibleCount)){
      const key=video.season||'Other Recordings'
      if(!map.has(key))map.set(key,[])
      map.get(key)!.push(video)
    }
    return [...map.entries()].sort(([a],[b])=>{
      if(a==='Other Recordings')return 1
      if(b==='Other Recordings')return -1
      return b.localeCompare(a)
    })
  },[filtered,visibleCount])
  const cardsForVideo=(video:Recording)=>scorecards.filter(c=>{
    // Past scorecards uploaded in v13.87+ are linked directly to the selected YouTube recording.
    // This avoids relying on historical title/date/team parsing for old Week 4 matchups.
    // Prefer the explicit recording link. If it does not match this card, do not stop
    // here: older/historical uploads can still be recovered by month/week/team metadata.
    // This prevents one stale or incorrectly selected archive video id from hiding the
    // scorecard everywhere in Recorded Rounds.
    if(c.archiveVideoId&&c.archiveVideoId===video.videoId)return true
    const d=new Date(c.monthStart+'T12:00:00'),m=d.toLocaleString('en-US',{month:'long'}),y=d.getFullYear()
    if(video.month!==m||video.year!==y||Number(video.roundNumber)!==Number(c.weekNumber))return false

    const norm=(value:string)=>String(value||'').trim().toLowerCase()
    // Older archive labels are not perfectly consistent. Some recordings use labels such
    // as "Team Mocks" / "Team Hutzel's" while the database team is "Team Mock" /
    // "Team Hutzel". Compare a forgiving team key instead of requiring exact label text.
    const teamKey=(value:string)=>norm(value)
      .replace(/['’]s\b/g,'')
      .replace(/^team\s+/,'')
      .replace(/[^a-z0-9]+/g,' ')
      .trim()
      .replace(/s$/,'')
    const cardTeam=norm(c.team)
    const cardKey=teamKey(c.team)
    const identifiedTeams=[video.team,...(video.matchupTeams||[]),...(video.matchupScores||[]).map(x=>x.team)].filter(Boolean).map(x=>teamKey(String(x)))
    if(cardKey&&identifiedTeams.includes(cardKey))return true
    if(video.roundNumber===4&&identifiedTeams.length)return false

    // Historical Week 4 videos did not always have structured matchup-team metadata.
    // Fall back to title/round text and accept the old plural/possessive team labels too.
    const searchable=norm(`${video.title||''} ${video.roundText||''}`)
      .replace(/['’]s\b/g,'')
      .replace(/[^a-z0-9]+/g,' ')
    const shortTeam=cardTeam.replace(/^team\s+/, '').trim()
    const pluralShort=shortTeam.endsWith('s')?shortTeam:`${shortTeam}s`
    return searchable.includes(cardTeam)||
      (shortTeam.length>=3&&searchable.includes(shortTeam))||
      (pluralShort.length>=4&&searchable.includes(pluralShort))
  })
  const pendingScorecards=useMemo(()=>scorecards.filter(c=>{
    if(c.monthStart<'2026-11-01')return false
    const d=new Date(c.monthStart+'T12:00:00'),monthName=d.toLocaleString('en-US',{month:'long'})
    const normalize=(name:string)=>name.toLowerCase().replace(/^team\\s+/,'').trim()
    const archived=(archive?.recordings||[]).some(v=>(!!c.archiveVideoId&&v.videoId===c.archiveVideoId)||(v.year===d.getFullYear()&&v.month===monthName&&v.roundNumber===c.weekNumber&&[v.team,...(v.matchupTeams||[])].some(t=>t&&normalize(t)===normalize(c.team))))
    return !archived&&(team==='all'||normalize(team)===normalize(c.team))&&(season==='all'||season===`${d.getFullYear()}-${d.getFullYear()+1}`||season===`${d.getFullYear()-1}-${d.getFullYear()}`)&&(month==='all'||month===monthName)&&(round==='all'||round===String(c.weekNumber))
  }),[scorecards,archive,team,season,month,round])
  useEffect(()=>{if(!scorecards.length)return;const id=new URLSearchParams(window.location.search).get('submission');if(!id)return;const timer=setTimeout(()=>document.getElementById(`scorecard-${id}`)?.scrollIntoView({behavior:'smooth',block:'center'}),250);return()=>clearTimeout(timer)},[scorecards,archive])
  const hasFilters=team!=='all'||season!=='all'||month!=='all'||round!=='all'||scoreOrder!=='all'
  function clearFilters(){setTeam('all');setSeason('all');setMonth('all');setRound('all');setScoreOrder('all');setActiveVideo('')}

  return <PlayerPage title="">
    <div className="simple-mobile-page recorded-page-v1265">
      <div className="live-title-row-v1260"><h1>Recorded Rounds</h1></div>

      {!status&&<section className="card live-offline-card-v1260"><p>Checking the channel…</p></section>}
      {status?.isLive&&status.videoId?<section className="live-player-card-v1260 recorded-live-card-v1265">
        <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(status.videoId)}`} target="_blank" rel="noopener noreferrer" aria-label="Watch live round on YouTube" style={{display:"block",position:"relative",aspectRatio:"16 / 9",overflow:"hidden",background:"#102b20",color:"#fff"}}><img src={`https://i.ytimg.com/vi/${encodeURIComponent(status.videoId)}/hqdefault.jpg`} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/><span style={{position:"absolute",inset:0,display:"flex",alignItems:"center",justifyContent:"center",flexDirection:"column",gap:8,background:"rgba(0,0,0,.22)"}}><span style={{background:"#d00000",borderRadius:14,padding:"12px 24px",fontSize:28,lineHeight:1}}>▶</span><strong style={{background:"rgba(0,0,0,.75)",padding:"6px 12px",borderRadius:8}}>Watch Live on YouTube</strong></span></a>
        <div className="live-stream-copy-v1260"><span className="live-pulse-badge-v1260"><i/>LIVE NOW</span><h2>{status.liveHeadline||status.title||'League Round is LIVE!'}</h2>{status.liveSubtext&&status.liveSubtext!=='Tap to watch'&&<p>{status.liveSubtext}</p>}</div>
      </section>:status&&<section className="recorded-offline-v1265">
        <span className="recorded-offline-dot-v1265"/><div><strong>No live broadcasts at this time</strong><small>Past recorded rounds are available below.</small></div>
      </section>}

      <section className="recorded-archive-v1265">
        <div className="recorded-section-head-v1265"><div><h2>Round Archive</h2><p>Find a recorded round by team, season, month, round, or raw score.</p></div>{hasFilters&&<button onClick={clearFilters}>Clear Filters</button>}</div>        <div className="recorded-filters-v1265">
          <label>Team<select value={team} onChange={e=>{setTeam(e.target.value);setActiveVideo('')}}><option value="all">All Teams</option>{archive?.filters.teams.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
          <label>Season<select value={season} onChange={e=>{setSeason(e.target.value);setActiveVideo('')}}><option value="all">All Seasons</option>{archive?.filters.seasons.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
          <label>Month<select value={month} onChange={e=>{setMonth(e.target.value);setActiveVideo('')}}><option value="all">All Months</option>{archive?.filters.months.map(x=><option key={x} value={x}>{x}</option>)}</select></label>
          <label>Round<select value={round} onChange={e=>{setRound(e.target.value);setActiveVideo('')}}><option value="all">All Rounds</option>{archive?.filters.rounds.map(x=><option key={x} value={String(x)}>Round {x}</option>)}</select></label>
          <label>Raw Score<select value={scoreOrder} onChange={e=>{setScoreOrder(e.target.value);setActiveVideo('')}}><option value="all">All Scores</option><option value="high">High to Low</option><option value="low">Low to High</option></select></label>
        </div>

        {archive&&!archive.error&&<div className="recorded-count-wrap-v1319"><div className="recorded-count-v1267">{filtered.length} recorded round{filtered.length===1?'':'s'} found</div>{!hasFilters&&<div className="recorded-order-note-v1319">Videos are shown from most recent to oldest unless the filters above are used.</div>}</div>}

        {archiveLoading&&<div className="recorded-archive-loading-v1316" role="status" aria-live="polite"><div><strong>Loading Video Archive</strong><span>{archiveProgress}%</span></div><div className="recorded-archive-progress-track-v1316"><i style={{width:`${archiveProgress}%`}}/></div><small>Loading recorded rounds and score details…</small></div>}
        {!archive&&<div className="recorded-empty-v1265">Loading recorded rounds…</div>}
        {archive?.error&&<div className="recorded-empty-v1265">{archive.error}</div>}
        {archive&&!archive.error&&filtered.length===0&&<div className="recorded-empty-v1265">{hasFilters?'No recorded rounds match those filters.':'No recorded rounds have been identified yet.'}</div>}

        {pendingScorecards.length>0&&<div className="recorded-season-v1267"><h3>Approved Rounds — Video Processing</h3><div className="recorded-grid-v1265">{pendingScorecards.map(card=><article className="recorded-card-v1265" key={card.id} id={`scorecard-${card.id}`}><div className="recorded-thumb-v1267" style={{display:'flex',alignItems:'center',justifyContent:'center',flexDirection:'column',gap:8,background:'#e9eee9',color:'#365744',minHeight:170}}><strong>Video Processing</strong><small>Recording will appear automatically when available</small></div><div className="recorded-card-copy-v1265 recorded-card-copy-score-v1268"><div className="recorded-card-copy-main-v1268"><strong>{card.team}</strong><span>{monthLabelForCard(card.monthStart)} — Round {card.weekNumber}</span></div><div className="recorded-score-breakdown-v1316"><div><small>RAW SCORE</small><strong>{card.rawScore}</strong></div><div><small>HANDICAP</small><strong>{handicapLabel(card.handicap)}</strong></div><div><small>ADJUSTED</small><strong>{card.score}</strong></div></div></div><div className="recorded-scorecard-actions-v1296"><button className="recorded-scorecard-button-v1296" onClick={()=>{setScorecardImageLoaded(false);setOpenScorecard(openScorecard===card.id?'':card.id)}}>View Scorecard</button>{openScorecard===card.id&&card.imageUrl&&<div className="recorded-scorecard-image-v1296"><a href={card.imageUrl} target="_blank" rel="noreferrer"><img src={card.imageUrl} alt={`${card.team} scorecard`} style={{width:'100%'}}/></a></div>}</div></article>)}</div></div>}
        {grouped.map(([seasonName,videos])=><div className="recorded-season-v1267" key={seasonName}>
          <h3>{seasonName==='Other Recordings'?seasonName:`${seasonName} Season`}</h3>
          <div className="recorded-grid-v1265">
            {videos.map(video=><article className="recorded-card-v1265" key={video.videoId}>
              {activeVideo===video.videoId?<div className="recorded-video-v1265 recorded-active-video-v1267"><iframe src={`https://www.youtube.com/embed/${encodeURIComponent(video.videoId)}?playsinline=1&rel=0&autoplay=1`} title={`${video.team||'Recorded round'} ${video.roundText||''}`} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowFullScreen /></div>:
              <button className="recorded-thumb-v1267" onClick={()=>setActiveVideo(video.videoId)} aria-label={`Play ${video.team||video.title} ${video.roundText||''}`}>
                {video.thumbnail?<img src={video.thumbnail} alt="" loading="lazy"/>:<span className="recorded-thumb-fallback-v1267">Recorded Round</span>}
                <span className="recorded-play-v1267">▶</span>
                {durationText(video.duration)&&<span className="recorded-duration-v1267">{durationText(video.duration)}</span>}
              </button>}
              <div className={`recorded-card-copy-v1265 recorded-card-copy-score-v1268${video.matchupScores&&video.matchupScores.length>=2?' recorded-card-copy-matchup-v1321':''}`}>
                <div className="recorded-card-copy-main-v1268"><strong>{video.matchupTeams&&video.matchupTeams.length>=2?`${displayTeamName(video.matchupTeams[0])} vs ${displayTeamName(video.matchupTeams[1])}`:(video.team||video.title)}</strong>{video.month&&video.year?<><span>{video.month} {video.year}</span>{video.championshipRound?<span>Championship Round</span>:video.roundNumber&&<span>Round {video.roundNumber}</span>}</>:<>{(video.roundText||video.team)&&<span>{video.championshipRound?'Championship Round':(video.roundText||video.title)}</span>}</>}{video.season&&<small>Season {video.season}</small>}</div>
                {video.matchupScores&&video.matchupScores.length>=2?<div className="recorded-matchup-scores-v1321">{orderedMatchupScores(video).map(score=><div className={`recorded-matchup-score-card-v1321 ${video.showAdjustedScore?'is-current-v1327':'is-past-v1327'}`} key={score.team}><strong className="recorded-matchup-team-v1321">{displayTeamName(score.team)}</strong>{video.showAdjustedScore?<div className="recorded-score-breakdown-v1321"><div><small>RAW SCORE</small><strong>{Number.isInteger(score.rawScore)?score.rawScore:score.rawScore.toFixed(1)}</strong></div><div><small>HANDICAP</small><strong>{typeof score.handicap==='number'?handicapLabel(score.handicap):'—'}</strong></div><div><small>ADJUSTED</small><strong>{typeof score.adjustedScore==='number'?(Number.isInteger(score.adjustedScore)?score.adjustedScore:score.adjustedScore.toFixed(1)):'—'}</strong></div></div>:<div className="recorded-past-raw-score-v1326"><small>RAW SCORE</small><strong>{Number.isInteger(score.rawScore)?score.rawScore:score.rawScore.toFixed(1)}</strong></div>}</div>)}</div>:typeof video.rawScore==='number'&&Number.isFinite(video.rawScore)&&(video.showAdjustedScore?<div className="recorded-score-breakdown-v1316"><div><small>RAW SCORE</small><strong>{Number.isInteger(video.rawScore)?video.rawScore:video.rawScore.toFixed(1)}</strong></div><div><small>HANDICAP</small><strong>{typeof video.handicap==='number'?handicapLabel(video.handicap):'—'}</strong></div><div><small>ADJUSTED</small><strong>{typeof video.adjustedScore==='number'?(Number.isInteger(video.adjustedScore)?video.adjustedScore:video.adjustedScore.toFixed(1)):'—'}</strong></div></div>:<div className="recorded-inline-score-v1268"><small>RAW SCORE</small><strong>{Number.isInteger(video.rawScore)?video.rawScore:video.rawScore.toFixed(1)}</strong></div>)}
              </div>
              {cardsForVideo(video).length>0&&<div className="recorded-scorecard-actions-v1296">{(()=>{const matchingCards=cardsForVideo(video),showTeamNames=matchingCards.length>1;return matchingCards.map(card=><div id={`scorecard-${card.id}`} className="recorded-scorecard-item-v1296" key={card.id}><button className="recorded-scorecard-button-v1296" onClick={()=>{setScorecardImageLoaded(false);setOpenScorecard(openScorecard===card.id?'':card.id)}}>{showTeamNames?`${card.team} – View Scorecard`:'View Scorecard'}</button>{openScorecard===card.id&&<div className="recorded-scorecard-image-v1296">{!scorecardImageLoaded&&<div role="status" aria-live="polite" style={{padding:"14px 8px",textAlign:"center"}}><strong>Loading Scorecard…</strong><div style={{height:8,background:"#e5e7eb",borderRadius:99,overflow:"hidden",marginTop:10}}><div style={{width:"65%",height:"100%",background:"#16803c",borderRadius:99,animation:"pulse 1s ease-in-out infinite"}}/></div></div>}<a href={card.imageUrl} target="_blank" rel="noreferrer"><img src={card.imageUrl} alt={`${card.team} scorecard`} onLoad={()=>setScorecardImageLoaded(true)} onError={()=>setScorecardImageLoaded(true)} style={{display:scorecardImageLoaded?"block":"none"}}/></a><small>Tap the image to open it full screen and zoom.</small></div>}</div>)})()}</div>}
            </article>)}
          </div>
        </div>)}
        {filtered.length>0&&<div style={{display:'grid',gap:10,textAlign:'center',margin:'20px 0'}}><small className="muted">Showing {Math.min(visibleCount,filtered.length)} of {filtered.length} recorded rounds</small>{visibleCount<filtered.length&&<button type="button" className="btn" style={{width:'100%'}} onClick={()=>setVisibleCount(n=>n+25)}>Load More Rounds</button>}</div>}
        {filtered.some(v=>typeof v.rawScore==='number'||(v.matchupScores?.length||0)>0)&&<div className="recorded-score-note-v1267">Past-season recordings keep the original Raw Score display. Beginning with the 2026–2027 season, recorded rounds show Raw Score, that team’s monthly Handicap, and the Adjusted Score. Week 4 recordings show both teams only when the stream is explicitly labeled as a shared head-to-head round.</div>}
      </section>
    </div>
  </PlayerPage>
}
