import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { zipSync } from 'fflate'
import { rmSync,existsSync, mkdirSync, copyFileSync, cpSync, readFileSync, writeFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

const serverOnly = process.argv.includes('--server')
mkdirSync('dist',{recursive:true})
copyFileSync('LICENSE','dist/LICENSE.txt')
if (process.argv.includes('--beijing')) {
  await build({ entryPoints: ['src/server/beijing.ts'], outfile: 'dist/beijing.cjs',
    bundle: true, platform: 'node', format: 'cjs', target: 'node22', legalComments: 'eof' })
  process.exit(0)
}
const edge=process.argv.includes('--site')
const durable=process.argv.includes('--cloudflare')
const web=edge?'.site-assets':durable?'dist/cloudflare':'dist/web'
if(!serverOnly)rmSync(web,{recursive:true,force:true})
mkdirSync(web,{recursive:true})
const opts = { bundle:true, logLevel:'warning', metafile:true, legalComments:'eof' }
const builds=[]
if(!edge&&!durable&&!process.argv.includes('--client')){
  builds.push(await build({...opts,entryPoints:['src/server/index.ts'],outfile:'dist/server.cjs',
    platform:'node',format:'cjs',target:'node22',define:{'process.env.NODE_ENV':'"production"'}}))
}
if(serverOnly)process.exit(0)
cpSync('public',web,{recursive:true,filter:src=>!edge||path.basename(src)!=='fps'})
copyFileSync('LICENSE',web+'/LICENSE.txt')
// The terms name a real operator. Refuse to publish them with blanks.
const legal=JSON.parse(readFileSync('legal.json','utf8'))
const blank=['operator','address','contact','law','courts'].filter(key=>!legal[key]?.trim())
if(durable&&blank.length)throw Error('Fill in '+blank.join(', ')+' in legal.json before building the public site.')
const escape=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c])
legal.version=readFileSync('src/shared/account.ts','utf8').match(/TERMS_VERSION = '([^']+)'/)[1]
if(existsSync(web+'/legal'))for(const file of ['terms.html','privacy.html']){
  const page=readFileSync(web+'/legal/'+file,'utf8')
    .replace('<!--draft-->',blank.length?'<p class="draft">Draft. This copy has no operator details, so these terms are not in force.</p>':'')
    .replace(/\{\{(\w+)\}\}/g,(_,key)=>escape(legal[key]?.trim()||'['+key+']'))
  writeFileSync(web+'/legal/'+file,page)
}
const fonts=[
 ['barlow',500],['barlow',600],['barlow',700],['barlow-condensed',600],['barlow-condensed',700],
 ['pirata-one',400]
]
mkdirSync(web+'/fonts',{recursive:true})
for(const [font,w] of fonts){
  const file=font+'-latin-'+w+'-normal.woff2'
  copyFileSync('node_modules/@fontsource/'+font+'/files/'+file,web+'/fonts/'+file)
  copyFileSync('node_modules/@fontsource/'+font+'/LICENSE',web+'/fonts/'+font+'-LICENSE.txt')
}
builds.push(await build({...opts,entryPoints:['src/client/main.ts'],outfile:web+'/game.js',
  define:{ARENA_ENABLED:String(!edge),ACCOUNTS_ENABLED:String(durable)},
  plugins:(edge||durable)?[{name:'managed-host',setup(ctx){ctx.onResolve({filter:/^\.\/net\.ts$/},()=>({path:path.resolve(durable?'src/cloudflare/fleet.ts':'src/edge/fleet.ts')}))}}]:[],
  platform:'browser',format:'esm',target:['chrome110','firefox115','safari16.4'],minify:true}))
if(!edge)builds.push(await build({...opts,entryPoints:['src/arena/client/main.ts'],outfile:web+'/fps/arena.js',
  define:{ARENA_REGIONS:String(durable)},
  platform:'browser',format:'esm',target:['chrome110','firefox115','safari16.4'],minify:true}))
if(durable)builds.push(await build({...opts,entryPoints:['src/arena/client/local-worker.ts'],outfile:web+'/fps/local-worker.js',
  platform:'browser',format:'esm',target:['chrome110','firefox115','safari16.4'],minify:true}))
// Include attribution for all dependencies in the portable distribution.
const packages=new Set()
for(const result of builds)for(const f of Object.keys(result.metafile.inputs)){
  if(!f.includes('node_modules/'))continue
  let dir=path.dirname(f)
  while(dir!=='.' && dir!=='node_modules'){
    if(existsSync(dir+'/package.json')&&JSON.parse(readFileSync(dir+'/package.json','utf8')).name){packages.add(dir);break}
    dir=path.dirname(dir)
  }
}
const notes=[]
for(const dir of [...packages].sort()){
  const f=readdirSync(dir).find(a=>/^licen[sc]e(\.txt|\.md)?$/i.test(a))
  const pkg=JSON.parse(readFileSync(dir+'/package.json','utf8'))
  notes.push(pkg.name+' '+pkg.version+' ('+pkg.license+')\n'+(f?readFileSync(dir+'/'+f,'utf8'):pkg.homepage||''))
}
if(durable){
  // Package a fresh standalone build. Its WebSockets stay on the laptop,
  // even when the browser blocks WebRTC on the Cloudflare version.
  execFileSync(process.execPath, ['scripts/build.mjs'], { stdio: 'inherit' })
  copyFileSync('dist/Goldwake-LAN.zip',web+'/fps/Goldwake-LAN.zip')
  writeFileSync(web+'/THIRD_PARTY.txt',notes.join('\n\n------------\n\n'))
  writeFileSync(web+'/_headers',[
    '/*','  X-Content-Type-Options: nosniff','  Referrer-Policy: no-referrer','  X-Robots-Tag: noindex',
    '/fonts/*','  Cache-Control: public, max-age=2592000, immutable',
    '/game.js','  Cache-Control: no-cache',
    '/account.css','  Cache-Control: no-cache',
    '/fps/*','  Cache-Control: no-cache',
    '/','  Cache-Control: no-cache',''
  ].join('\n'))
}else if(edge){
  writeFileSync(web+'/THIRD_PARTY.txt',notes.join('\n\n------------\n\n'))
  const mime={'.js':'text/javascript','.html':'text/html','.css':'text/css','.woff2':'font/woff2','.svg':'image/svg+xml','.txt':'text/plain'}
  const publicFiles={}
  for(const f of readdirSync(web,{recursive:true})){
    const ext=path.extname(f),type=mime[ext]
    if(!type)continue
    const binary=ext==='.woff2'
    publicFiles['/'+f]=[type+(binary?'':'; charset=utf-8'),readFileSync(path.join(web,f),binary?'base64':'utf8'),binary]
  }
  rmSync(web,{recursive:true,force:true})
  const dest=existsSync('.openai/hosting.json')?'dist':'dist/cloud'
  mkdirSync(dest+'/server',{recursive:true})
  await build({...opts,entryPoints:['src/edge/worker.ts'],outfile:dest+'/server/index.js',
    banner:{js:'const FILES='+JSON.stringify(publicFiles)+';'},platform:'browser',target:'es2022',format:'esm',minify:true})
  if(dest==='dist'){
    mkdirSync('dist/.openai',{recursive:true})
    copyFileSync('.openai/hosting.json','dist/.openai/hosting.json')
    cpSync('drizzle','dist/.openai/drizzle',{recursive:true})
  }
}else if(!process.argv.includes('--client')){
  writeFileSync('dist/THIRD_PARTY.txt',notes.join('\n\n------------\n\n'))
  cpSync('scripts/lan','dist',{ recursive:true })
  // Only ship the standalone web tree, server and named launch files.
  const files = ['server.cjs', 'THIRD_PARTY.txt', 'Local play.txt', 'host-lan.cjs',
    'Start Goldwake.command', 'Start Goldwake.cmd']
  for(const file of readdirSync(web,{recursive:true,withFileTypes:true})){
    if(!file.isFile() || file.name.startsWith('.'))continue
    const relative=path.relative('dist',path.join(file.parentPath,file.name)).split(path.sep).join('/')
    if(!relative.includes('/.'))files.push(relative)
  }
  const archive={}
  for(const file of files){
    const mode=file.endsWith('.command')?0o100755:0o100644
    archive['Goldwake-LAN/'+file]=[readFileSync('dist/'+file),{os:3,attrs:mode<<16}]
  }
  writeFileSync('dist/Goldwake-LAN.zip',zipSync(archive))
}
console.log('Built Goldwake in dist/')
