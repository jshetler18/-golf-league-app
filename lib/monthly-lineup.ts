export type Lineup={team_id:string;league_month_id:string;player_ids:string[]}
export type Period={id:string;month_start:string}
export function currentKey(){
 const parts=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',year:'numeric',month:'2-digit'}).formatToParts(new Date())
 return parts.find(v=>v.type==='year')!.value+'-'+parts.find(v=>v.type==='month')!.value
}
export function resolveLineup(team:string,ids:string[],months:Period[],month:string,rows:Lineup[]){
 const index=months.findIndex(m=>m.id===month)
 for(let i=index;i>=0;i--){
  const row=rows.find(r=>r.team_id===team&&r.league_month_id===months[i].id)
  if(row)return {ids:row.player_ids.filter(id=>ids.includes(id)),source:months[i]}
 }
 return {ids:ids.length===4?ids:[],source:null}
}
