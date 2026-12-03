import { handleGym } from './gym-api.mjs'
import { importHeartRateEntries } from './heart-rate-import.mjs'
import { CATALOGUE } from '../source-opengym/frontend/src/lib/exercises.js'
import { parsePlanJSON, SAMPLE_PLAN } from '../source-opengym/frontend/src/lib/plan-json.js'
import { mergePlan } from '../source-opengym/frontend/src/lib/plan-share.js'
import { chooseFixedWeek } from '../source-opengym/frontend/src/lib/rotation.js'
import { effectiveRoutineIds } from '../source-opengym/frontend/src/lib/history.js'

const version = '2026-07-28'
const schema = (properties = {}, required = []) => ({
  type: 'object', properties, required, additionalProperties: false
})
const tools = [
  {
    name: 'search_exercises',
    description: 'Find valid openGym catalogue IDs and names by exercise name, equipment, or body part.',
    inputSchema: schema({ query: { type: 'string' } }, ['query']),
    annotations: { readOnlyHint: true }
  },
  {
    name: 'get_plan_format',
    description: 'Get the plan format and an example before drafting a workout plan. Ask about goals, experience, equipment, schedule, session length, and preferred units as needed.',
    inputSchema: schema(),
    annotations: { readOnlyHint: true }
  },
  {
    name: 'save_workout_plan',
    description: 'Add a complete version 1 workout plan to openGym after the user asks to save it. Existing routines are preserved. Set replaceSchedule only if the user explicitly requests replacing their weekly schedule.',
    inputSchema: schema({
      plan: { type: 'object', description: 'Version 1 plan from get_plan_format.' },
      replaceSchedule: { type: 'boolean', default: false }
    }, ['plan']),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true }
  },
  {
    name: 'schedule_one_off_workout',
    description: 'Schedule a new workout with exact exercises on one local calendar date after the user asks. Does not change the weekly plan. Preview with dryRun. Use replaceDate only if the user explicitly wants to replace what is already planned for that date.',
    inputSchema: schema({
      date: { type: 'string', description: 'Local calendar date, YYYY-MM-DD.' },
      name: { type: 'string', minLength: 1, maxLength: 120 },
      unit: { type: 'string', enum: ['lb', 'kg'] },
      exercises: {
        type: 'array', minItems: 1, maxItems: 40,
        items: schema({
          exerciseId: { type: 'string', description: 'Exact catalogue ID from search_exercises.' },
          sets: { type: 'integer', minimum: 1, maximum: 50 },
          reps: { type: 'integer', minimum: 1, maximum: 1000 },
          weight: { type: 'number', minimum: 0, maximum: 2000 },
          restSeconds: { type: 'integer', minimum: 1, maximum: 600 },
          mode: { type: 'string', enum: ['reps', 'time', 'cardio'] },
          durationSeconds: { type: 'integer', minimum: 1, maximum: 86400 },
          durationMinutes: { type: 'number', minimum: 0.1, maximum: 1440 }
        }, ['exerciseId', 'sets'])
      },
      dryRun: { type: 'boolean', default: false },
      replaceDate: { type: 'boolean', default: false }
    }, ['date', 'name', 'unit', 'exercises']),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true }
  },
  {
    name: 'import_resting_heart_rate',
    description: 'Import daily resting heart rate readings the user supplies or explicitly selects for import. Existing dates are skipped. Use actual daily resting readings only.',
    inputSchema: schema({
      entries: {
        type: 'array', minItems: 1, maxItems: 10000,
        items: schema({
          d: { type: 'string', description: 'Local reading date as YYYY-MM-DD.' },
          bpm: { type: 'number', minimum: 1, maximum: 300 },
          note: { type: 'string', maxLength: 500 }
        }, ['d', 'bpm'])
      }
    }, ['entries']),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true }
  }
]

async function checked(response) {
  const body = await response.json()
  if (!response.ok) throw new Error(body.error || 'Could not verify the save. Please retry.')
  return body
}

async function savePlan(url, db, uid, { plan, replaceSchedule = false }) {
  if (typeof replaceSchedule !== 'boolean') throw new Error('replaceSchedule must be a boolean.')
  const raw = JSON.stringify(plan)
  const validated = parsePlanJSON(raw)
  if (replaceSchedule && !Object.keys(validated.week).length) {
    throw new Error('Provide a weekly schedule before requesting replacement.')
  }
  const fingerprint = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(validated)))
  const prefix = 'mcp-' + Array.from(new Uint8Array(fingerprint), n => n.toString(16).padStart(2, '0')).join('')
  const dataUrl = new URL('/api/data', url)
  const headers = { 'oai-authenticated-user-id': uid }

  for (let attempt = 0; attempt < 3; attempt++) {
    const { state, rev } = await checked(await handleGym(new Request(dataUrl, { headers }), db))
    if (!state) throw new Error('Open openGym and sync your profile before saving a plan.')
    const bundle = parsePlanJSON(raw, state.unit || 'kg')
    state.routines ??= []
    state.week ??= {}
    const start = state.routines.length
    const existing = new Set(state.routines.map(routine => routine.id))
    const ids = bundle.routines.map((_, i) => prefix + '-' + i)
    if (ids.some(id => existing.has(id) || Object.hasOwn(state.deleted?.routines ?? {}, id))) {
      return { name: bundle.name, added: 0, alreadyImported: true }
    }
    mergePlan(state, bundle, { schedule: replaceSchedule })
    const mapped = new Map()
    ids.forEach((id, i) => {
      const routine = state.routines[start + i]
      mapped.set(routine.id, id)
      routine.id = id
    })
    if (replaceSchedule) {
      for (const [day, assigned] of Object.entries(state.week)) {
        state.week[day] = assigned.map(id => mapped.get(id))
      }
      chooseFixedWeek(state)
    }
    state._ts = Math.max(Number(state._ts) || 0, Date.now())
    const saved = await handleGym(new Request(dataUrl, {
      method: 'PUT', headers, body: JSON.stringify({ state, baseRev: rev, baseWid: state._wid })
    }), db)
    if (saved.status === 409) continue
    await checked(saved)
    return { name: bundle.name, added: ids.length, scheduleReplaced: replaceSchedule }
  }
  throw new Error('Your profile changed during the save. Please retry.')
}

export async function scheduleOneOff(url, db, uid, args) {
  const { date, name, unit, exercises, dryRun = false, replaceDate = false } = args
  if (Object.keys(args).some(k => !['date', 'name', 'unit', 'exercises', 'dryRun', 'replaceDate'].includes(k))) {
    throw new Error('Unexpected field in one-off workout.')
  }
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('Use a local calendar date in YYYY-MM-DD format.')
  }
  const instant = new Date(date + 'T00:00:00Z')
  if (!Number.isFinite(instant.valueOf()) || instant.toISOString().slice(0, 10) !== date) {
    throw new Error('Provide a valid calendar date.')
  }
  if (typeof dryRun !== 'boolean' || typeof replaceDate !== 'boolean') {
    throw new Error('dryRun and replaceDate must be booleans.')
  }
  if (!Array.isArray(exercises) || exercises.some(ex => typeof ex?.exerciseId !== 'string')) {
    throw new Error('Look up an exerciseId for each exercise.')
  }
  const raw = JSON.stringify({ version: 1, name, unit, routines: [{ key: 'one-off', name, exercises }] })
  const validated = parsePlanJSON(raw, unit)
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([date, validated])))
  const id = 'mcp-dated-' + Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('')
  const dataUrl = new URL('/api/data', url)
  const headers = { 'oai-authenticated-user-id': uid, 'content-type': 'application/json' }

  for (let attempt = 0; attempt < 3; attempt++) {
    const { state, rev } = await checked(await handleGym(new Request(dataUrl, { headers }), db))
    if (!state) throw new Error('Open openGym and sync your profile before scheduling a workout.')
    state.routines ??= []
    state.week ??= {}
    state.dayPlan ??= {}
    const result = { date, name: validated.name, exerciseCount: validated.exerciseNames.length, weeklyScheduleChanged: false }
    const exists = state.routines.some(r => r.id === id)
    if (exists && state.dayPlan[date] === id) {
      return { ...result, dryRun, alreadyScheduled: true, scheduled: false }
    }
    const dateOccupied = Object.hasOwn(state.dayPlan, date) || effectiveRoutineIds(state, date).length > 0
    if (dateOccupied && !replaceDate) return { ...result, dryRun, conflict: true, scheduled: false }
    if (Object.hasOwn(state.deleted?.routines ?? {}, id)) throw new Error('This exact workout was previously removed. Nothing changed.')
    if (dryRun) return { ...result, dryRun: true, canSchedule: true, wouldReplaceDate: dateOccupied, scheduled: false }

    if (!exists) {
      const start = state.routines.length
      mergePlan(state, parsePlanJSON(raw, state.unit || 'kg'))
      state.routines[start].id = id
    }
    state.dayPlan[date] = id
    state._ts = Math.max(Number(state._ts) || 0, Date.now())
    const saved = await handleGym(new Request(dataUrl, {
      method: 'PUT', headers, body: JSON.stringify({ state, baseRev: rev, baseWid: state._wid })
    }), db)
    if (saved.status === 409) continue
    await checked(saved)
    return { ...result, scheduled: true, replacedDate: dateOccupied }
  }
  throw new Error('Your profile changed during the save. Please retry.')
}

async function callTool(request, db, { name, arguments: args = {} } = {}) {
  const uid = request.headers.get('oai-authenticated-user-id')
  if (!uid) throw new Error('Connect using your ChatGPT account.')
  switch (name) {
    case 'search_exercises': {
      const query = typeof args.query === 'string' && args.query.trim().toLowerCase()
      if (!query || query.length > 120) throw new Error('Provide an exercise search up to 120 characters.')
      const words = query.split(/\s+/)
      return CATALOGUE.filter(ex => {
        const haystack = [ex.id, ex.n, ex.eq, ex.bp].join(' ').toLowerCase()
        return words.every(word => haystack.includes(word))
      }).slice(0, 20).map(ex => ({ id: ex.id, name: ex.n, equipment: ex.eq, bodyPart: ex.bp }))
    }
    case 'get_plan_format':
      return {
        example: SAMPLE_PLAN,
        rules: 'Use version 1, kg or lb, unique routine keys and lowercase weekdays referencing those keys. Look up exercise IDs. Use reps with mode reps (default), durationSeconds with mode time, or durationMinutes with mode cardio. Use weight 0 when unknown. Schedule is optional and stays unchanged unless replacement is requested.'
      }
    case 'save_workout_plan':
      return savePlan(request.url, db, uid, args)
    case 'schedule_one_off_workout':
      return scheduleOneOff(request.url, db, uid, args)
    case 'import_resting_heart_rate': {
      const entries = Array.isArray(args.entries)
        ? args.entries.map(entry => entry && ({ ...entry, note: entry.note ?? '' }))
        : args.entries
      return checked(await importHeartRateEntries(request.url, db, uid, entries))
    }
    default:
      throw new Error('Unknown tool.')
  }
}

export async function handleMcp(request, db) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  const reply = (id, payload) => Response.json({ jsonrpc: '2.0', id, ...payload }, {
    headers: { 'Cache-Control': 'no-store' }
  })
  let message
  try {
    if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
      return new Response(null, { status: 415 })
    }
    const text = await request.text()
    if (text.length > 1024 * 1024) return new Response(null, { status: 413 })
    message = JSON.parse(text)
  } catch {
    return reply(null, { error: { code: -32700, message: 'Parse error' } })
  }
  const id = message?.id ?? null
  if (message?.jsonrpc !== '2.0' || typeof message.method !== 'string') {
    return reply(id, { error: { code: -32600, message: 'Invalid request' } })
  }
  if (!Object.hasOwn(message, 'id')) return new Response(null, { status: 202 })
  switch (message.method) {
    case 'server/discover':
      return reply(id, { result: { supportedVersions: [version], capabilities: { tools: {} } } })
    case 'tools/list':
      return reply(id, { result: { tools } })
    case 'tools/call':
      try {
        const result = await callTool(request, db, message.params)
        return reply(id, { result: { content: [{ type: 'text', text: JSON.stringify(result) }] } })
      } catch (error) {
        return reply(id, { result: { isError: true, content: [{ type: 'text', text: error.message }] } })
      }
    default:
      return reply(id, { error: { code: -32601, message: 'Method not found' } })
  }
}
