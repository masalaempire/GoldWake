import {exchange,sweep,validRequest} from './lobby.ts'
import type {Database} from './lobby.ts'
import type {Update} from './packet.ts'

// Replaced at build time. Only files in the game asset manifest are served.
declare const FILES:Record<string,[string,string,boolean]>
const noCache={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}
export default {
  async fetch(req:Request,env:{DB:Database},ctx:{waitUntil(promise:Promise<unknown>):void}){
    const url=new URL(req.url)
    if(url.pathname==='/race'){
      if(req.method!=='POST')return new Response('Method not allowed',{status:405})
      if(req.headers.get('sec-fetch-site')==='cross-site')return new Response('Wrong origin',{status:403})
      if(!req.headers.get('content-type')?.startsWith('application/json'))return new Response('JSON required',{status:415})
      if(Number(req.headers.get('content-length'))>8192)return new Response(null,{status:413})
      const text=await req.text()
      if(text.length>8192)return new Response(null,{status:413})
      let r:Update
      try{r=JSON.parse(text)}catch{return new Response(null,{status:400})}
      if(!validRequest(r))return new Response(null,{status:400})
      const answer=await exchange(env.DB,r)
      if(Math.random()<.008)ctx.waitUntil(sweep(env.DB))
      return Response.json(answer,{headers:noCache})
    }
    if(url.pathname==='/health')return Response.json({game:'Goldwake',ok:true},{headers:noCache})
    if(req.method!=='GET'&&req.method!=='HEAD')return new Response(null,{status:405})
    const path=url.pathname==='/'?'/index.html':url.pathname
    const entry=FILES[path]
    if(!entry)return new Response('Not found',{status:404})
    const [type,data,binary]=entry
    const bytes=binary?Uint8Array.from(atob(data),c=>c.charCodeAt(0)):data
    return new Response(req.method==='HEAD'?null:bytes,{headers:{
      'Content-Type':type,'Cache-Control':path.startsWith('/fonts/')?'public, max-age=2592000':'public, max-age=0, must-revalidate',
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex, nofollow'
    }})
  }
}
