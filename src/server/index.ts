import {Server} from '@colyseus/core'
import {WebSocketTransport} from '@colyseus/ws-transport'
import express from 'express'
import {createServer} from 'node:https'
import {createServer as httpServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {SeaRoom} from './room.ts'
import {arenaRequest,attachArena} from './arena.ts'

const {TLS_KEY_FILE,TLS_CERT_FILE}=process.env
if(Boolean(TLS_KEY_FILE)!==Boolean(TLS_CERT_FILE))throw Error('Both TLS key and certificate paths are required')
const secure=TLS_KEY_FILE&&TLS_CERT_FILE?createServer({key:readFileSync(TLS_KEY_FILE),cert:readFileSync(TLS_CERT_FILE)}):undefined
const host=process.env.HOST||'127.0.0.1'
const port=Number(process.env.PORT||4173)
const web=join(__dirname,'web')
const server=secure??httpServer()
const transport=new WebSocketTransport({noServer:true,maxPayload:4096})
transport.attachToServer(server,{filter:req=>!arenaRequest(req)})
attachArena(server)
const app=new Server({
  greet:false,
  transport,
  express(router){
    router.disable('x-powered-by')
    router.get('/health',(_,res)=>res.json({game:'Goldwake',ok:true}))
    router.use(express.static(web,{etag:true,index:'index.html',maxAge:0}))
  }
})
app.define('sea',SeaRoom).filterBy(['channel'])
app.define('practice',SeaRoom)
app.listen(port,host).then(()=>console.log('Goldwake ready at '+(secure?'https':'http')+'://'+host+':'+port)).catch(e=>{console.error(e);process.exitCode=1})
