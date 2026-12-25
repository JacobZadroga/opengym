import { useMemo, useState } from 'react'
import { muscleStatus, nextMuscles } from '../lib/stats-overview.js'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { eligibility } from '../lib/exercise-eligibility.js'
import { EXIDX, allExercises } from '../lib/exercises.js'
import { MUSCLES, MUSCLE_NAME } from '../lib/muscles.js'
import { buildMuscleHistory, muscleIntelligence, muscleCredits } from '../lib/muscle-intelligence.js'
import { musclePerformance, muscleActivity } from '../lib/muscle-performance.js'
import { todayISO, fmtDate, fmtNum } from '../lib/format.js'
import { LB_TO_KG } from '../lib/recovery.js'
import { t } from '../lib/i18n.js'
import { workoutDetailSheet } from '../sheets.jsx'
import { Button, Segmented } from './ui.jsx'
import BodyMap from './BodyMap.jsx'
import LineChart from './LineChart.jsx'
import './muscle-development.css'

const DAY = 86400000
const latestBodyweight = (entries, endDate) => (entries || []).reduce((last, row) => {
  if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(row.d) || row.d > endDate || !Number.isFinite(Number(row.w)) || !(Number(row.w) > 0)) return last
  if (!last || row.d > last.d || (row.d === last.d && (row.t || 0) >= (last.t || 0))) return row
  return last
}, null)?.w
const formatted = x => fmtNum(Math.round(x * 10) / 10)
const iso = ms => new Date(ms).toISOString().slice(0, 10)
const startOf = (date, days) => iso(Date.parse(date) - (days - 1) * DAY)
const pct = x => `${formatted(x)}%`
const change = x => `${x > 0 ? '+' : ''}${pct(x)}`
const dateLabel = date => date ? fmtDate(date, true) : t('Not recorded')

function Profile({ slug, data, performance, activity, state, excluded, onExclude, onClose, history, candidates, add, canAdd, onBreakdown }) {
  const records = useMemo(() => new Set(history.records
    .filter(r => !r.active && r.date >= history.startDate && r.date <= history.endDate && r.contributions[slug]?.effective > 0)
    .map(r => r.workoutId)), [history, slug])
  const workouts = useMemo(() => (state.workouts || []).filter(w => records.has(w.id)).slice().sort((a, b) => (b.d || '').localeCompare(a.d || '')).slice(0, 5), [state.workouts, records])
  return <section className="muscle-profile" aria-label={t('Muscle profile')}>
    <div className="row between"><h3>{t(MUSCLE_NAME[slug])}</h3><Button size="sm" onClick={onClose}>{t('Close')}</Button></div>
    <dl className="muscle-metrics">
      <div><dt>{t('Last trained')}</dt><dd>{dateLabel(data.lastDate)}{data.daysSince == null ? '' : ' · ' + t('{0} days ago', data.daysSince)}</dd></div>
      <div><dt>{t('Effective sets')}</dt><dd>{formatted(data.effective)}</dd></div>
      <div><dt>{t('Direct working sets')}</dt><dd>{formatted(data.direct)}</dd></div>
      <div><dt>{t('Weighted secondary sets')}</dt><dd>{formatted(data.secondary)}</dd></div>
      <div><dt>{t('Training sessions')}</dt><dd>{data.sessions}</dd></div>
      <div><dt>{t('Historical volume for this period')}</dt><dd>{data.expected == null ? t('Not enough data') : formatted(data.expected)}</dd></div>
      <div><dt>{t('Relative training volume')}</dt><dd>{data.relative == null ? t('Not enough data') : pct(data.relative)}</dd></div>
      <div><dt>{t('Estimated fatigue')}</dt><dd>{data.fatigue == null ? t('Not enough data') : pct(data.fatigue)}</dd></div>
      <div><dt>{t('Estimated strength change')}</dt><dd>{performance.change == null ? t('Not enough data') : change(performance.change)}</dd></div>
    </dl>
    <div className="row" style={{gap:8,flexWrap:'wrap'}}>
      <Button size="sm" onClick={() => onExclude(slug)}>{excluded ? t('Include in recommendations') : t('Exclude from recommendations')}</Button>
      <Button size="sm" onClick={onBreakdown}>{t('Weekly training breakdown')}</Button>
    </div>
    {activity.volume.length ? <>
      <h4>{t('Training volume')}</h4><LineChart points={activity.volume} h={120} unit={t('sets')} dotsOnly />
      <h4>{t('Training frequency')}</h4><LineChart points={activity.frequency} h={120} unit={t('sessions')} dotsOnly />
    </> : <p className="muted small">{t('No completed working sets in this period.')}</p>}
    <h4>{t('Strength progression')}</h4>
    <p className="muted small">{t('Compares estimated one-rep max within each exercise. It does not measure muscle growth.')}</p>
    {performance.points.length ? <>
      <LineChart points={performance.points} h={120} unit="%" dotsOnly />
      <ul>{performance.exercises.map(ex => <li key={ex.id}>
        {ex.name}: {change(ex.change)} · {ex.observations} {t('recorded days')} · {t('Best')}: {formatted(ex.best)} {state.unit}
      </li>)}</ul>
    </> : <p className="muted small">{t('At least three comparable training days are needed for an exercise trend.')}</p>}
    {!!activity.exercises.length && <><h4>{t('Exercise contributions')}</h4>
      {activity.exercises.map(ex => <details key={ex.id}>
        <summary>{ex.name} · {formatted(ex.effective)} {t('effective sets')}</summary>
        <p className="muted small">{formatted(ex.direct)} {t('direct')} + {formatted(ex.secondary)} {t('secondary')}</p>
        <ul>{ex.records.map((r, i) => <li key={r.date + i}>
          {dateLabel(r.date)}: {r.count} {t('working sets')} · {formatted(r.effective)} {t('effective sets')}
          {r.secondarySets > 0 ? ` · ${pct(r.secondary / r.secondarySets * 100)} ${t('secondary credit')}` : ''}
        </li>)}</ul>
      </details>)}</>}
    {!!candidates.length && <><h4>{t('Recommended exercises')}</h4><ul>{candidates.map(ex => <li key={ex.id}>{ex.n}
      {canAdd(ex) && <Button size="sm" onClick={() => add(ex)}>{t('Add to current workout')}</Button>}
    </li>)}</ul></>}
    {!!workouts.length && <><h4>{t('Recent contributing workouts')}</h4>
      {workouts.map(w => <Button key={w.id} size="sm" onClick={() => workoutDetailSheet(w)}>{dateLabel(w.d)}</Button>)}</>}
  </section>
}

const labels = {
  recency: {red:'Overdue',orange:'Approaching overdue',yellow:'Within usual interval',green:'Recently trained',unknown:'Limited history'},
  volume: {red:'Much below usual',orange:'Below usual',yellow:'Near usual',green:'At or above usual',unknown:'Limited history'},
}

export default function MuscleDevelopment({ S, sharedHistory }) {
  const navigate = useNavigate()
  const [mode, setMode] = useState('recency')
  const [picked, setPicked] = useState(null)
  const today = todayISO()
  const history = useMemo(() => sharedHistory || buildMuscleHistory({ workouts:S.workouts, catalogue:EXIDX, date:today, secondaryCredit:S.muscleSecondaryCredit }), [sharedHistory, S.workouts, today, S.muscleSecondaryCredit])
  const from = startOf(today,14)
  const range = useMemo(() => ({startDate:from,endDate:today}), [from,today])
  const score = useMemo(() => muscleIntelligence(history, {
    excludedMuscles:S.muscleExcluded, now:Date.now(), unit:S.unit,
    bodyweightKg: latestBodyweight(S.bodyweight,today) * (S.unit === 'lb' ? LB_TO_KG : 1) || undefined,
  }), [history,S.muscleExcluded,S.unit,S.bodyweight,today])
  const candidatesByMuscle = useMemo(() => {
    const list = Object.fromEntries(MUSCLES.map(m => [m, []]))
    const eligible = eligibility({state:S,history})
    for (const exercise of allExercises(S)) {
      if (!eligible(exercise)) continue
      const credits = muscleCredits(exercise,1)
      for (const [slug,weight] of Object.entries(credits)) if (weight.primary > 0) list[slug]?.push({...exercise,lastDate:history.exerciseHistory.get(exercise.id)?.lastDate ?? ''})
    }
    for (const slug of MUSCLES) list[slug].sort((a,b) => b.lastDate.localeCompare(a.lastDate) || String(a.id).localeCompare(String(b.id)))
    return list
  }, [history,S])
  const statuses = Object.fromEntries(MUSCLES.map(slug => [slug,muscleStatus(score[slug],mode)]))
  const attention = nextMuscles(score, candidatesByMuscle)
  const active = S.active && !S.active.editingWorkoutId && !S.active.backfill
  const add = ex => navigate('/workout?suggestedExercise=' + encodeURIComponent(ex.id))
  const toggleExclude = slug => useStore.getState().update(s => { s.muscleExcluded = (s.muscleExcluded || []).includes(slug) ? s.muscleExcluded.filter(x => x !== slug) : [...(s.muscleExcluded || []), slug] })
  const selected = picked && score[picked]
  const performance = useMemo(() => picked ? musclePerformance(history,S,range)[picked] : null, [history,S,range,picked])
  const activity = useMemo(() => picked ? muscleActivity(history,picked,range) : null, [history,picked,range])
  const value = slug => {
    const row = score[slug]
    return (mode === 'volume' ? t('{0} effective sets',formatted(row.effective)) +
      (row.baseline == null ? '' : ' / ' + t('{0} usual',formatted(row.baseline))) :
      row.daysSince == null ? t('Not recorded') : row.daysSince === 0 ? t('Today') : t('{0} days ago',row.daysSince))
      + ' · ' + t(labels[mode][statuses[slug]])
  }
  return <section className="card muscle-development" aria-label={t('Muscle development')}>
    <h2>{t('Muscle map')}</h2>
    <Segmented value={mode} onChange={setMode} options={[{value:'recency',label:t('Last trained')},{value:'volume',label:t('14-day volume')}]} />
    <p className="muted small">{mode === 'recency' ? t('Compared with how often you usually train each muscle.') : t('Effective working sets compared with your usual 14-day volume.')}</p>
    <BodyMap className="tappable" statuses={statuses} valueLabels={Object.fromEntries(MUSCLES.map(slug => [slug,t(MUSCLE_NAME[slug])+': '+value(slug)]))} body={S.body} selected={picked} onMuscle={setPicked} />
    <div className="muscle-direction-legend" aria-label={t(mode === 'recency' ? 'Last trained legend' : '14-day volume legend')}>
      {Object.entries(labels[mode]).map(([status,name]) => <span key={status}><i aria-hidden="true" data-muscle-status={status}/>{t(name)}</span>)}
    </div>
    <details><summary>{t('Muscle values')}</summary><div className="muscle-values">
      {MUSCLES.map(slug => <button key={slug} type="button" aria-pressed={picked === slug} onClick={() => setPicked(slug)}><span>{t(MUSCLE_NAME[slug])}</span><strong>{value(slug)}</strong></button>)}
    </div></details>
    {selected && <Profile key={picked} slug={picked} data={{...selected,expected:selected.baseline,relative:selected.relative == null ? null : selected.relative * 100,fatigue:selected.lastDate ? selected.fatigue * 100 : null}}
      performance={performance} activity={activity} state={S} excluded={selected.excluded} onExclude={toggleExclude} onClose={() => setPicked(null)}
      history={{...history,...range}} candidates={selected.excluded ? [] : candidatesByMuscle[picked].slice(0,1)} add={add} canAdd={() => active} onBreakdown={() => navigate('/stats/training-breakdown')} />}
    <h3>{t('What to train next')}</h3>
    {!attention.length ? <p className="muted small">{history.records.length ? t('No clear priorities with a familiar, available exercise right now.') : t('Log a few weeks of workouts to establish your usual training pattern.')}</p> :
      <ul className="muscle-attention">{attention.map(([slug,row]) => <li key={slug}>
        <Button size="sm" onClick={() => setPicked(slug)}>{t(MUSCLE_NAME[slug])}</Button>
        <p className="small">{row.explanation}</p><p className="small">{t('Try {0}',candidatesByMuscle[slug][0].n)}</p>
      </li>)}</ul>}
  </section>
}
