'use client'
import {useEffect,useState} from 'react'
import {supabase} from '@/lib/supabase'
import {useAdminGuard,AdminDenied} from './admin-shared'

export default function AdminPage(){
  const guard=useAdminGuard()
  const [alerts,setAlerts]=useState<{month_id:string;starts:string;blocked:string|null}[]>([])
  const [failed,setFailed]=useState(false)
  useEffect(()=>{
    if(!guard.admin)return
    let active=true
    const check=async()=>{
      const {data,error}=await supabase.rpc('admin_week4_alerts')
      if(!active)return
      setFailed(!!error)
      if(!error)setAlerts(data||[])
    }
    void check()
    const timer=setInterval(check,60000)
    window.addEventListener('focus',check)
    return ()=>{active=false;clearInterval(timer);window.removeEventListener('focus',check)}
  },[guard.admin])
  if(!guard.ready || !guard.admin)return <AdminDenied {...guard}/>
  return <div className="admin-dashboard-landing-v13134" aria-label="League administration home">
    {failed&&<p role="alert">Could not check Week 4 publication. <a href="/admin/league?panel=cup">Check Week 4 &amp; Cup</a></p>}
    {alerts.map(alert=><section key={alert.month_id} role="alert" style={{background:'#fff4d8',border:'2px solid #b76507',color:'#492900',padding:16,borderRadius:12,margin:'12px auto',maxWidth:960}}>
      <strong>{new Date(alert.starts+'T12:00:00').toLocaleDateString('en-US',{month:'long',year:'numeric'})} Week 4 matchups are waiting for you</strong>
      {alert.blocked?<p>These ties change opponents. {alert.blocked}. Apply the league tiebreaker, put the tied teams in order, confirm the order and select Generate Week 4 Matchups. Leave scores unchanged.</p>:<p>All scores are approved. Review the seeds and select Generate Week 4 Matchups.</p>}
      <a className="btn" href={'/admin/league?panel=cup&month='+alert.month_id}>League Setup &amp; Scoring → Week 4 &amp; Cup</a>
    </section>)}
  </div>
}
