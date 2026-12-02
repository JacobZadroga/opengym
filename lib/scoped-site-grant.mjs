export async function validGrant(request,grant){
 if(typeof grant?.uid!=='string'||!grant.uid||!/^([0-9a-f]{64})$/.test(grant.sha256??''))return false;
 if(grant.expires!=null&&(!Number.isFinite(grant.expires)||grant.expires<=Date.now()))return false;
 const auth=request.headers.get('authorization')??'';
 const token=/^Bearer ([0-9a-f]{64})$/.exec(auth)?.[1];
 if(!token)return false;
 const supplied=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
 let diff=0;
 for(let i=0;i<supplied.length;i++)diff|=supplied[i]^parseInt(grant.sha256.slice(i*2,i*2+2),16);
 return diff===0;
}
