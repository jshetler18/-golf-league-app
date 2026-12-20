import {NextRequest,NextResponse} from 'next/server'
import {createClient} from '@supabase/supabase-js'
import webpush from 'web-push'
import {getVapidPublicKey} from '@/lib/vapid'

export const runtime='nodejs'
const month='2279013d-6068-4a9b-b793-907c80ecf72a'
const due=Date.parse('2026-12-20T09:00:00-05:00')
export async function POST(req:NextRequest){
 const secret=process.env.CRON_SECRET
 if(!secret||req.headers.get('authorization')!=='Bearer '+secret)return new NextResponse(null,{status:401})
 const db=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SECRET_KEY!,{auth:{persistSession:false}})
 const {count,error}=await db.from('week4_matchups').select('id',{count:'exact',head:true}).eq('league_month_id',month)
 if(error||count!==5)return new NextResponse(null,{status:409})
 const {data:players,error:pe}=await db.from('profiles').select('id').eq('status','approved').eq('access_type','league')
 if(pe||!players?.length)return new NextResponse(null,{status:503})
 const {data:subs,error:se}=await db.from('push_subscriptions').select('user_id,endpoint,p256dh,auth').in('user_id',players.map(p=>p.id))
 if(se||!subs?.length)return new NextResponse(null,{status:503})
 webpush.setVapidDetails(process.env.VAPID_SUBJECT||'https://www.lvvgolfsim.com',getVapidPublicKey(),process.env.VAPID_PRIVATE_KEY!)
 const seen=new Set<string>()
 const targets=subs.filter(s=>{
   if(!s.endpoint||!s.p256dh||!s.auth||seen.has(s.endpoint))return false
   seen.add(s.endpoint)
   return true
 })
 if(!targets.length)return new NextResponse(null,{status:503})
 const stats={players:players.length,subscribed:new Set(targets.map(s=>s.user_id)).size,devices:targets.length}
 if(req.nextUrl.searchParams.has('preview')||Date.now()<due||Date.now()>=due+300000)return NextResponse.json({...stats,sent:0})
 const {data:claim,error:ce}=await db.from('week4_push_dispatch').update({claimed_at:new Date().toISOString()}).eq('month_id',month).is('claimed_at',null).select('month_id')
 if(ce)return new NextResponse(null,{status:503})
 if(!claim?.length)return NextResponse.json({skipped:true})
 const payload=JSON.stringify({title:'December Week 4 Matchups Are Set!',body:'Your December Week 4 head-to-head matchups are now available. Tap to see who you’re playing.',url:'/cup?view=matchups',tag:'week4-matchups-'+month,kind:'week4-matchups'})
 const results=await Promise.allSettled(targets.map(s=>webpush.sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}},payload,{timeout:8000,TTL:86400})))
 const report={...stats,accepted:results.filter(r=>r.status==='fulfilled').length}
 await db.from('week4_push_dispatch').update({report}).eq('month_id',month)
 return NextResponse.json(report)
}
