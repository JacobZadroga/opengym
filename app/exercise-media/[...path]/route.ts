export async function GET(request:Request){
 const path=new URL(request.url).pathname.slice('/exercise-media/'.length);
 if(!/^(?:still\/\d+\.webp|clip\/\d+\.(?:mp4|webp)|NOTICE\.md)$/.test(path))return new Response('Not found',{status:404});
 const res=await fetch(`https://raw.githubusercontent.com/JacobZadroga/opengym/main/catalogue/media/${path}`,{headers:request.headers.has('range')?{Range:request.headers.get('range')!}:{}});
 const headers=new Headers(res.headers);headers.set('Cross-Origin-Resource-Policy','same-origin');headers.set('Cache-Control','public,max-age=86400');headers.delete('set-cookie');return new Response(res.body,{status:res.status,headers});
}
