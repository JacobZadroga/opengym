import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { eligibility } from '../lib/exercise-eligibility.js'
import { EXIDX, allExercises } from '../lib/exercises.js'
import { MUSCLES, MUSCLE_NAME } from '../lib/muscles.js'
import { buildMuscleHistory, summarizeMuscles, muscleIntelligence, muscleBaselines, muscleCredits } from '../lib/muscle-intelligence.js'
import { musclePerformance, muscleActivity } from '../lib/muscle-performance.js'
import { todayISO, fmtDate, fmtNum } from '../lib/format.js'
import { LB_TO_KG } from '../lib/recovery.js'
import { t } from '../lib/i18n.js'
import { workoutDetailSheet } from '../sheets.jsx'
import { Button } from './ui.jsx'
import BodyMap, { BodyMapLegend } from './BodyMap.jsx'
import LineChart from './LineChart.jsx'
import './muscle-development.css'

const MODES = {
  direct: ['Training volume', 'Direct working sets'],
  effective: ['Effective working sets', 'Direct plus weighted secondary sets'],
  relative: ['Relative training volume', 'Percent of your historical volume for an equivalent period'],
  fatigue: ['Estimated fatigue', 'Recent training fatigue estimated at the end of the selected period'],
  recency: ['Time since last trained', 'Days since last trained as of the end of the selected period'],
  strength: ['Strength progression', 'Estimated performance changes within the same lift, not muscle growth'],
}
const WINDOWS = [['1', 'Today'], ['7', 'Last 7 days'], ['14', 'Last 14 days'], ['30', 'Last 30 days'], ['90', 'Last 90 days'], ['custom', 'Custom']]
const DAY = 86400000
const latestBodyweight = (entries, endDate) => (entries || []).reduce((last, row) => {
  if (!row || !/^\d{4}-\d{2}-\d{2}$/.test(row.d) || row.d > endDate || !Number.isFinite(Number(row.w)) || !(Number(row.w) > 0)) return last
  if (!last || row.d > last.d || (row.d === last.d && (row.t || 0) >= (last.t || 0))) return row
  return last
}, null)?.w
const dateMs = d => Date.parse(d + 'T12:00:00')
const formatted = x => fmtNum(Math.round(x * 10) / 10)
const iso = ms => new Date(ms).toISOString().slice(0, 10)
const startOf = (date, days) => iso(Date.parse(date) - (days - 1) * DAY)
const pct = x => `${formatted(x)}%`
const change = x => `${x > 0 ? '+' : ''}${pct(x)}`
const dateLabel = date => date ? fmtDate(date, true) : t('Not recorded')

function Profile({ slug, data, performance, activity, state, excluded, onExclude, onClose, history, candidates, add, canAdd }) {
  const records = useMemo(() => new Set(history.records
    .filter(r => !r.active && r.date >= history.startDate && r.date <= history.endDate && r.contributions[slug]?.effective > 0)
    .map(r => r.workoutId)), [history, slug])
  const workouts = useMemo(() => (state.workouts || []).filter(w => records.has(w.id)).slice().sort((a, b) => (b.d || '').localeCompare(a.d || '')).slice(0, 5), [state.workouts, records])
  return <section className="muscle-profile" aria-label={t('Muscle profile')}>
    <div className="row between"><h3>{t(MUSCLE_NAME[slug])}</h3><Button size="sm" onClick={onClose}>{t('Close')}</Button></div>
    <dl className="muscle-metrics">
      <div><dt>{t('Last trained')}</dt><dd>{dateLabel(data.lastDate)}</dd></div>
      <div><dt>{t('Effective sets')}</dt><dd>{formatted(data.effective)}</dd></div>
      <div><dt>{t('Direct working sets')}</dt><dd>{formatted(data.direct)}</dd></div>
      <div><dt>{t('Weighted secondary sets')}</dt><dd>{formatted(data.secondary)}</dd></div>
      <div><dt>{t('Training sessions')}</dt><dd>{data.sessions}</dd></div>
      <div><dt>{t('Historical volume for this period')}</dt><dd>{data.expected == null ? t('Not enough data') : formatted(data.expected)}</dd></div>
      <div><dt>{t('Relative training volume')}</dt><dd>{data.relative == null ? t('Not enough data') : pct(data.relative)}</dd></div>
      <div><dt>{t('Estimated fatigue')}</dt><dd>{data.fatigue == null ? t('Not enough data') : pct(data.fatigue)}</dd></div>
      <div><dt>{t('Estimated strength change')}</dt><dd>{performance.change == null ? t('Not enough data') : change(performance.change)}</dd></div>
    </dl>
    <Button size="sm" onClick={() => onExclude(slug)}>{excluded ? t('Include in recommendations') : t('Exclude from recommendations')}</Button>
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

export default function MuscleDevelopment({ S }) {
  const navigate = useNavigate()
  const [window, setWindow] = useState('14')
  const [picked, setPicked] = useState(null)
  const today = todayISO()
  const [from, setFrom] = useState(() => startOf(today, 14))
  const [through, setThrough] = useState(today)
  const valid = window !== 'custom' || (from && through && from <= through && through <= today)
  const endDate = window === 'custom' && valid ? through : today
  const startDate = window === 'custom' && valid ? from : startOf(today, Number(window) || 14)
  const days = Math.round((Date.parse(endDate) - Date.parse(startDate)) / DAY) + 1
  const mode = Object.hasOwn(MODES, S.muscleDevelopmentMode) ? S.muscleDevelopmentMode : 'effective'
  const history = useMemo(() => buildMuscleHistory({ workouts: S.workouts, catalogue: EXIDX, date: today, secondaryCredit: S.muscleSecondaryCredit }), [S.workouts, today, S.muscleSecondaryCredit])
  const asOf = useMemo(() => endDate === today ? history : buildMuscleHistory({ workouts: S.workouts, catalogue: EXIDX, date: endDate, secondaryCredit: S.muscleSecondaryCredit }), [history, endDate, today, S.workouts, S.muscleSecondaryCredit])
  const settings = useMemo(() => ({ excludedMuscles: S.muscleExcluded, now: endDate === today ? Date.now() : dateMs(endDate) + DAY / 2 - 1, unit: S.unit, bodyweightKg: latestBodyweight(S.bodyweight, endDate) * (S.unit === 'lb' ? LB_TO_KG : 1) || undefined }), [S.muscleExcluded, S.unit, S.bodyweight, endDate, today])
  const score = useMemo(() => muscleIntelligence(asOf, settings), [asOf, settings])
  const ranges = useMemo(() => ({ startDate, endDate, excludeActive: true }), [startDate, endDate])
  const summary = useMemo(() => summarizeMuscles(history, ranges), [history, ranges])
  const baseline = useMemo(() => muscleBaselines(history, days, endDate), [history, days, endDate])
  const performance = useMemo(() => musclePerformance(history, S, ranges), [history, S, ranges])
  const activity = useMemo(() => picked ? muscleActivity(history, picked, ranges) : null, [history, picked, ranges])
  const profileHistory = useMemo(() => ({ ...history, ...ranges }), [history, ranges])
  const rows = MUSCLES.map(slug => {
    const expected = baseline[slug]?.expected ?? null
    const trained = summary[slug]?.lastDate
    const d = { ...summary[slug], slug, expected, lastDate: trained, relative: expected ? summary[slug].effective / expected * 100 : null, fatigue: trained ? score[slug].fatigue * 100 : null, recency: summary[slug]?.daysSince ?? null, strength: performance[slug].change }
    return d
  })
  const load = Object.fromEntries(rows.map(d => [d.slug, d[mode] || 0]))
  const signed = mode === 'strength' ? Object.fromEntries(rows.map(d => [d.slug, d.strength])) : undefined
  const excluded = S.muscleExcluded || []
  const candidatesByMuscle = useMemo(() => {
    const list = Object.fromEntries(MUSCLES.map(m => [m, []]))
    const eligible = eligibility({ state: S, history })
    for (const exercise of allExercises(S)) {
      if (!eligible(exercise)) continue
      const credits = muscleCredits(exercise, 1)
      for (const [slug, weight] of Object.entries(credits)) {
        if (weight.primary > 0) list[slug]?.push({ ...exercise, lastDate: history.exerciseHistory.get(exercise.id)?.lastDate ?? '' })
      }
    }
    for (const slug of MUSCLES) list[slug] = list[slug].sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.id.localeCompare(b.id)).slice(0, 3)
    return list
  }, [history, S])
  const canAdd = () => S.active && !S.active.editingWorkoutId && !S.active.backfill
  const add = ex => navigate('/workout?suggestedExercise=' + encodeURIComponent(ex.id))
  const toggleExclude = slug => useStore.getState().update(s => { s.muscleExcluded = (s.muscleExcluded || []).includes(slug) ? s.muscleExcluded.filter(x => x !== slug) : [...(s.muscleExcluded || []), slug] })
  const attention = Object.entries(score).filter(([slug, d]) => d.neglected && !excluded.includes(slug)).sort(([, a], [, b]) => b.priority - a.priority).slice(0, 5)
  const label = d => d[mode] == null ? t('Not enough data') : mode === 'strength' ? change(Math.abs(d[mode]) < .05 ? 0 : d[mode]) : mode === 'fatigue' || mode === 'relative' ? pct(d[mode]) : mode === 'recency' ? t('{0} days', d[mode]) : t('{0} sets', formatted(d[mode]))
  return <section className="card muscle-development" aria-label={t('Muscle development')}>
    <h2>{t('Muscle development')}</h2>
    <div className="muscle-controls">
      <label>{t('Reporting period')}<select value={window} onChange={e => setWindow(e.target.value)}>{WINDOWS.map(([key, name]) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
      <label>{t('Visualization')}<select value={mode} onChange={e => { const value = e.target.value; useStore.getState().update(s => { s.muscleDevelopmentMode = value }) }}>{Object.entries(MODES).map(([key, [name]]) => <option key={key} value={key}>{t(name)}</option>)}</select></label>
      {window === 'custom' && <><label>{t('From')}<input type="date" value={from} max={through || today} onChange={e => setFrom(e.target.value)} /></label><label>{t('Through')}<input type="date" value={through} min={from} max={today} onChange={e => setThrough(e.target.value)} /></label></>}
    </div>
    {!valid ? <p role="status">{t('Choose a valid date range ending today or earlier.')}</p> : <>
      <p className="muted small">{t(MODES[mode][1])}</p>
      <BodyMap className="tappable" load={load} signed={signed} valueLabels={signed && Object.fromEntries(rows.map(d => [d.slug, `${t(MUSCLE_NAME[d.slug])}: ${label(d)}`]))} body={S.body} selected={picked} onMuscle={setPicked} />
      {signed ? <div className="muscle-direction-legend" aria-label={t('Strength progression legend')}>
        {Object.entries({ down: 'Decreased', steady: 'Steady', up: 'Improved', missing: 'Not enough data' }).map(([direction, name]) =>
          <span key={direction}><i aria-hidden="true" className={`bm-${direction}`} />{t(name)}</span>)}
      </div> : <><BodyMapLegend />
        <p className="muted small">{t('Unshaded means zero or insufficient data. Open the list for exact values.')}</p></>}
      <details><summary>{t('Muscle values')}</summary><div className="muscle-values">
        {rows.map(d => <button key={d.slug} type="button" aria-pressed={picked === d.slug} onClick={() => setPicked(d.slug)}><span>{t(MUSCLE_NAME[d.slug])}</span><strong>{label(d)}</strong></button>)}
      </div></details>
      {picked && <Profile key={picked} slug={picked} data={rows.find(d => d.slug === picked)} performance={performance[picked]} activity={activity} state={S} excluded={excluded.includes(picked)} onExclude={toggleExclude} onClose={() => setPicked(null)} history={profileHistory} candidates={excluded.includes(picked) ? [] : candidatesByMuscle[picked]} add={add} canAdd={canAdd} />}
      {!!attention.length && <><h3>{t('Below your usual training')}</h3>
        <p className="muted small">{t('Compared with your own recent training history, not a weekly target.')}</p>
        <ul className="muscle-attention">{attention.map(([slug, d]) => {
          const exercises = candidatesByMuscle[slug]
          return <li key={slug}><Button size="sm" onClick={() => setPicked(slug)}>{t(MUSCLE_NAME[slug])}</Button>
            <p className="small">{d.explanation}</p><p className="muted small">{t('Last trained')}: {dateLabel(d.lastDate)} · {formatted(d.effective)} {t('effective sets in 14 days')}{d.baseline == null ? '' : ` · ${formatted(d.baseline)} ${t('usual')}`}</p>
            {!!exercises.length && <ul className="small">{exercises.map(ex => <li key={ex.id}>{ex.n} {canAdd(ex) && <Button size="sm" onClick={() => add(ex)}>{t('Add to current workout')}</Button>}</li>)}</ul>}
          </li>
        })}</ul></>}
    </>}
  </section>
}
