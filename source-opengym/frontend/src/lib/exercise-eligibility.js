import { eqAvailable, exAvailable } from './equipment.js'
import { buildMuscleHistory } from './muscle-intelligence.js'
import { allExercises, canonicalExId } from './exercises.js'
import { muscleCredits, muscleGroupsOf } from './muscles.js'

const lower = ['gluteal', 'quadriceps', 'hamstring', 'adductors', 'hip-flexors', 'calves', 'tibialis', 'lower-back']
const push = ['chest', 'deltoids', 'triceps', 'serratus']
const pull = ['upper-back', 'trapezius', 'biceps', 'forearm']
export const FOCUSES = { full: null, upper: [...push, ...pull], lower, push, pull, legs: lower.slice(0, -1) }
export const workoutFocusMuscles = (focus, custom) => Array.isArray(focus) ? focus : focus === 'custom' ? custom || [] : FOCUSES[focus] || null
const list = value => Array.isArray(value) ? value : []
const setIds = ids => new Set(list(ids).map(canonicalExId))
const normalizeMuscles = values => muscleGroupsOf({ primaries: list(values) })
export const selectionMode = value => ['history', 'favorites', 'new'].includes(value) ? value : 'history'

export function eligibility({ state = {}, history, active = state.active, constraints = active?.smartConstraints, focus = workoutFocusMuscles(active?.smartFocus, active?.smartMuscles), selection, excludedExercises, excludedMuscles, available } = {}) {
  const excludedIds = setIds(constraints?.excludedExercises ?? excludedExercises)
  const blocked = new Set(normalizeMuscles(constraints?.excludedMuscles ?? excludedMuscles ?? state.muscleExcluded))
  const favorites = setIds(constraints?.favorites ?? state.favEx)
  const used = setIds(active?.entries?.map(e => e.id))
  const performed = new Set(Array.from(history?.exerciseHistory?.keys() || [], canonicalExId))
  const mode = selectionMode(selection ?? constraints?.selection)
  const focused = focus == null ? null : normalizeMuscles(focus)
  const kit = available && setIds(available.map(ex => ex.id))
  return exercise => {
    if (!exercise?.id) return false
    const id = canonicalExId(exercise.id)
    if (excludedIds.has(id) || used.has(id)) return false
    if (kit && !kit.has(id)) return false
    if (Array.isArray(constraints?.equipment) ? !eqAvailable(constraints.equipment, exercise) : constraints?.equipment !== null && !exAvailable(state, exercise)) return false
    if (mode === 'history' && !performed.has(id) || mode === 'favorites' && !favorites.has(id)) return false
    // Exclusions describe anatomical involvement, not a volume credit preference.
    const credits = muscleCredits(exercise, 1)
    if (Object.keys(credits).some(m => blocked.has(m))) return false
    return focused == null || Object.keys(credits).some(m => credits[m].primary > 0 && focused.includes(m))
  }
}

export function canSuggestExercise(state, exercise) {
  const active = state.active
  if (!active || active.editingWorkoutId || active.backfill) return false
  const history = buildMuscleHistory({ workouts: state.workouts, catalogue: allExercises(state), activeWorkout: active, date: active.d })
  return eligibility({ state, history })(exercise)
}
