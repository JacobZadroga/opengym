// One manually recorded resting value per local calendar day. No unit conversion.
export function validHeartRateDate(date, today) {
  if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||date>today)return false
  const parsed=new Date(`${date}T12:00:00`)
  return !Number.isNaN(+parsed)&&`${parsed.getFullYear()}-${String(parsed.getMonth()+1).padStart(2,'0')}-${String(parsed.getDate()).padStart(2,'0')}`===date
}
export function heartRateEntries(entries=[]) {
  const byDay=new Map()
  for(const e of Array.isArray(entries)?entries:[]) {
    if(!e||!validHeartRateDate(e.d,'9999-12-31')||!Number.isFinite(e.bpm)||e.bpm<1||e.bpm>300)continue
    const old=byDay.get(e.d)
    if(!old||(Number(e.t)||0)>(Number(old.t)||0))byDay.set(e.d,e)
  }
  return [...byDay.values()].sort((a,b)=>a.d.localeCompare(b.d))
}
export function saveHeartRate(state,{date,bpm,note='',editing=false},today,now=Date.now()) {
  if(!validHeartRateDate(date,today))throw Error('Choose a valid date on or before today.')
  if(bpm===''||bpm==null||!Number.isFinite(Number(bpm))||Number(bpm)<1||Number(bpm)>300)throw Error('Enter a number from 1 to 300 bpm.')
  if(typeof note!=='string'||note.length>500)throw Error('Notes must be 500 characters or fewer.')
  const all=Array.isArray(state.restingHeartRate)?state.restingHeartRate:[]
  if(!editing&&all.some(e=>e?.d===date))throw Error('There is already a reading for this date. Edit it in History.')
  const entry={d:date,bpm:Number(bpm),note:note.trim(),t:Math.max(now,(Number(all.find(e=>e?.d===date)?.t)||0)+1)}
  state.restingHeartRate=[...all.filter(e=>e?.d!==date),entry].sort((a,b)=>a.d.localeCompare(b.d))
  return entry
}
export function heartRateSummary(entries,today) {
  const all=heartRateEntries(entries).filter(e=>e.d<=today)
  const start=new Date(`${today}T12:00:00`);start.setDate(start.getDate()-6)
  const cutoff=`${start.getFullYear()}-${String(start.getMonth()+1).padStart(2,'0')}-${String(start.getDate()).padStart(2,'0')}`
  const week=all.filter(e=>e.d>=cutoff)
  return {latest:all.at(-1)||null,weekCount:week.length,weekAverage:week.length?Math.round(week.reduce((sum,e)=>sum+e.bpm,0)/week.length*10)/10:null}
}
export function heartRatePoints(entries,days,today) {
  const start=new Date(`${today}T12:00:00`);start.setDate(start.getDate()-(days||1)+1)
  return heartRateEntries(entries).filter(e=>e.d<=today&&(!days||new Date(`${e.d}T12:00:00`)>=start)).map(e=>({d:e.d,t:+new Date(`${e.d}T12:00:00`),y:e.bpm,note:e.note||undefined}))
}

// Trailing calendar-week average, emitted only on dates with a reading.
export function smoothHeartRatePoints(points) {
  let left=0,total=0
  return points.map((point,i)=>{
    const cutoff=Date.parse(point.d)-6*86400000
    total+=point.y
    while(left<i&&Date.parse(points[left].d)<cutoff) total-=points[left++].y
    return {d:point.d,t:point.t,y:total/(i-left+1)}
  })
}

// Estimate net change over the observed span using a least-squares fit.
// UTC calendar-day offsets give each day equal weight across DST changes.
export function heartRateTrend(points,days=0) {
  points=[...new Map(points.map(p=>[p.d,p])).values()].sort((a,b)=>a.d.localeCompare(b.d))
  if(points.length<3)return {direction:'insufficient',change:null}
  const offsets=points.map(({d})=>Date.parse(d)/86400000)
  const span=offsets.at(-1)-offsets[0]
  if(days>0&&span<days/2)return {direction:'limited',change:null,span}
  const xs=offsets.map(day=>day-offsets[0])
  const count=points.length
  const avgX=xs.reduce((sum,x)=>sum+x,0)/count
  const avgY=points.reduce((sum,p)=>sum+p.y,0)/count
  const variance=xs.reduce((sum,x)=>sum+(x-avgX)**2,0)
  const covariance=xs.reduce((sum,x,i)=>sum+(x-avgX)*(points[i].y-avgY),0)
  const rawChange=covariance/variance*span
  // Allow for floating-point noise at exactly ±2, not rounded display values.
  const threshold=2-1e-12
  return {direction:rawChange>=threshold?'up':rawChange<=-threshold?'down':'steady',change:rawChange}
}
