'use client'
import {useEffect,useState} from 'react'
import {supabase} from '@/lib/supabase'
export type Ace={id:string;player_id:string|null;player_name:string;team_name:string;achieved_on:string;course:string;par:number;hole:number;yards:number;avatar_url:string|null}
export function AceCard({row}:{row:Ace}){
 const [broken,setBroken]=useState(false)
 useEffect(()=>setBroken(false),[row.avatar_url])
 return <article style={{border:'1px solid #cfd8d2',borderRadius:12,padding:14,display:'grid',gap:12}}>
 <div style={{display:'flex',alignItems:'center',gap:12}}>{row.avatar_url&&!broken?<img src={row.avatar_url} onError={()=>setBroken(true)} alt={row.player_name} style={{width:72,height:72,borderRadius:'50%',objectFit:'cover',flexShrink:0}}/>:<div style={{width:72,height:72,borderRadius:'50%',background:'#e1ebe3',color:'#17452a',display:'grid',placeItems:'center',fontWeight:800,fontSize:24,flexShrink:0}}>{row.player_name.split(' ').map(x=>x[0]).slice(0,2).join('')}</div>}<div style={{flex:1,minWidth:0}}><strong style={{fontSize:20}}>{row.player_name}</strong><div>{row.team_name}</div><small>{new Date(row.achieved_on+'T12:00:00').toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'})}</small></div><span aria-hidden="true" style={{fontSize:28}}>🏆</span></div>
 <div style={{borderTop:'1px solid #cfd8d2',paddingTop:10}}><strong>{row.course}</strong><div style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:8,marginTop:8}}>{[['Hole','#'+row.hole],['Par',row.par],['Yards',row.yards]].map(([label,value])=><div key={label} style={{textAlign:'center'}}><small>{label}</small><div style={{fontSize:22,fontWeight:800}}>{value}</div></div>)}</div></div></article>
}
export default function HoleInOnes(){
 const [rows,setRows]=useState<Ace[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState('')
 useEffect(()=>{let active=true;(async()=>{try{const {data,error}=await supabase.from('hole_in_ones').select('*').order('achieved_on',{ascending:false});if(error)throw error;if(active)setRows(data||[])}catch(e:any){if(active)setError(e.message||'Unable to load achievements.')}finally{if(active)setLoading(false)}})();return()=>{active=false}},[])
 return <section className="card history-section-v1232"><div className="history-section-title-v1232"><span className="history-trophy-v1232">⛳</span><div><h2>Hole-in-Ones</h2><p className="muted">Celebrating our league's hole-in-one achievements.</p></div></div>{loading?<p>Loading achievements…</p>:error?<p role="alert">{error}</p>:rows.length?<div style={{display:'grid',gap:12}}>{rows.map(row=><AceCard key={row.id} row={row}/>)}</div>:<p className="muted">No hole-in-ones recorded yet.</p>}</section>
}
