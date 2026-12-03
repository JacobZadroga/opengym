import { scheduleOneOff } from './gym-mcp.mjs'
import { validGrant } from './scoped-site-grant.mjs'

const respond = (value, status = 200) => Response.json(value, {
  status, headers: { 'Cache-Control': 'private, no-store' }
})

async function readBody(request) {
  const reader = request.body?.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: true })
  let size = 0, text = ''
  if (!reader) throw new Error('JSON body required.')
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > 32768) {
      await reader.cancel()
      throw new Error('Workout request exceeds 32 KB.')
    }
    text += decoder.decode(value, { stream: true })
  }
  return JSON.parse(text + decoder.decode())
}

export async function writeWorkoutSchedule(request, db, scheduleDigest, ownerBinding) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } })
  let uid
  try { uid = JSON.parse(ownerBinding).uid } catch {}
  if (!await validGrant(request, { uid, sha256: scheduleDigest })) {
    return respond({ error: 'Schedule access denied.' }, 403)
  }
  const visitor = request.headers.get('oai-authenticated-user-id')
  if (visitor && visitor !== uid) return respond({ error: 'Schedule access denied.' }, 403)
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    return respond({ error: 'Send application/json.' }, 415)
  }
  let args
  try { args = await readBody(request) } catch { return respond({ error: 'Send a valid JSON workout under 32 KB.' }, 400) }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return respond({ error: 'Send a workout object.' }, 400)
  try {
    const result = await scheduleOneOff(request.url, db, uid, args)
    return respond(result, result.conflict ? 409 : result.scheduled ? 201 : 200)
  } catch (error) {
    return respond({ error: error.message }, 400)
  }
}
