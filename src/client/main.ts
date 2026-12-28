import {FIRE,hasRound,ROUNDS,SCATTER,shotDamage,shotSpeed,reloadTime} from '../shared/gunnery.ts'
import {Stage} from './stage.ts'
import {potatoScale} from './render-scale.ts'
import {Voyage} from './voyage.ts'
import {Fleet} from './net.ts'
import {HUD,gold,safe,shipColor} from './hud.ts'
import {chart} from './chart.ts'
import {Chat} from './chat.ts'
import {Controls,el,html,label,isTouch} from './input.ts'
import type {Sheet} from './input.ts'
import {colorCss,icon} from './icons.ts'
import {Sound} from './sound.ts'
import {accountMenu} from './account.ts'
import {playerHtml} from './names.ts'
import {NAME_RESERVED} from '../shared/account.ts'
import {cleanName} from '../shared/protocol.ts'
import {CRESTS,SHIPS,TARGET,RACE_DURATION,atBase,clamp,raceClock,raceSecondsLeft,upgrades,upgradeCost,sailSpeed} from '../shared/world.ts'
import type {Ship} from '../shared/world.ts'
declare const ARENA_ENABLED: boolean
declare const ACCOUNTS_ENABLED: boolean

const gear = {
  swim:{icon:'water', stat:(_s:Ship,t:number)=>(3.85*(1+.18*t)).toFixed(1)+' m/s',label:'Personal swim speed'},
  rig:{icon:'flag', stat:(s:Ship,t:number)=>sailSpeed({...s,sail:1,rig:t}).toFixed(1)+' m/s',label:'Full sail speed'},
  power:{icon:'shot', stat:(s:Ship,t:number)=>shotDamage({...s,power:t})+' HP',label:'Hull damage'},
  powder:{icon:'powder', stat:(s:Ship,t:number)=>shotSpeed({...s,powder:t}).toFixed(1)+' m/s',label:'Cannonball speed'},
  reload:{icon:'reload',stat:(s:Ship,t:number)=>reloadTime({...s,reload:t}).toFixed(1)+' s',label:'Cannon reload'}
}
function start(){
  for(const node of document.querySelectorAll<HTMLElement>('[data-icon]'))node.innerHTML=icon(node.dataset.icon!)
  const stage=new Stage(el<HTMLCanvasElement>('scene')),view=new Voyage(stage),net=new Fleet()
  const ctl=new Controls(view,net),hud=new HUD(view,ctl),sound=new Sound()
  const chat=new Chat(ctl,net)
  view.onFootstep=(deck,volume)=>sound.play(deck?'plank':'walk',volume)
  const modal=el<HTMLDialogElement>('sheet'),handle=el<HTMLInputElement>('name')
  const settings=()=>'<div class="settings">'+
    '<label>Sound effects<button class="small" id="soundToggle">'+(sound.enabled?'On':'Off')+'</button></label>'+
    '<label>Look sensitivity<input id="aim" type="range" min=".3" max="2.6" step=".1" value="'+ctl.sensitivity+'"><output id="aimValue" for="aim">'+ctl.sensitivity.toFixed(1)+'</output></label>'+
    '<label>Camera bob<button class="small" id="sway">'+(view.sway?'On':'Off')+'</button></label>'+
    '<label>Graphics<select id="quality"><option value="1">High</option><option value="0.8">Balanced</option><option value="0.6">Low</option><option value="'+potatoScale+'">Potato</option></select></label>'+
    '<label>Performance<output id="connectionStats"></output></label>'+
    (net.timing&&view.player&&net.mode==='live'?
      '<label>Input confirmation<output id="confirmation"></output></label>'+
      '<label>Update gap (95th percentile)<output id="updateGap"></output></label>':'')+
    '<label>Display<button class="small" id="fullToggle">Fullscreen</button></label>'+
    '</div><p class="footnote" id="qualityReload" hidden>Reload from the harbor to apply the antialiasing change.</p>'
  let chosen=clamp(Number(localStorage.getItem('gw:flag'))||0,0,CRESTS.length-1),sheet:Sheet|null=null
  let firstPlay=localStorage.getItem('gw:how-to-play')!=='seen'
  let busy=false,lastTab=0,notification=0,joining=0
  let mapDraw:(()=>void)|null=null
  let finding:AbortController|undefined
  function name(){
    const pick=(xs:string[])=>xs[Math.floor(Math.random()*xs.length)]
    return pick(['Rogue','Lucky','Captain','Salty','Admiral','Red','Stormy','Tall','Jolly','Old'])+' '+pick(['Finch','Marlow','Pip','Keel','Drake','Wren','Morgan','Spar','Bramble','Skipper'])
  }
  handle.value=localStorage.getItem('gw:name')||name()
  const account=ACCOUNTS_ENABLED?accountMenu(handle,(_,changed)=>{
    if(changed)net.refreshAccount?.()
  }):undefined
  const playerName=()=>account?.user?.username??cleanName(handle.value)
  el('roll').onclick=()=>{if(!handle.readOnly)handle.value=name()}
  view.sway=Number(localStorage.getItem('gw:sway')??1)
  const changeFlag=(step:number)=>{
    chosen=(chosen+step+CRESTS.length)%CRESTS.length
    localStorage.setItem('gw:flag',String(chosen))
    stage.flag(chosen)
    label('flagName',CRESTS[chosen].name)
    el('flagIcon').style.color=colorCss(CRESTS[chosen].color)
  }
  changeFlag(0)
  el('prevFlag').onclick=()=>changeFlag(-1)
  el('nextFlag').onclick=()=>changeFlag(1)
  function toast(message:string){
    clearTimeout(notification)
    const n=el('notice')
    n.textContent=message;n.classList.add('live')
    notification=window.setTimeout(()=>{n.textContent='';n.classList.remove('live')},3000)
  }
  function soundControl(){
    html('sound',icon(sound.enabled?'sound':'muted'))
    el('sound').title=sound.enabled?'Mute':'Enable sound'
    el('sound').setAttribute('aria-pressed',String(sound.enabled))
    if(sheet==='settings')label('soundToggle',sound.enabled?'On':'Off')
  }
  const toggleSound=()=>{sound.mute(sound.enabled);soundControl()}
  el('sound').onclick=toggleSound;soundControl()
  const fullscreen=async()=>{
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{toast('Use your browser’s fullscreen control.')}
  }
  el('expand').onclick=fullscreen
  document.addEventListener('fullscreenchange',()=>html('expand',icon(document.fullscreenElement?'minimize':'expand')))
  document.addEventListener('pointerdown',e=>{
    if((e.target as HTMLElement).closest('button')){sound.unlock();sound.play('click')}
  },{capture:true})
  function close(shouldLock=true){
    finding?.abort();finding=undefined
    sheet=null;mapDraw=null
    if(modal.open)modal.close()
    if(view.player&&!view.frame?.win){
      ctl.paused=false
      if(shouldLock)ctl.lock()
    }
  }
  function dock(){
    chat.clear()
    ctl.paused=true;ctl.reset();ctl.unlock();close(false);ctl.paused=true;
    el('hud').hidden=true;el('harbor').hidden=false;view.clear()
    el('log').replaceChildren()
    unlockJoin()
    void account?.refresh()
    const link=new URL(location.href);link.searchParams.delete('room');history.replaceState(null,'',link);net.invited=link.searchParams.get('sea')||''
    void net.connect()
  }
  function unlockJoin(){
    busy=false;clearTimeout(joining)
    el('signup').removeAttribute('aria-busy')
    for(const id of ['create','join','practice'])el<HTMLButtonElement>(id).disabled=false
  }
  function refused(msg:string){
    unlockJoin()
    if(modal.open){
      const n=el('sheetError')
      if(n)n.textContent=msg
    }else toast(msg)
  }
  async function join(ship:number,practice=false,helpers=false){
    if(busy)return
    const player=playerName()
    if(!player){handle.focus();toast('Choose a pirate name first.');return}
    sound.unlock()
    if(modal.open)close(false)
    if(!firstPlay)ctl.lock()
    busy=true
    el('signup').setAttribute('aria-busy','true')
    for(const id of ['create','join','practice'])el<HTMLButtonElement>(id).disabled=true
    joining=window.setTimeout(()=>{ctl.unlock();refused('No reply from the server. Please try again.')},10000)
    if(account)await account.ready
    if(!busy)return
    if(practice||!net.connected)await net.connect(practice?'practice':'live')
    if(!net.room||!net.connected){ctl.unlock();unlockJoin();return}
    net.crew({ship,name:account?.user?.username??player,flag:chosen,helpers})
  }
  function newShip(practice=false){
    if(busy)return
    if(!playerName()){handle.focus();toast('Choose a pirate name first.');return}
    show('helpers',practice)
  }
  el('signup').onsubmit=e=>{e.preventDefault();newShip()}
  el('practice').onclick=()=>newShip(true)
  if(ARENA_ENABLED){
    el('fpsMode').hidden=false
    el('fpsMode').onclick=()=>{
      const player=playerName()
      if(player&&!account?.user)localStorage.setItem('gw:name',player)
      sessionStorage.setItem('gw:harbor',location.search)
      location.assign('/fps/')
    }
  }
  el('join').onclick=()=>show('crew')
  el('help').onclick=()=>show('help')
  el('settings').onclick=()=>show('settings')
  el('invite').onclick=()=>show('invite')
  el('pauseBtn').onclick=()=>show('pause')
  el('crewBtn').onclick=()=>show('crew')
  el('chartBtn').onclick=()=>show('chart')
  el('shipStatus').onclick=()=>show('standings')
  el('score').onclick=()=>show('shop')
  el('close').onclick=()=>close()
  function forced(){return sheet==='results'||sheet==='lost'}
  modal.oncancel=e=>{e.preventDefault();if(!forced())close(false)}
  // Let the browser navigate the open log and operate its native controls.
  modal.onkeydown=e=>{
    if(e.code==='Tab'||e.code==='Space'||e.code.startsWith('Arrow')||e.target instanceof HTMLSelectElement)e.stopPropagation()
  }
  modal.onclick=e=>{
    if(e.target===modal&&!forced())close()
  }
  function crewCard(s:Ship){
    const f=net.current!,people=f.players.filter(p=>p.team===s.id)
    const mine=view.player?.team===s.id
    const joinable=sheet==='crew'&&!mine
    const suffix=mine?'<small>You</small>':joinable?'<button class="small" data-ship="'+s.id+'">Join</button>':''
    const cargo=sheet==='standings'?'<small class="onboard">'+gold(hud.cargo.get(s.id)??0)+' gold aboard</small>':''
    return '<div class="crewLine '+(mine?'mine':'')+'"><span style="color:'+shipColor(s)+'">'+icon('flag')+'</span><div><b>'+SHIPS[s.slot]+'</b>'+cargo+'<small>'+people.map(playerHtml).join(', ')+'</small></div><span>'+icon('crew')+' '+people.length+'</span><span>'+gold(s.score)+coin+'</span>'+suffix+'</div>'
  }
  const coin=icon('coin')
  function updateStats(){
    const connection=net.mode==='practice'?'Practice':!net.connected?'Offline':net.latency?net.latency+' ms ping':'Measuring ping…'
    label('connectionStats',connection+(fps?' · '+fps+' FPS':''))
    if(net.timing&&el('confirmation')){
      const {confirmationMs,gapMs}=net.timing
      label('confirmation',confirmationMs?confirmationMs+' ms':'Measuring…')
      label('updateGap',gapMs?gapMs+' ms':'Measuring…')
    }
  }
  function refreshSheet(){
    const f=net.current,p=view.player
    if(sheet==='crew'||sheet==='standings'||sheet==='results'){
      const ships=(f?.ships??[]).slice().sort((a,b)=>b.score-a.score||a.id-b.id)
      const time=f?raceClock(raceSecondsLeft(f.t,f.since)):raceClock(RACE_DURATION)
      const empty='<div class="nobody">'+icon('ship')+'<b>No crews at sea yet</b><p>Create the first ship and invite a friend to join.</p></div>'
      const list=el('crewList')
      const rows=sheet==='results'&&f?.finish?f.finish.teams.map(team=>
        '<div class="crewLine '+(team.id===p?.team?'mine':'')+'"><span style="color:'+colorCss(CRESTS[team.flag].color)+'">'+icon('flag')+'</span><div><b>'+SHIPS[team.slot]+'</b>'+'<small>'+team.crew.map(safe).join(', ')+'</small></div><span>'+team.trips+' '+(team.trips===1?'trip':'trips')+'</span><span>'+gold(team.score)+coin+'</span></div>').join(''):ships.map(crewCard).join('')||empty
      if(list.dataset.rows!==rows){
        list.innerHTML=rows;list.dataset.rows=rows
        for(const b of list.querySelectorAll<HTMLButtonElement>('[data-ship]'))b.onclick=()=>void join(Number(b.dataset.ship))
      }
      const cooldown=p&&f?Math.max(0,Math.ceil(p.switchAt-f.t)):0
      if(sheet==='crew'){
        const fresh=f?.players.every(u=>u.bot)
        label('sheetNote',cooldown?'Crew change available in '+cooldown+' s':p?
          'Joining another ship leaves your current crew.':fresh?'Choose a ship to start a fresh race.':time+' left · Choose a crew to sail with.')
        for(const b of modal.querySelectorAll<HTMLButtonElement>('[data-ship], #newShip'))b.disabled=!!cooldown||!!f?.win&&!fresh
      }
      if(sheet==='standings')label('sheetNote',time+' left · First to '+gold(TARGET)+' gold or most banked when time runs out')
      if(sheet==='results'&&f){
        const win=f.finish?.teams.find(s=>s.id===f.win)||ships.find(s=>s.id===f.win)
        const winners=f.finish?.winners??[f.win]
        if(win)label('sheetTitle',winners.length>1?(p&&winners.includes(p.team)?'Shared victory!':'Tie for first!'):
          win.id===p?.team?'Victory!':SHIPS[win.slot]+' wins!')
        const reason=f.finish?.reason==='time'?'Time’s up':'Race time'
        label('sheetNote',reason+' · '+raceClock(f.finish?.elapsed??0)+' · Next race in '+Math.max(0,Math.ceil(f.next-f.t))+' s · '+f.ready+' ready')
      }
    }
    if(sheet==='shop'&&f&&p){
      const s=f.ships.find(s=>s.id===p.team)
      if(!s)return
      label('purse',gold(p.wallet))
      const open=atBase(p,s)
      el('shopPort').classList.toggle('open',open)
      label('shopPort',open?'Docked · '+SHIPS[s.slot]+' Cay':'Return with your ship to '+SHIPS[s.slot]+' Cay to buy upgrades.')
      for(const ammo of [SCATTER,FIRE]){
        const {id,cost}=ROUNDS[ammo],owned=hasRound(s,ammo)
        const button=el<HTMLButtonElement>('buy'+id)
        label('stat'+id,(ammo===SCATTER?'7 × ':'')+shotDamage(s,ammo)+' damage · '+reloadTime(s,ammo).toFixed(2).replace(/0$/,'')+' s')
        button.disabled=!open||owned||p.wallet<cost
        button.textContent=owned?'Unlocked':gold(cost)+' gold'
      }
      for(const {id,key} of upgrades){
        const tier=key==='swim'?p.swim:s[key],cost=upgradeCost(tier),stat=gear[key].stat
        label('tier'+id,'Level '+tier+' / 3')
        label('stat'+id,stat(s,tier)+(cost?' → '+stat(s,tier+1):''))
        const button=el<HTMLButtonElement>('buy'+id)
        button.disabled=!open||!cost||p.wallet<cost
        button.textContent=cost?gold(cost)+' gold':'Max level'
      }
    }
    if(sheet==='chart')mapDraw?.()
  }
  function show(next:Sheet,practice=false){
    if(view.frame?.win&&next!=='results'&&next!=='lost')return
    if(sheet===next&&!forced()){close();return}
    finding?.abort();finding=undefined
    chat.close(false)
    sheet=next;ctl.paused=true;ctl.reset();ctl.unlock();mapDraw=null
    const put=(title:string,body:string)=>{
      label('sheetTitle',title)
      modal.className=next;el('close').hidden=forced()
      el('sheetBody').innerHTML=body+'<p id="sheetError" role="alert"></p>'
      if(!modal.open)modal.showModal()
      modal.scrollTop=0
    }
    const bind=(target:string,fn:()=>void)=>{el(target).onclick=fn}
    const row=(id:string,mark:string,name:string)=>'<button class="choice" id="'+id+'">'+icon(mark)+'<span>'+name+'</span>'+icon('chevron')+'</button>'
    const btn=(id:string,text:string,style='')=>'<button id="'+id+'" class="small '+style+'">'+text+'</button>'
    switch(next){
      case 'helpers':{
        const solo=practice||net.mode==='practice'
        put('Fill your crew?', '<p class="sub">Add up to two helpers or sail solo. Take the helm at any time.</p>'+
          '<div class="roles"><div>'+icon('chest')+'<span><b>At the island</b>Both helpers hunt for treasure and rush back if attacked.</span></div>'+
          '<div>'+icon('wheel')+'<span><b>At the helm</b>They steer when the wheel is free and bring the gold home once everyone is aboard.</span></div></div>'+
          (solo?'':'<p class="footnote">Friends can join either way. Each takes a helper’s place.</p>')+
          '<div class="actions">'+btn('sailSolo','Sail solo')+btn('fillCrew','Add helpers','yellow')+'</div>')
        bind('sailSolo',()=>void join(0,practice,false))
        bind('fillCrew',()=>void join(0,practice,true))
        break
      }
      case 'intro':{
        const use=isTouch?'Use':'E'
        put('How to play','<p class="sub">Bank <strong>'+gold(TARGET)+' gold</strong> first or have the most gold banked after <strong>'+RACE_DURATION/60+' minutes</strong>.</p>'+
          '<div class="roles"><div>'+icon('wheel')+'<span><b>Sail to Goldheart</b>'+
          (isTouch?'Tap Use at the wheel. Steer with the stick and tap Stop near shore. Tap Use again to let go.':'Press E at the wheel. Steer with WASD and stop with Space. Press E to let go.')+'</span></div>'+
          '<div>'+icon('scan')+'<span><b>Find treasure</b>Walk ashore and press '+use+' to pick up a chest. '+
          (isTouch?'Equip the scanner and tap Scan':'Hold Shift to run. Equip the scanner with 5 and press F')+' when the signal is strong.</span></div>'+
          '<div>'+icon('chest')+'<span><b>Bring it home</b>Swim into your ship to climb aboard. Press '+use+' to stow the chest, then sail to your lighthouse to bank it.</span></div></div>'+
          '<p class="footnote">'+(isTouch?'Tap a weapon on the belt, then Aim and Fire.':'Use 1–4 for weapons, 5 for the scanner and 6 for binoculars. Click to fire.')+' '+(isTouch?'Tap Chat to message everyone or switch to Team.':'Enter opens global chat. T opens team chat.')+'</p>'+
          '<div class="actions">'+btn('allControls','All controls')+btn('startPlaying','Got it','yellow')+'</div>')
        bind('allControls',()=>show('help'))
        bind('startPlaying',()=>close())
        break
      }
      case 'pause':
        put('Ship’s log','<p class="sub">The race continues while you’re here.</p>'+
        row('back','wheel','Back to deck')+row('openChart','map','Island chart')+row('openCrew','crew','Crew & standings')+
        row('openShop','upgrade','Upgrades')+(net.mode==='live'?row('sendLink','link','Invite friends'):'')+
        (view.player?.deck!==view.player?.team?row('recall','ship','Return to ship'):'')+row('read','book','How to play')+row('pref','gear','Settings')+
        row('exit','cross','Leave race'))
        bind('back',()=>close());bind('openChart',()=>show('chart'));bind('openCrew',()=>show('crew'))
        bind('openShop',()=>show('shop'));bind('read',()=>show('help'));bind('pref',()=>show('settings'));bind('exit',()=>show('quit'))
        if(el('sendLink'))bind('sendLink',()=>show('invite'))
        if(el('recall'))bind('recall',()=>show('return'))
        break
      case 'quit':case 'return':
        put(next==='quit'?'Leave this race?':'Return to your ship?', '<p class="sub">'+
        (next==='quit'?'You’ll leave your crew and lose your personal upgrades.':'You’ll reappear on deck after four seconds. Any treasure you carry will drop here.')+
        '</p><div class="actions">'+btn('stay','Cancel')+btn('confirm',next==='quit'?'Leave race':'Return to ship','yellow')+'</div>')
        bind('stay',()=>close());bind('confirm',()=>{if(next==='quit')dock();else {ctl.act('recall');close()}});break
      case 'standings':case 'crew':case 'results':{
        const results=next==='results'
        put(results?'Race complete':next==='crew'?(view.player?'Change crew':'Join crew'):'Standings',
          '<p class="sub" id="sheetNote">'+(net.mode==='practice'?'Practice race · ':'')+'First to '+gold(TARGET)+' gold</p><div id="crewList"></div>'+
          '<div class="actions">'+(results?btn('end','Harbor')+btn('again','Ready for next race','yellow'):
            next==='crew'?(net.mode==='live'?btn('share','Invite friends'):'')+btn('newShip','Create ship','yellow'):btn('done','Back to deck','yellow'))+'</div>')
        if(el('newShip'))bind('newShip',()=>newShip())
        if(el('share'))bind('share',()=>show('invite'))
        if(el('again'))bind('again',()=>{ctl.act('ready');label('again','Ready!');el<HTMLButtonElement>('again').disabled=true})
        if(el('end'))bind('end',dock)
        if(el('done'))bind('done',()=>close())
        break
      }
      case 'help':{
        const grid=isTouch?[
          ['Chat · switch channel','Chat · tap Global or Team'],['Move · look','Left stick · drag scene'],['Station or treasure','Use'],['Board a ship','Move into its hull'],['Jump · stop','Jump / Stop'],['Tools · combat','Select a gun · Aim · Fire'],['Binoculars','Look / Lower'],['Cannon rounds','Tap a round on the belt'],['Chart · crew · upgrades','Tap the HUD labels']
        ]:[
          ['Global · team chat','Enter · T'],['Send · cancel','Enter · Esc'],['Move · sprint','W A S D · Shift'],['Look around','Mouse or arrows'],['Station · take · place','E'],['Board any ship','Move into its hull'],['Jump · climb','Space'],['Helm','W ahead · S reverse · A D turn'],['Stop the ship','Space at helm'],['Set sails','W open · S shorten'],['Select gear','1 – 6 or scroll'],['Flintlock · rifle','1 · 2'],['Blunderbuss · knife','3 · 4'],['Scanner · binoculars','5 · 6'],['Aim or zoom','Hold right click or Q'],['Use gear · fire','Click or F'],['Cannon rounds','1 – 3 or scroll at a cannon'],['Map · upgrades','M · B'],['Crew · scores','C · Tab'],['Return to ship','R'],['Ship’s log','Esc or P']
        ]
        put('How to play','<p class="sub">Bank <strong>'+gold(TARGET)+' gold</strong> first or lead after '+RACE_DURATION/60+' minutes. Tied leaders share the win. Fallen pirates drop their treasure. Wrecks leave floating cargo for anyone to recover. Banked gold stays safe.</p>'+
          '<div class="steps"><p><b>1</b>Sail to Goldheart. Stop at a beach or follow the southern river up to the falls.</p>'+
          '<p><b>2</b>Guard the ship or walk ashore. Find 500-gold chests on beaches and jungle trails. Follow the scanner signal and scan within 10 m to uncover 2,000 gold.</p>'+
          '<p><b>3</b>Board your ship and set the chest down. Sail within 46 m of your lighthouse to bank cargo and buy upgrades.</p></div>'+
          '<p class="footnote">Both helpers hunt for treasure at a stop and return to defend the ship if attacked. Leave the wheel free and they’ll sail the cargo home once everyone is back aboard. '+(isTouch?'Tap Use':'Press E')+' at the wheel to take over.</p>'+
          '<p class="footnote">'+(isTouch?'Tap Chat and tap the channel to switch. Tap Send to post.':'Press Enter for global chat or T for team chat. Enter sends and Esc cancels.')+' Gold names reach everyone in this race. Turquoise names are for your crew only. Messages fade after seven seconds.</p>'+
          '<div class="keys">'+grid.map(([what,how])=>'<div><span>'+what+'</span><b>'+how+'</b></div>').join('')+'</div>'+
          '<p class="footnote">Guns reload automatically. Ramming damages both hulls. Buy Scatter for a wide spread or Fireshot for 64–70 damage up close. Rival crews return fire when hit. Check ship names for cargo before boarding. Crews and ships respawn in 10 seconds. The coral triangle on the compass points to the nearest rival.</p>')
        break
      }
      case 'settings':
        put('Settings',settings());updateStats()
        bind('soundToggle',toggleSound)
        bind('fullToggle',()=>void fullscreen())
        bind('sway',()=>{view.sway=1-view.sway;localStorage.setItem('gw:sway',String(view.sway));label('sway',view.sway?'On':'Off')})
        el<HTMLInputElement>('aim').oninput=e=>{
          ctl.sensitivity=Number((e.target as HTMLInputElement).value);localStorage.setItem('gw:aim',String(ctl.sensitivity))
          label('aimValue',ctl.sensitivity.toFixed(1))
        }
        el<HTMLSelectElement>('quality').value=String(stage.quality)
        el('qualityReload').hidden=stage.startedOnPotato===stage.potato
        el<HTMLSelectElement>('quality').onchange=e=>{
          stage.quality=Number((e.target as HTMLSelectElement).value);stage.resize()
          localStorage.setItem('gw:quality',String(stage.quality))
          el('qualityReload').hidden=stage.startedOnPotato===stage.potato
        }
        break
      case 'shop':
        put('Outfitter','<div class="shopHead"><span id="shopPort"></span><span>'+coin+' <strong id="purse"></strong></span></div>'+
          ROUNDS.slice(1).map(({id,icon:mark,name},n)=>
            '<div class="product">'+icon(mark)+'<div><h3>'+name+' <small>Round '+(n+2)+'</small></h3>'+
            '<p>'+(n?'Short range':'Wide spread')+' <b id="stat'+id+'"></b></p></div>'+btn('buy'+id,'Buy','yellow')+'</div>').join('')+
          [...upgrades.slice(1),upgrades[0]].map(({id,key,name})=>
            '<div class="product">'+icon(gear[key].icon)+'<div><h3>'+name+' <small id="tier'+id+'"></small></h3>'+
            '<p>'+gear[key].label+' <b id="stat'+id+'"></b></p></div>'+btn('buy'+id,'Buy','yellow')+'</div>').join('')+
          '<p class="footnote">Swift swim is personal. All other upgrades help the whole crew. Spending keeps your score intact. Upgrades last until the next race.</p>')
        for(const {id} of [...ROUNDS.slice(1),...upgrades])bind('buy'+id,()=>ctl.act('buy',id))
        break
      case 'chart':
        put('Island chart','<p id="mapHint" class="sub"></p><canvas id="map" width="800" height="800" aria-label="Chart of Goldheart, its river, crew bases and ships"></canvas><div class="legend"><span>▲ Your ship</span><span id="mapKey"></span>'+btn('mapZoom','Zoom in')+'</div>')
        mapDraw=chart(hud);break
      case 'invite':{
        const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname)
        const note=local?'This link works on this computer. For other devices, start the LAN server and open its network address.':
          !view.player&&net.findRace?'A separate race tests Asia-Pacific routes from this device. For lower ping, have a friend on a direct connection near your group start it and share the new link.':'Anyone with this link can play in the same sea.'
        put('Invite friends','<p class="sub">Share this race link. Friends can join your crew or create a rival ship.</p>'+
          '<div class="linkrow"><input id="shareUrl" aria-label="Race link" readonly>'+btn('copy','Copy link','yellow')+'</div>'+
          '<p class="footnote">'+note+'</p>'+(!view.player?'<div class="actions">'+btn('group','Start a separate race')+'</div>':''))
        if(el('group'))bind('group',async()=>{
          const url=new URL(location.origin)
          if(net.findRace){
            const check=finding=new AbortController()
            el<HTMLButtonElement>('group').disabled=el<HTMLButtonElement>('copy').disabled=true
            label('group','Checking connections…')
            const code=await net.findRace(check.signal)
            if(check.signal.aborted)return
            url.searchParams.set('sea',code)
          }else url.searchParams.set('sea',Array.from(crypto.getRandomValues(new Uint8Array(5)),n=>n.toString(16).padStart(2,'0')).join('').toUpperCase())
          location.assign(url.href)
        })
        const field=el<HTMLInputElement>('shareUrl');field.value=net.link()
        field.onclick=()=>field.select()
        bind('copy',async()=>{
          try{await navigator.clipboard.writeText(field.value);label('copy','Copied!')}
          catch{field.select();label('copy','Selected')}
        });break
      }
      case 'lost':
        put('Lost at sea','<p class="sub" id="lostWhy">The connection closed.</p><div class="actions">'+btn('retry','Reconnect','yellow')+btn('returnDock','Open sea')+'</div>')
        bind('returnDock',dock);bind('retry',()=>{close(false);ctl.paused=true;view.clear();el('harbor').hidden=false;el('hud').hidden=true;unlockJoin();void net.connect()})
        break
    }
    refreshSheet()
  }
  ctl.onCannon=()=>{if(view.ignite())sound.play('cannon',1,0,view.player?.ammo)}
  ctl.onGun=seq=>{const fx=view.fireGun(seq,ctl.aiming);if(fx)sound.play(fx)}
  ctl.onSelect=()=>{if(view.frame&&view.player)hud.update(view.frame,view.player)}
  ctl.onPanel=s=>s==='close'?close():show(s)
  net.onStatus=s=>{
    document.querySelector('.net')!.className='net '+(net.connected?'good':s==='Offline'||s==='Disconnected'?'off':'')
    label('network',s)
    if(!net.connected&&view.player)toast(s)
  }
  net.onError=msg=>{
    unlockJoin();show('lost');label('lostWhy',msg)
  }
  net.onRefusal=s=>{
    if(!view.player)ctl.unlock()
    refused(s)
    if(s===NAME_RESERVED){
      if(account?.user){net.refreshAccount?.();void account.refresh()}
      else handle.select()
    }
  }
  function harborStatus(ships:number){
    label('network',(net.invited?'Shared sea':'Open sea')+' · '+ships+(ships===1?' ship':' ships')+
      (net.latency?' · '+net.latency+' ms':''))
  }
  net.onFrame=f=>{
    const p=f.players.find(p=>p.id===f.self)
    if(p){
      const was=view.player
      if(!was&&!account?.user&&(!account||p.guest||net.mode==='practice'))localStorage.setItem('gw:name',p.name)
      if(!was||was.team!==p.team||view.frame?.epoch!==f.epoch)chat.clear()
      if(!was||was.team!==p.team){
        unlockJoin();el('splash').hidden=true;el('harbor').hidden=true;el('hud').hidden=false
        close(false);ctl.paused=false;ctl.reset()
        sound.play('board')
      }
      view.accept(f,f.replayMs??net.latency)
      hud.update(f,view.player??p)
      if(!p.station&&!p.dead&&!p.held&&p.item===3&&!p.toolReady)sound.signal(f.hint)
      sound.flybys(f.shots,p.team,stage.camera.position,-stage.camera.rotation.y)
      if(firstPlay&&!f.win){
        firstPlay=false
        localStorage.setItem('gw:how-to-play','seen')
        show('intro')
      }
      if(f.win&&sheet!=='results'){show('results')}
      if(!f.win&&sheet==='results'){close(false);hud.pin=null;ctl.fallback=true;toast('A new race begins!')}
    }else{
      const ships=f.ships.length
      harborStatus(ships)
      if(sheet==='invite'){
        const field=el<HTMLInputElement>('shareUrl')
        if(field&&field.value!==net.link())field.value=net.link()
      }
      label('crewNum',ships?ships+(ships===1?' ship':' ships'):'')
    }
    if(sheet&&performance.now()-lastTab>225){refreshSheet();lastTab=performance.now()}
  }
  net.onNotice=events=>{
    for(const e of events){
      if(e.type==='chat'){chat.receive(e);continue}
      if(view.confirmedIgnition(e)||view.confirmedGun(e))continue
      if(e.type==='steal'&&e.team===view.player?.team){
        toast(e.text??'Your ship has been raided!')
        sound.play('raid')
      }else if(e.type==='toast'||e.type==='bell'){if(e.text)toast(e.text)}
      else hud.effect(e)
      sound.effect(e,stage.camera.position,-stage.camera.rotation.y)
      view.fx(e)
    }
  }
  function setVisible(){
    el('splash').hidden=true
    if(!net.room)void net.connect()
  }
  let last=0,fps=0,sampleStart=0,frames=0
  const loop=(ms:number)=>{
    const t=ms/1000
    if(!view.player&&last&&t-last<1/33){requestAnimationFrame(loop);return}
    const dt=Math.min(.086,t-last);last=t
    frames++
    if(t-sampleStart>=.6){
      fps=Math.round(frames/(t-sampleStart));sampleStart=t;frames=0
      if(view.player&&!sheet)stage.adjustResolution(fps)
      if(!view.player&&net.connected&&net.current)harborStatus(net.current.ships.length)
      if(sheet==='settings')updateStats()
    }
    if(!view.player)stage.menu(t)
    else {
      const input=ctl.tick(t,dt)
      view.render(t,dt,input);hud.draw(dt)
    }
    requestAnimationFrame(loop)
  }
  loop(0);setVisible()
}
try{start()}catch(err){
  console.error(err)
  el('splash').innerHTML='<img width="54" src="/pennant.svg" alt=""><p>Goldwake needs WebGL 2. Try a browser with hardware acceleration enabled.</p>'
}
