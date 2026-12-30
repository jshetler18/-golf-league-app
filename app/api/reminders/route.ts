import {getVapidPublicKey} from '@/lib/vapid'
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import webpush from 'web-push'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Booking = { id:string; user_id:string; start_at:string; end_at:string }
type ReminderType = '24h'|'1h'

function easternTimeOnly(iso:string){
  return new Intl.DateTimeFormat('en-US',{
    timeZone:'America/New_York', hour:'numeric', minute:'2-digit'
  }).format(new Date(iso))
}

function notificationText(value:string){
  const entities:Record<string,string>={apos:"'",quot:'"',amp:'&',lt:'<',gt:'>',nbsp:' ',rsquo:'’',lsquo:'‘'}
  return value.replace(/&(?:amp;)?(#\d{1,7}|#x[\da-f]{1,6}|apos|quot|amp|lt|gt|nbsp|rsquo|lsquo);/gi,(original,key:string)=>{
    if(key[0]!=='#')return entities[key.toLowerCase()]
    const code=Number(key.slice(1).replace(/^x/i,'0x'))
    return code>=32&&code<=0x10ffff&&!(code>=0xd800&&code<=0xdfff)?String.fromCodePoint(code):original
  })
}

export async function POST(req:NextRequest){
  try{
    const secret=process.env.CRON_SECRET
    const auth=req.headers.get('authorization')||''
    if(!secret || auth!==`Bearer ${secret}`) return NextResponse.json({error:'Unauthorized'},{status:401})

    const url=process.env.NEXT_PUBLIC_SUPABASE_URL
    const adminKey=process.env.SUPABASE_SECRET_KEY
    const vapidPrivate=process.env.VAPID_PRIVATE_KEY
    if(!url||!adminKey||!vapidPrivate) return NextResponse.json({error:'Reminder service is not fully configured.'},{status:503})

    const supabase=createClient(url,adminKey,{auth:{persistSession:false,autoRefreshToken:false}})
    if(req.headers.get('x-resend')==='updates-dec30-retry'){
      const announcementId='bd0e1cd9-f523-4630-8c29-d8e20353ea65'
      const {data:announcement}=await supabase.from('announcements').select('title,body').eq('audience','everyone').eq('id',announcementId).single()
      if(!announcement)return NextResponse.json({error:'missing'}, {status:404})
    const title=notificationText(String(announcement.title||'Tom Krise 19th Hole Golf League')).slice(0,120)
    const body=notificationText(String(announcement.body||'You have a new league message.').replace(/<[^>]+>/g,' ')).replace(/\s+/g,' ').trim().slice(0,500)

      webpush.setVapidDetails(process.env.VAPID_SUBJECT||'https://www.lvvgolfsim.com',getVapidPublicKey(),vapidPrivate)
      const ids=await req.json()
      if(!Array.isArray(ids)||ids.length>11)return NextResponse.json({error:'invalid'})
      const {data:subs,error}=await supabase.from('push_subscriptions').select('id,endpoint,p256dh,auth').in('id',ids)
      if(error)throw error
      const results=await Promise.all(subs.map(async sub=>{
        try{
          const response=await webpush.sendNotification({endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}},JSON.stringify({title,body,url:'/messages?message='+announcementId,tag:'updates-dec30-resend',kind:'announcement'}),{TTL:86400,urgency:'high'})
          return {id:sub.id,status:response.statusCode}
        }catch(e:any){return {id:sub.id,status:e.statusCode||0,reason:String(e.body||'').slice(0,100)}}
      }))
      return NextResponse.json({results})
    }
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT||'https://www.lvvgolfsim.com',
      getVapidPublicKey(),
      vapidPrivate
    )

    const now=Date.now()
    const ranges:[ReminderType,number,number][]=[
      ['24h',23*60+50,24*60+10],
      ['1h',50,70]
    ]
    const due:{booking:Booking;type:ReminderType}[]=[]

    for(const [type,minMinutes,maxMinutes] of ranges){
      const from=new Date(now+minMinutes*60_000).toISOString()
      const to=new Date(now+maxMinutes*60_000).toISOString()
      const {data,error}=await supabase.from('bookings')
        .select('id,user_id,start_at,end_at')
        .eq('kind','personal').eq('status','active').not('user_id','is',null)
        .gte('start_at',from).lte('start_at',to)
      if(error) throw error
      for(const booking of (data||[]) as Booking[]) due.push({booking,type})
    }

    if(!due.length) return NextResponse.json({ok:true,due:0,sent:0,failed:0})

    const bookingIds=[...new Set(due.map(x=>x.booking.id))]
    const userIds=[...new Set(due.map(x=>x.booking.user_id))]
    const [{data:done,error:doneError},{data:subs,error:subError}]=await Promise.all([
      supabase.from('booking_reminder_deliveries').select('booking_id,reminder_type').in('booking_id',bookingIds),
      supabase.from('push_subscriptions').select('id,user_id,endpoint,p256dh,auth').in('user_id',userIds)
    ])
    if(doneError) throw doneError
    if(subError) throw subError

    const doneSet=new Set((done||[]).map((x:any)=>`${x.booking_id}:${x.reminder_type}`))
    let sent=0, failed=0, processed=0

    for(const item of due){
      const key=`${item.booking.id}:${item.type}`
      if(doneSet.has(key)) continue
      const userSubs=(subs||[]).filter((s:any)=>s.user_id===item.booking.user_id && s.p256dh && s.auth)
      if(!userSubs.length) continue

      const when=easternTimeOnly(item.booking.start_at)
      const title=item.type==='24h' ? 'Simulator Reservation Tomorrow' : 'Simulator Reservation in 1 Hour'
      const body=item.type==='24h'
        ? `Reminder: You have the simulator reserved tomorrow at ${when}.`
        : `Reminder: Your simulator reservation starts at ${when}.`
      let sentForReminder=0

      for(const sub of userSubs as any[]){
        try{
          await webpush.sendNotification(
            {endpoint:sub.endpoint,keys:{p256dh:sub.p256dh,auth:sub.auth}},
            JSON.stringify({
              title, body, url:`/my-bookings?booking=${encodeURIComponent(item.booking.id)}&from=reminder`,
              tag:`reservation-${item.booking.id}-${item.type}`
            })
          )
          sent++; sentForReminder++
        }catch(err:any){
          failed++
          if(err?.statusCode===404||err?.statusCode===410) await supabase.from('push_subscriptions').delete().eq('id',sub.id)
        }
      }

      if(sentForReminder>0){
        const {error}=await supabase.from('booking_reminder_deliveries').insert({booking_id:item.booking.id,reminder_type:item.type})
        if(error && error.code!=='23505') throw error
        processed++
      }
    }

    return NextResponse.json({ok:true,due:due.length,processed,sent,failed})
  }catch(err:any){
    return NextResponse.json({error:err?.message||'Unable to process reservation reminders.'},{status:500})
  }
}
