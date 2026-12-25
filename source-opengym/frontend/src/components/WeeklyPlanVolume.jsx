import { useState } from 'react'
import { loadOfWeeklyPlan, rankOf, MUSCLE_NAME } from '../lib/muscles.js'
import { fmtNum } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { Button } from './ui.jsx'
const PLAN_VOLUME_ROWS = 5
export default function WeeklyPlanVolume({ S }) {
  const [all, setAll] = useState(false)
  const load = loadOfWeeklyPlan(S)
  const muscles = rankOf(load).worked
  const shown = all ? muscles : muscles.slice(0, PLAN_VOLUME_ROWS)
  const max = muscles.length ? load[muscles[0]] : 0
  return <div className="card" id="weekly-volume" data-weekly-muscle-volume>
    <h2 style={{ marginBottom: 2 }}>{t('Weekly muscle volume')}</h2>
    <div className="muted small" style={{ marginBottom: 10 }}>{t('Planned sets per week, from your plan.')}</div>
    {muscles.length ? shown.map(muscle => <div className="mrow" key={muscle}>
      <span className="nm">{t(MUSCLE_NAME[muscle])}</span>
      <span className="bar"><i style={{ width: Math.round(load[muscle] / max * 100) + '%' }} /></span>
      <span className="v">{t('{0} sets', fmtNum(Math.round(load[muscle] * 10) / 10))}</span>
    </div>) : <div className="muted small">{t('No muscle volume planned.')}</div>}
    {muscles.length > PLAN_VOLUME_ROWS && <>
      <div style={{ height: 8 }} />
      <Button className="weekly-plan-toggle" trailingIcon={all ? 'chevronUp' : 'chevronDown'} aria-expanded={all}
        onClick={() => setAll(v => !v)}>{t(all ? 'Show less' : 'Show more')}</Button>
    </>}
  </div>
}
