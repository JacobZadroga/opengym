import { useMemo, useState } from 'react'
import { todayISO } from '../lib/format.js'
import { heartRatePoints, heartRateTrend, smoothHeartRatePoints } from '../lib/resting-heart-rate.js'
import { Segmented } from './ui.jsx'
import LineChart from './LineChart.jsx'
import './resting-heart-rate-chart.css'

const ranges = [{ value: 7, label: '7 days' }, { value: 30, label: '30 days' }, { value: 90, label: '90 days' }, { value: 0, label: 'All time' }]
const modes = [{ value: 'smooth', label: 'Smoothed' }, { value: 'raw', label: 'Readings' }]
const labels = { up: 'Trending up', down: 'Trending down', steady: 'Holding steady', insufficient: 'Not enough readings yet', limited: 'Limited coverage' }
const formatBpm = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

export default function RestingHeartRateChart({ entries, title = 'Resting heart rate', action, summary }) {
  const today = todayISO()
  const [range, setRange] = useState(30)
  const [mode, setMode] = useState('smooth')
  const { raw, smooth, trend, bounds } = useMemo(() => {
    const buffered = heartRatePoints(entries, range ? range + 6 : 0, today)
    const raw = heartRatePoints(entries, range, today)
    const smooth = smoothHeartRatePoints(buffered).slice(buffered.length - raw.length)
    const extent = raw.reduce(([lo, hi], p) => [Math.min(lo, p.y), Math.max(hi, p.y)], [Infinity, -Infinity])
    // Use one vertical scale so the smoothing isn't exaggerated by rescaling.
    for (const p of smooth) { extent[0] = Math.min(extent[0], p.y); extent[1] = Math.max(extent[1], p.y) }
    return { raw, smooth, trend: heartRateTrend(raw, range), bounds: extent }
  }, [entries, range, today])
  const steadyNearBoundary = trend.direction === 'steady' && Math.abs(trend.change) >= 1.95
  const amount = steadyNearBoundary ? 'under 2 bpm' : trend.change == null ? null :
    `${trend.change > 0 ? '+' : ''}${formatBpm.format(trend.change || 0)} bpm`
  const smoothMode = mode === 'smooth'
  return <section className="card rhr-graph-card" aria-label={title}>
    <div className="rhr-graph-head"><h2>{title}</h2>{action}</div>
    {summary}
    <div className="rhr-graph-controls">
      <div role="group" aria-label="Heart rate time range"><Segmented value={range} onChange={setRange} options={ranges} /></div>
      <div role="group" aria-label="Heart rate graph mode"><Segmented value={mode} onChange={setMode} options={modes} /></div>
    </div>
    {raw.length ? <>
      <div aria-live="polite" className="rhr-graph-summary">
        <strong>{labels[trend.direction]}</strong>
        <p className="muted small">{trend.direction === 'insufficient' ? 'At least 3 recorded days are needed.' :
          trend.direction === 'limited' ? `${raw.length} readings span ${trend.span} days. A trend needs readings across at least half the selected period.` :
          `${raw.length} readings · fitted change ${amount} over the recorded dates. Changes under 2 bpm count as steady.`}</p>
      </div>
      <div className="rhr-chart" role="img" aria-label={`Resting heart rate ${smoothMode ? '7-day moving average' : 'individual readings'}, ${raw.length} readings in bpm`}>
        <LineChart points={smoothMode ? smooth : raw} dotsOnly={!smoothMode} yBounds={bounds} unit="bpm" h={190} />
      </div>
      <p className="muted small rhr-graph-caption">{smoothMode ? '7-day moving average using available readings. Missing days aren’t filled in.' : 'Each dot is a recorded day. Tap or hover to see its reading.'}</p>
    </> : <p className="muted">No readings in this range.</p>}
  </section>
}
