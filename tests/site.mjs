import {createServer} from 'node:http'
import {database} from './sqlite.ts'
import app from '../dist/cloud/server/index.js'
const DB=database()
const port=Number(process.env.PORT||4180)
const host='127.0.0.1'
createServer(async(req,res)=>{
  try{
    const data=[]
    for await(const chunk of req)data.push(chunk)
    const request=new Request('http://'+host+':'+port+req.url,{method:req.method,headers:req.headers,
      body:data.length?Buffer.concat(data):undefined})
    const reply=await app.fetch(request,{DB},{waitUntil(p){p.catch(console.error)}})
    res.writeHead(reply.status,Object.fromEntries(reply.headers))
    res.end(Buffer.from(await reply.arrayBuffer()))
  }catch(err){console.error(err);res.writeHead(500).end()}
}).listen(port,host,()=>console.log('Goldwake hosted build at http://'+host+':'+port))
