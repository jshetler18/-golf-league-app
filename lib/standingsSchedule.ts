// January 2027 opens after the holiday break, at 8 AM Eastern (EST).
const januaryStart = Date.parse('2027-01-04T08:00:00-05:00')

export function standingsOpen(monthStart:string, now=Date.now()){
  return !monthStart.startsWith('2027-01') || now >= januaryStart
}

// Recheck on the boundary even when the regular minute poll is out of phase.
export function watchStandingsStart(refresh:()=>void){
  const delay = januaryStart - Date.now()
  if(delay <= 0 || delay > 2147483647) return () => {}
  const timer = window.setTimeout(refresh, delay)
  return () => window.clearTimeout(timer)
}
