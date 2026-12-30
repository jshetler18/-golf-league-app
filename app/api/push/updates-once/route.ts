import {NextRequest,NextResponse} from 'next/server'
import {createClient} from '@supabase/supabase-js'
import webpush from 'web-push'
import {getVapidPublicKey} from '@/lib/vapid'
export const runtime='nodejs'
export async function POST(req:NextRequest){
 const secret=process.env.CRON_SECRET
 if(!secret||req.headers.get('authorization')!=='Bearer '+secret)return new NextResponse(null,{status:401})
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SECRET_KEY!,{auth:{persistSession:false}})
 const id='bd0e1cd9-f523-4630-8c29-d8e20353ea65'
 const {data:a}=await db.from('announcements').select('title,body').eq('id',id).eq('title','Updates').eq('audience','everyone').eq('send_push',true).is('expires_at',null).single()
 if(!a)return new NextResponse(null,{status:409})
 const {data:p}=await db.from('profiles').select('id').eq('status','approved')
 if(!p?.length)return new NextResponse(null,{status:503})
 const {data:subs}=await db.from('push_subscriptions').select('id,user_id,endpoint,auth,p256dh').in('user_id',p.map(x=>x.id))
 if(!subs?.length)return new NextResponse(null,{status:503})
 const targets=Array.from(new Map(subs.filter(s=>s.endpoint&&s.auth&&s.p256dh).map(s=>[s.endpoint,s] as const)).values())
 const payload=JSON.stringify({title:a.title,body:a.body.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim().slice(0,500),url:'/messages?message='+id,tag:'announcement-'+id,kind:'announcement'})
 webpush.setVapidDetails(process.env.VAPID_SUBJECT||'https://www.lvvgolfsim.com',getVapidPublicKey(),process.env.VAPID_PRIVATE_KEY!)
 if(targets.length!==36||!targets.some(s=>s.id==='737f7df8-5910-4c26-af77-605dcdc00b85'))return new NextResponse(null,{status:409})
 const {data:claim,error}=await db.from('announcement_resend_receipts').update({claimed_at:new Date().toISOString()}).eq('announcement_id',id).is('claimed_at',null).gt('expires_at',new Date().toISOString()).select('announcement_id')
 if(error||!claim?.length)return new NextResponse(null,{status:409})
 const report=await Promise.all(targets.map(async s=>{
  try{const result=await webpush.sendNotification({endpoint:s.endpoint,keys:{auth:s.auth,p256dh:s.p256dh}},payload,{timeout:9000,TTL:86400})
  return {id:s.id,status:result.statusCode}}
  catch(e:any){let reason='';try{reason=JSON.parse(e.body).reason||''}catch{}
  return {id:s.id,status:e.statusCode||0,reason}}
 }))
 await db.from('announcement_resend_receipts').update({report}).eq('announcement_id',id)
 return NextResponse.json({accepted:report.filter(s=>s.status>=200&&s.status<300).length})
}