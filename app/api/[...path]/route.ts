import {env} from 'cloudflare:workers';
import {handleGym} from '../../../lib/gym-api.mjs';
const handler=(request:Request)=>handleGym(request,(env as unknown as {DB:D1Database}).DB);
export {handler as GET,handler as POST,handler as PUT,handler as DELETE,handler as PATCH};
