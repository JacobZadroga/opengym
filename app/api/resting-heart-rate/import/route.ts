import {env} from 'cloudflare:workers';
import {importHeartRate} from '../../../../lib/heart-rate-import.mjs';
export function POST(request:Request){const bindings=env as unknown as {DB:D1Database;RHR_IMPORT_GRANT?:string};return importHeartRate(request,bindings.DB,bindings.RHR_IMPORT_GRANT)}
