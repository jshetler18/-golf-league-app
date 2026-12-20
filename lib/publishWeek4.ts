import webpush from 'web-push'
import {getVapidPublicKey} from '@/lib/vapid'
export async function publishWeek4AndNotify(admin:any,monthId:string){
 const {data:published,error}=await admin.rpc('publish_week4_matchups_if_ready',{p_month_id:monthId})
 if(error){console.error('Automatic Week 4 matchup publication failed',error);return}
 if(!published)return
 const {data:month}=await admin.from('league_months').select('month_start').eq('id',monthId).single()
 const monthName=month?.month_start?new Date(month.month_start+'T12:00:00').toLocaleDateString('en-US',{month:'long'}):'This month'
 const {data:players}=await admin.from('profiles').select('id').eq('status','approved').eq('access_type','league')
 const ids=(players||[]).map((p:any)=>p.id)
 if(!ids.length)return
 const {data:subs}=await admin.from('push_subscriptions').select('*').in('user_id',ids)
 const priv=process.env.VAPID_PRIVATE_KEY
 if(!priv){console.error('Week 4 matchups published but push key is missing');return}
 webpush.setVapidDetails(process.env.VAPID_SUBJECT||'https://www.lvvgolfsim.com',getVapidPublicKey(),priv)
 await Promise.allSettled((subs||[]).filter((s:any)=>s.endpoint&&s.p256dh&&s.auth).map(async(s:any)=>{
  try{await webpush.sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}},JSON.stringify({title:'Week 4 Matchups Are Set!',body:`${monthName}'s Week 4 head-to-head matchups are now available. Tap to view your matchups.`,url:'/cup?view=matchups',tag:`week4-matchups-${monthId}`,kind:'week4-matchups'}))}
  catch(e:any){console.error('Week 4 matchup push failed',e?.statusCode);if(e?.statusCode===404||e?.statusCode===410)await admin.from('push_subscriptions').delete().eq('id',s.id)}
 }))
}
