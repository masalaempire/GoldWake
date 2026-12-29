import { checkBrowserLAN, privateIPv4 } from './lan-address.ts'
import { cleanName } from '../../shared/protocol.ts'
import { NAME_RESERVED, PARKOUR_TIERS } from '../../shared/account.ts'
import { CHECKPOINTS, FINISH, checkpoint } from '../parkour.ts'
import { accountMenu, coinsLabel } from '../../client/account.ts'
import { collection } from './collection.ts'
import { heldSkin } from '../skins.ts'
import { SIZES, arenaMode, courseForRoom, isCourse, type Course, beijingRoom, northeastRoom, mapName, teamName, withMode, isSize, localCode, localRoom, publicRoom, readLocalCode, roomKey, type ArenaMode, type Side, type Size } from '../catalog.ts'
import type { Snapshot } from '../protocol.ts'
import { defaults, formatRounds, halftime, sameRules, type Rules } from '../rules.ts'
import { offer } from '../shop.ts'
import { ArenaSound } from './audio.ts'
import { cloud, Connection } from './connection.ts'
import { Controls, touch, type MenuAction } from './controls.ts'
import { bindEditor } from './bind-editor.ts'
import { slotActions } from './bindings.ts'
import { Hud } from './hud.ts'
import { lobbySettings } from './lobby-settings.ts'
import { Replay } from './replay.ts'
import { $, Armory, hide, icons, lineup, seconds, text, toast } from './ui.ts'
import { graphicsMenu } from './graphics-menu.ts'
import { View } from './view.ts'

declare const ARENA_REGIONS: boolean

function start() {
  icons()
  const sound = new ArenaSound(), net = new Connection()
  const replay = new Replay()
  const search = new URLSearchParams(location.search)
  const entry = $<HTMLFormElement>('enter'), alias = $<HTMLInputElement>('alias')
  const action = $<HTMLButtonElement>('play'), side = $<HTMLSelectElement>('side')
  const hostIP = $<HTMLInputElement>('hostIP')
  const pin = $<HTMLInputElement>('localCode'), region = $<HTMLSelectElement>('region')
  let regionSelected = false, coinTimer = 0, recentCoins = 0
  region.value = 'BJ'
  const link = $<HTMLInputElement>('link'), say = $<HTMLInputElement>('say')
  const playerName = localStorage.getItem('gw:name') || 'Finch ' + Math.floor(100 + 900 * Math.random())
  alias.value = playerName
  const from = new URLSearchParams(sessionStorage.getItem('gw:harbor') ?? '')
  const harbor = new URL('/', location.href)
  for (const key of ['room', 'sea']) if (from.get(key)) harbor.searchParams.set(key, from.get(key)!)
  $<HTMLAnchorElement>('harbor').href = harbor.href
  const raw = search.get('room') ?? ''
  const invitedCode = localRoom(readLocalCode(raw)) ? readLocalCode(raw) : raw
  const invitedSize = localRoom(invitedCode) ? 5 : Number(search.get('size'))
  let invited = !!roomKey(invitedCode, invitedSize)
  let size: Size = invited && isSize(invitedSize) ? invitedSize : 1
  const requested = search.get('game')
  let matchMode: ArenaMode = invited ? arenaMode(invitedCode) : requested === 'parkour' || requested === 'defusal' ? requested : 'elimination'
  const coursePicker = $<HTMLSelectElement>('course')
  const requestedCourse = search.get('course')
  let course: Course = invited ? courseForRoom(invitedCode) : isCourse(requestedCourse) ? requestedCourse : 'highwater'
  const view = new View($<HTMLCanvasElement>('world'), sound, matchMode, course)
  $('prizeTiers').replaceChildren(...PARKOUR_TIERS.map(({ underMs, coins }, i) => {
    const cell = document.createElement('span'), amount = document.createElement('b')
    const from = i ? PARKOUR_TIERS[i - 1].underMs / 1000 : 0
    const seconds = underMs / 1000
    const label = !i ? 'Under ' + seconds + 's' : Number.isFinite(seconds) ? from + '–' + (seconds - .01).toFixed(2) + 's' : from + 's+'
    amount.textContent = String(coins)
    cell.append(label, amount)
    return cell
  }))
  const ctl = new Controls($<HTMLCanvasElement>('world'), net)
  const hud = new Hud(view, ctl, net), shop = new Armory(view.pictures, ctl.bindings)
  let code = invited ? invitedCode : search.get('mode') === 'local' ? 'LOCAL' : 'OPEN'
  let panel: 'shop' | 'pause' | 'chat' | '' = '', teamChat = false, joining = false
  let frame: Snapshot | undefined, latest = 0, frames = 0, measured = 0, fps = 0
  let buyTick = 0
  const drafts: Record<ArenaMode, Rules> = { elimination: defaults('elimination'), defusal: defaults('defusal'), parkour: defaults('parkour') }
  const creating = () => matchMode !== 'parkour' && !invited && (code === '' || (code === 'LOCAL' && !pin.value.trim()))
  const lobby = lobbySettings(rules => {
    if (!frame && creating()) {
      drafts[matchMode] = rules
      updateLobby()
      settings()
    } else if (frame?.phase === 'warmup' && frame.host === net.id) {
      if (!net.send({ t: 'configure', rules })) {
        lobby.refresh(matchMode, 'host', frame.rules ?? defaults(matchMode), true)
        toast('Reconnect to change lobby settings.')
      }
    }
  })
  const check = $<HTMLButtonElement>('checkLAN')
  const account = ARENA_REGIONS ? accountMenu(alias, (state, changed) => {
    if (joining || frame) return
    vault?.sync(state.profile?.username, changed)
    if (!regionSelected && state.profile && !state.beijing) region.value = 'NEA'
    if (changed || !$('matchHint').classList.contains('error')) updateLobby()
  }) : undefined
  const vault = account ? collection(account, equipped => shop.loadout(view.renderer, equipped)) : undefined
  net.playTicket = account?.playTicket
  net.onCredit = coins => {
    if (!frame) return
    if (frame.run) hud.refreshRecords()
    recentCoins += coins
    text('coinAmount', '+' + coinsLabel(recentCoins))
    hide('coinCredit', false)
    clearTimeout(coinTimer)
    coinTimer = window.setTimeout(() => { recentCoins = 0; hide('coinCredit', true) }, 2300)
  }
  let lanHint = ''
  check.onclick = async () => {
    check.disabled = true
    text('checkLAN', 'Checking…')
    const outcome = await checkBrowserLAN()
    lanHint = outcome === 'available' ? 'This browser offers a local route. Check the other device too. Wi-Fi still needs to allow direct connections.' :
      outcome === 'empty' ? 'No local WebRTC route. Tabs here can still play together. For other devices, try Google Chrome or download the LAN host.' :
      'Could not confirm a local route. Try a different browser or use the LAN host on one laptop.'
    text('checkLAN', 'Check this browser')
    check.disabled = false
    if (!joining && !$('lanTools').hidden && !$('matchHint').classList.contains('error')) text('matchHint', lanHint)
  }
  const updateLobby = () => {
    $('matchHint').classList.remove('error')
    hide('cancelJoin', !joining)
    hide('options', invited)
    hide('gameMode', invited)
    hide('invited', !invited)
    const local = code === 'LOCAL' || localRoom(code)
    const typed = local && pin.value.trim() ? readLocalCode(pin.value) : ''
    if (invited) matchMode = arenaMode(code)
    else if (localRoom(typed)) matchMode = arenaMode(typed)
    const parkour = matchMode === 'parkour'
    const draft = creating() ? drafts[matchMode] : undefined
    const customInvite = !parkour && !publicRoom(code) && !creating()
    if (parkour && (invited || localRoom(typed))) course = courseForRoom(invited ? code : typed)
    hide('courseRow', !parkour || invited || localRoom(typed))
    coursePicker.value = course
    const selectedMap = parkour ? course : draft?.map
    const map = mapName(matchMode, selectedMap)
    view.setMode(matchMode, selectedMap)
    const defusal = matchMode === 'defusal'
    text('modeEyebrow', parkour ? 'Parkour · Knife only' : defusal ? 'Bomb defusal' : 'Round elimination')
    text('modeIntro', parkour ? FINISH + ' jumps · ' + CHECKPOINTS.length + ' checkpoints · Knife only · No damage' :
      customInvite ? 'The host sets the map and match rules.' :
      draft ? (defusal ? 'Two bombsites' : 'One life per round') + ' · ' + formatRounds(matchMode, draft.rounds) :
      defusal ? 'Two bombsites · First to 13 · Sides swap at half' : 'One life per round · First to 5 wins')
    hide('lobbyShortcut', !draft)
    if (draft) text('lobbyFormat', map + ' · ' + draft.speed + '×')
    document.querySelector<HTMLElement>('.mapTitle')!.hidden = customInvite
    text('mapLabel', map)
    text('location', customInvite ? 'FPS Arena' : map)
    hide('elimRules', defusal)
    hide('defuseRules', !defusal)
    hide('parkourRules', !parkour)
    hide('combatRules', parkour)
    hide('teamRow', parkour)
    hide('browse', parkour)
    hide('prize', !parkour)
    if (parkour) {
      text('prizeNote', local || !cloud ? 'Session only' : account?.user ? 'Saved to account' : 'Sign in to save')
    }
    text('team0', teamName(matchMode, 0))
    text('team1', teamName(matchMode, 1))
    for (const b of document.querySelectorAll<HTMLButtonElement>('[data-mode]'))
      b.setAttribute('aria-pressed', String(b.dataset.mode === matchMode))

    const format = parkour ? 'Parkour' : size + 'v' + size, open = publicRoom(code)
    hide('sizes', !open || parkour)
    hide('regionRow', local || invited || !cloud)
    hide('localRow', !local)
    hide('lanTools', !local || !cloud)
    hide('hostIPRow', !cloud || !local || (!invited && !pin.value.trim()))
    const pinned = cloud && beijingRoom(code) ? ' · Beijing' : cloud && northeastRoom(code) ? ' · NEA' : ''
    text('roomTitle', (customInvite ? (defusal ? 'Bomb Defusal' : 'Elimination') : map) + ' · ' +
      (local ? localCode(code) : open ? format + ' public' : 'Private') + pinned)
    text('action', local ? (invited || pin.value.trim() ? 'Join local game' : 'Host local game') :
      invited ? (open ? 'Join ' + format : 'Join private game') : open ? 'Play ' + format : 'Create private game')
    text('matchHint', local ? (cloud ? lanHint || (invited || pin.value.trim()
      ? 'For the shortest route, enter the host’s Wi-Fi IPv4 address. Leave blank to try automatic discovery.'
      : 'Tabs connect locally. Other devices try Wi-Fi first, then Relay. Keep the host tab open.') : 'Connect to the same server on your Wi-Fi.') :
      parkour ? 'Start solo or run together with up to ' + ((invited ? size : 5) * 2) + ' players. Follow the numbered route in order.' :
      !open ? '1–' + (invited ? size : 5) + ' per side. The host can start with uneven teams.' :
      'Warm up for free while ' + (size === 1 ? 'your opponent joins.' : 'both teams fill.'))
    if (account?.user && !local) {
      if (draft && !sameRules(draft, defaults(matchMode))) text('matchHint', 'Custom rules · Stats and coins are off.')
      else if (!account.beijing && (invited ? beijingRoom(code) : region.value === 'BJ'))
        text('matchHint', 'Beijing cannot verify accounts right now. Choose NEA or try again.')
      else if (open && !parkour) text('matchHint', 'Stats and coins count after warm-up.')
    }
    for (const b of document.querySelectorAll<HTMLElement>('[data-size]')) b.setAttribute('aria-pressed', String(Number(b.dataset.size) === size))
    for (const b of document.querySelectorAll<HTMLElement>('[data-code]')) b.setAttribute('aria-pressed', String(b.dataset.code === code))
  }
  coursePicker.onchange = () => {
    if (isCourse(coursePicker.value)) course = coursePicker.value
    updateLobby()
  }
  pin.oninput = updateLobby
  region.onchange = () => { regionSelected = true; updateLobby() }
  for (const b of document.querySelectorAll<HTMLButtonElement>('[data-mode]'))
    b.onclick = () => {
      matchMode = b.dataset.mode as ArenaMode
      if (localRoom(readLocalCode(pin.value))) pin.value = ''
      updateLobby()
    }

  for (const n of SIZES) {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = n + 'v' + n
    b.dataset.size = String(n)
    b.onclick = () => { size = n; updateLobby() }
    $('sizes').append(b)
  }
  for (const b of document.querySelectorAll<HTMLElement>('[data-code]'))
    b.onclick = () => { code = b.dataset.code!; updateLobby() }
  $('fresh').onclick = () => {
    invited = false
    code = 'OPEN'
    history.replaceState(null, '', '/fps/')
    updateLobby()
  }
  updateLobby()

  const lanText = $<HTMLTextAreaElement>('lanText')
  function showLanLog(open: boolean) {
    hide('lanReport', !open)
    $('toggleLanLog').setAttribute('aria-expanded', String(open))
    text('toggleLanLog', open ? 'Hide LAN log' : 'Show LAN log')
    text('lanCopyStatus', '')
    lanText.value = open ? net.lanLog?.report() ?? '' : ''
    if (open) lanText.scrollTop = lanText.scrollHeight
  }
  $('toggleLanLog').onclick = () => showLanLog($('lanReport').hidden)
  $('copyLanLog').onclick = async () => {
    if (!net.lanLog) return
    try {
      await navigator.clipboard.writeText(net.lanLog.report())
      text('lanCopyStatus', 'LAN log copied.')
    } catch {
      showLanLog(true)
      lanText.focus()
      lanText.select()
      text('lanCopyStatus', 'Log selected. Use Copy to share it.')
    }
  }
  const sections = [...document.querySelectorAll<HTMLButtonElement>('#settingsPages button')]
  function selectPage(id: string) {
    for (const button of sections) {
      const page = button.getAttribute('aria-controls')!
      button.setAttribute('aria-pressed', String(page === id))
      hide(page, page !== id)
    }
    $('settingsBody').scrollTop = 0
  }
  for (const button of sections) button.onclick = () => selectPage(button.getAttribute('aria-controls')!)
  function settings() {
    refreshGraphics()
    const parkour = matchMode === 'parkour'
    const access = parkour ? 'hidden' : !frame ? creating() ? 'create' : 'hidden' :
      publicRoom(net.room) ? 'hidden' : frame.phase !== 'warmup' ? 'locked' : net.id === frame.host ? 'host' : 'guest'
    lobby.refresh(matchMode, access, frame?.rules ?? (access === 'create' ? drafts[matchMode] : defaults(matchMode)))
    text('sound', sound.enabled ? 'On' : 'Off')
    $('sound').setAttribute('aria-pressed', String(sound.enabled))
    text('screen', document.fullscreenElement ? 'Windowed' : 'Fullscreen')
    text('pauseTitle', frame ? 'Arena menu' : 'Settings')
    text('back', frame ? 'Resume' : 'Done')
    hide('roomInfo', !frame)
    hide('group', !frame)
    const log = (frame ? net.local : code === 'LOCAL' || localRoom(code)) ? net.lanLog : undefined
    hide('matchPage', !frame && access === 'hidden' && !log)
    text('matchPageTitle', frame ? 'Match' : access === 'create' ? 'Lobby' : 'LAN log')
    hide('lanDiagnostics', !log)
    if (log) {
      const detail = !frame ? 'Last Local Wi-Fi session' : net.relayReason ||
        (net.localRoute === 'Direct' ? 'High ping? Rejoin with the host’s Wi-Fi address in Host IPv4 to try a shorter route.' : '')
      hide('routeDetail', !detail)
      hide('lanAlternative', !frame || !(net.relayed || net.relayCount))
      text('routeDetail', detail)
      if (!$('lanReport').hidden && document.activeElement !== lanText) {
        const report = log.report()
        if (lanText.value !== report) {
          const atEnd = lanText.scrollHeight - lanText.clientHeight - lanText.scrollTop < 8
          lanText.value = report
          if (atEnd) lanText.scrollTop = lanText.scrollHeight
        }
      }
    }
    hide('leave', !frame)
    if (!frame) { text('metrics', ''); return }
    link.value = net.url
    const group = lineup(net.roster)
    const host = frame.host === net.id
    const tracking = parkour ? net.tracking ? ' · Account coins' : ' · Session coins' :
      account?.user ? net.local || !net.tracking || frame.rules ? ' · Stats off' : ' · Stats on' : ''
    text('roomInfo', net.route + (net.local ? ' · ' + net.pin : '') + (!net.inviteReady ? ' · Invites offline' : '') + tracking)
    $<HTMLButtonElement>('copy').disabled = net.local && !net.inviteReady
    text('onTeam', frame.run ? mapName('parkour', frame.course) + (frame.self.body.ghost ? ' · Spectating' : ' · ' + frame.run.step + ' / ' + FINISH + ' jumps') + ' · ' + net.roster.length + ' / ' + hud.inputSize * 2 + ' players' :
      teamName(frame.mode ?? 'elimination', frame.self.body.side) + (host ? ' · Host' : '') + ' · ' + group.format)
    hide('spectateRun', !parkour)
    text('spectateRun', frame.self.body.ghost ? 'Return to start' : 'Spectate · End current run')
    hide('restartRun', !parkour || !!frame.self.body.ghost)
    if (frame.run) text('restartRun', frame.run.time === undefined ? 'Restart from the beginning' : 'Run again')
    hide('swap', frame.phase !== 'warmup')
    hide('hostRow', !host)
    text('startHint', group.waiting || teamName(matchMode, 0) + ' ' + group.tide + ' · ' + teamName(matchMode, 1) + ' ' + group.ember)
    $<HTMLButtonElement>('menuStart').disabled = !!group.waiting || !net.connected
    const timing = net.timing
    const ms = (x: number) => x ? x + ' ms' : '–'
    text('metrics', fps + ' FPS · Ping ' + ms(net.ping) + ' · Input ' + ms(timing.confirmationMs) +
      (parkour ? '' : ' · Shot reply ' + ms(net.confirmation)) + ' · Update gap (p95) ' + ms(timing.gapMs))
  }
  const range = (key: string, initial: number, set: (n: number) => void) => {
    const input = $<HTMLInputElement>(key)
    input.value = String(initial)
    const change = () => {
      const v = Number(input.value)
      text(key + 'Out', key === 'fov' ? v + '°' : v.toFixed(2))
      set(v)
    }
    input.oninput = () => {
      localStorage.setItem('gw:fps:' + key, input.value)
      change()
    }
    change()
  }
  range('mouse', ctl.sensitivity, n => { ctl.sensitivity = n })
  range('scope', ctl.scope, n => { ctl.scope = n })
  range('fov', view.fov, n => { view.fov = n })
  const sight = $<HTMLSelectElement>('sight')
  const refreshGraphics = graphicsMenu(view.graphics, () => view.resize(), () => joining || !!frame || ctl.active)
  sight.value = localStorage.getItem('gw:fps:sight') || '#7bffdf'
  const setSight = () => document.documentElement.style.setProperty('--aim', sight.value)
  sight.onchange = () => { setSight(); localStorage.setItem('gw:fps:sight', sight.value) }
  setSight()
  const fullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch { toast('Use your browser’s fullscreen control.') }
  }
  $('screen').onclick = $('display').onclick = fullscreen
  document.addEventListener('fullscreenchange', settings)
  $('sound').onclick = () => { sound.toggle(); settings() }
  function refreshBindings() {
    const b = ctl.bindings
    for (const action of ['start', 'buy', 'invite'] as const) {
      const label = b.label(action)
      text(action + 'Key', label)
      hide(action + 'Key', label === '—')
    }
    const board = matchMode === 'parkour' && cloud ? 'Global leaderboard' : 'Scoreboard'
    $('match').title = board + ' · ' + b.describe('score')
    const rows = matchMode === 'parkour' ? touch ? [
      ['Move / sprint', 'Left stick / outer edge'], ['Look', 'Drag'], ['Jump', 'Tap Jump'], ['Run again', 'Tap Again'], [board, 'Tap timer'], ['Spectate', 'Menu → Spectate'],
    ] : [
      ['Move', [b.label('forward'), b.label('left'), b.label('back'), b.label('right')].join(' ')],
      ['Sprint', b.describe('sprint')], ['Jump', b.describe('jump')], ['Run again after finishing', b.describe('use')],
      ['Reset run', b.describe('reload')], ['Spectate / return to start', b.describe('start')], [board, b.describe('score')], ['Chat', b.describe('chat')], ['Invite', b.describe('invite')], ['Menu', 'Esc'],
    ] : touch ? [
      ['Inspect weapon', 'Tap Inspect'],
      ['Move', 'Left stick'], ['Look', 'Drag'], ['Run', 'Outer stick'], ['Crouch', 'Tap Duck'], ['Rifle scope', 'Tap Scope'], ['Shoot', 'Tap or hold Fire'], ['Slots', 'Tap belt'], ['Objective', 'Hold Use / tap Drop'],
    ] : [
      ['Move', [b.label('forward'), b.label('left'), b.label('back'), b.label('right')].join(' ')],
      ['Sprint', b.describe('sprint')], ['Crouch', b.describe('crouch')], ['Jump', b.describe('jump')],
      ['Plant / defuse / pick up', b.describe('use')], ['Drop charge', b.describe('dropCharge')], ['Fire', b.describe('fire')], ['Rifle scope', b.describe('scope')], ['Reload', b.describe('reload')],
      ['Slots', slotActions.map(a => b.label(a)).join(' ')], ['Cycle', b.label('previous') + ' / ' + b.label('next')],
      ['Inspect weapon', b.describe('inspect')],
      ['Buy', b.describe('buy')], ['Scores', b.describe('score')], ['All chat', b.describe('chat')],
      ['Team chat', b.describe('team')], ['Invite', b.describe('invite')], ['Start game', b.describe('start')],
      ['Menu', 'Esc' + (b.label('pause') === '—' ? '' : ' / ' + b.describe('pause'))],
    ]
    $('keys').replaceChildren(...rows.map(([label, code]) => {
      const row = document.createElement('div'), key = document.createElement('b')
      key.textContent = code
      row.append(label, key)
      return row
    }))
  }
  const bindings = bindEditor(ctl.bindings, refreshBindings)
  refreshBindings()

  let returnFocus: HTMLElement | undefined
  function show(next: typeof panel) {
    if (next === 'chat' && frame?.self.body.ghost) return
    if (next === 'shop' && matchMode === 'parkour') return
    if (next === 'shop' && frame?.rules && frame.rules.loadout !== 'shop')
      return toast('The host selected a fixed loadout.')
    if (bindings.open) bindings.close()
    const modal = next === 'pause' || next === 'shop'
    if (modal && !panel && !ctl.active && document.activeElement instanceof HTMLElement)
      returnFocus = document.activeElement
    panel = next
    hud.score(false)
    $('front').inert = $('hud').inert = $('board').inert = modal
    hide('pause', next !== 'pause')
    hide('shop', next !== 'shop')
    hide('chat', next !== 'chat')
    if (ctl.active) ctl.setPaused(!!panel)
    if (next === 'shop') {
      shop.show(frame)
      $('closeShop').focus({ preventScroll: true })
    }
    if (next === 'pause') {
      refreshBindings()
      if (net.lanLog) hide('toast', true)
      showLanLog(false)
      settings()
      selectPage(frame ? 'session' : 'general')
      $('resume').focus({ preventScroll: true })
    }
    if (next === 'chat') {
      text('channel', teamChat ? 'Team' : 'All')
      say.value = ''
      say.focus()
    } else say.blur()
    if (!modal && returnFocus) {
      if (!ctl.active) returnFocus.focus({ preventScroll: true })
      returnFocus = undefined
    }
  }
  function stop() {
    ctl.active = false
    ctl.setPaused(true)
    joining = false
    frame = undefined
    show('')
    net.leave()
    clearTimeout(coinTimer)
    recentCoins = 0
    hide('coinCredit', true)
    shop.loadout(view.renderer)
    void account?.refresh()
    replay.reset()
    view.clear()
    hud.reset()
    hide('hud', true)
    hide('front', false)
    hide('lost', true)
    action.disabled = false
    $<HTMLButtonElement>('account').disabled = false
    $('lockerNav').inert = false
    entry.inert = false
    history.replaceState(null, '', '/fps/')
    invited = false
    code = localRoom(code) || code === 'LOCAL' ? 'LOCAL' : publicRoom(code) ? 'OPEN' : ''
    pin.value = ''
    side.value = ''
    updateLobby()
  }
  function submitChat() {
    if (say.value.trim()) net.send({ t: 'chat', text: say.value, team: teamChat })
    show('')
  }
  $<HTMLFormElement>('chat').onsubmit = e => { e.preventDefault(); submitChat() }
  $('channel').onclick = () => { teamChat = !teamChat; text('channel', teamChat ? 'Team' : 'All'); say.focus() }
  async function copy() {
    if (net.local && !net.inviteReady) return toast('Reconnecting the room. Try copying again shortly.')
    try {
      await navigator.clipboard.writeText(net.url)
      toast('Arena link copied')
    } catch {
      show('pause')
      link.select()
      toast('Invite selected. Copy the link to share it.')
    }
  }
  link.onclick = () => link.select()
  $('copy').onclick = $('inviteBtn').onclick = copy
  $('swap').onclick = () => {
    if (frame?.phase === 'warmup') net.send({ t: 'side', side: 1 - frame.self.body.side as Side })
  }
  $('restartRun').onclick = () => {
    if (frame?.run && net.send({ t: 'restart', life: frame.self.body.life })) show('')
  }
  function spectateRun() {
    if (!frame?.run) return
    const { life, ghost } = frame.self.body
    if (net.send({ t: 'spectate', life, enabled: !ghost }) && panel) show('')
  }
  $('spectateRun').onclick = spectateRun
  function launch() {
    if (!frame?.host || frame.host !== net.id || frame.phase !== 'warmup') return
    const { waiting } = lineup(net.roster)
    if (waiting) return toast(waiting)
    if (net.send({ t: 'start' }) && panel) show('')
  }
  $('startGame').onclick = $('menuStart').onclick = launch
  $('browse').onclick = $('shopBtn').onclick = () => show('shop')
  $('menuBtn').onclick = $('prefs').onclick = () => show('pause')
  $('lobbyShortcut').onclick = () => { show('pause'); selectPage('session'); lobby.open() }
  $('leave').onclick = stop
  $('cancelJoin').onclick = stop
  for (const id of ['resume', 'back', 'done', 'closeShop']) $(id).onclick = () => show('')
  $('match').onclick = () => hud.toggle()
  $('closeBoard').onclick = () => frame?.phase === 'end' ? show('pause') : hud.score(false)
  $('touchChat').onclick = () => show('chat')
  for (const id of ['pause', 'shop']) $(id).addEventListener('click', e => {
    if (e.target === $(id)) show('')
  })
  document.addEventListener('keydown', e => {
    if (!ctl.active && e.code === 'Escape') {
      if (document.querySelector('dialog[open]')) return
      if (joining) stop()
      else show('')
    }
  })
  const menu = (a: MenuAction) => {
    if (a === 'escape' || a === 'pause') show(panel ? '' : 'pause')
    if (a === 'score' || a === 'hideScore') hud.score(a === 'score')
    if (a === 'buy') show(panel === 'shop' ? '' : 'shop')
    if (a === 'invite') void copy()
    if (a === 'start') { if (frame?.run) spectateRun(); else launch() }
    if (a === 'chat' || a === 'team') { teamChat = a === 'team' && !frame?.run; show('chat') }
    if (a === 'spectate') view.cycle()
  }
  ctl.menu = menu
  ctl.onShot = shot => view.fire(shot)
  ctl.onChange = (p, reload) => reload ? sound.reload(p.reload) : sound.click()
  shop.buy = item => {
    if (!frame || !['warmup', 'buy'].includes(frame.phase)) return
    const err = offer(frame.self, item, frame.phase, frame.rules).error
    if (err) { toast(err); return }
    net.send({ t: 'buy', item, life: frame.self.body.life })
  }
  entry.onsubmit = async e => {
    e.preventDefault()
    if (account) await account.ready
    const name = account?.user?.username ?? cleanName(alias.value)
    if (!name) { toast('Enter a player name.'); alias.focus(); return }
    if (joining || ctl.active) return
    let room = code
    if (code === 'LOCAL' && pin.value.trim()) {
      room = readLocalCode(pin.value)
      if (!localRoom(room)) {
        text('matchHint', 'Include the mode prefix (D, K, R or M) or paste the invite link.')
        $('matchHint').classList.add('error')
        pin.focus()
        return
      }
    }
    const address = cloud && localRoom(room) ? hostIP.value.trim() : ''
    if (address && !privateIPv4(address)) {
      text('matchHint', 'Enter the host’s private Wi-Fi IPv4 address without a port, or leave it blank.')
      $('matchHint').classList.add('error')
      hostIP.focus()
      return
    }
    if (localRoom(room)) matchMode = arenaMode(room)
    else if (room === 'OPEN') room = withMode(room, matchMode, course)
    const capacity = invited || (code === 'OPEN' && matchMode !== 'parkour') ? size : 5
    vault?.leave()
    $('lockerNav').inert = true
    joining = true
    $('matchHint').classList.remove('error')
    hide('cancelJoin', false)
    sound.unlock()
    entry.inert = true
    action.disabled = true
    $<HTMLButtonElement>('account').disabled = true
    ctl.paused = false
    ctl.lock()
    hud.inputSize = capacity
    const selected = region.value === 'auto' || region.value === 'NEA' ? region.value : 'BJ'
    void net.join({ mode: matchMode, course: matchMode === 'parkour' ? course : undefined, code: room, hostIP: address, size: capacity, name,
      rules: creating() ? drafts[matchMode] : undefined,
      region: cloud && !invited && code !== 'LOCAL' ? selected : undefined,
      side: matchMode === 'parkour' || side.value === '' ? undefined : Number(side.value) })
      .catch(() => { net.onStatus('Could not open this room. Try again.', true) })
  }
  net.onStatus = (message, error) => {
    if (error) {
      const saved = invited, savedCode = code, savedPin = pin.value
      stop()
      pin.value = savedPin
      if (saved) {
        invited = true
        code = savedCode
        history.replaceState(null, '', '/fps/?room=' + code + '&size=' + size)
      }
      updateLobby()
      $('matchHint').classList.add('error')
      text('matchHint', message + (net.lanLog ? ' See Settings → LAN log.' : ''))
      if (message === NAME_RESERVED && !alias.readOnly) alias.select()
    } else if (joining) text('action', message || 'Entering…')
    else {
      text('lost', message)
      hide('lost', !message)
    }
  }
  net.onError = message => {
    if (frame?.phase === 'warmup' && frame.host === net.id)
      lobby.refresh(matchMode, 'host', frame.rules ?? defaults(matchMode), true)
    toast(message)
  }
  net.onFrame = (f, reconnect) => {
    const prev = frame
    frame = f
    if (reconnect || !prev) shop.loadout(view.renderer, net.equipped)
    matchMode = f.mode ?? 'elimination'
    view.setMode(matchMode, f.course ?? f.rules?.map)
    if (!prev || f.self.body.life !== prev.self.body.life) {
      const map = mapName(matchMode, f.course ?? f.rules?.map)
      text('location', map)
      $('world').setAttribute('aria-label', map + ' first-person arena')
      if (prev?.phase === 'warmup' && f.phase === 'warmup' &&
          !sameRules(prev.rules ?? defaults(matchMode), f.rules ?? defaults(matchMode))) {
        if (panel === 'shop' && f.rules && f.rules.loadout !== 'shop') show('')
        toast('Lobby updated · ' + map + ' · ' + formatRounds(matchMode, f.rules?.rounds) + ' · ' + (f.rules?.speed ?? 1) + '×')
        if (panel === 'pause') settings()
      }
    }
    if (f.self.body.ghost && panel === 'chat') show('')
    if (!ctl.active) {
      if (!account?.user && !net.tracking) localStorage.setItem('gw:name', cleanName(alias.value))
      joining = false
      ctl.active = true
      hide('cancelJoin', true)
      if (f.run) teamChat = false
      refreshBindings()
      hide('channel', !!f.run)
      text('touchFire', f.run ? 'Slash' : 'Fire')
      hide('front', true)
      if (account?.user && !net.local && !net.tracking) toast(f.run ? 'Playing as a guest. Coins last for this session.' : 'Playing as a guest. Stats and coins are off for this game.')
      else if (net.tracking && f.rules) toast('Custom rules · Stats and coins are off.')
      history.replaceState(null, '', net.url)
    }
    if (reconnect && net.relayed) toast('Using Relay. Open ' + (touch ? 'Menu' : 'Esc') + ' → Show LAN log for details.')
    const fresh = ctl.accept(f, reconnect)
    if (!f.run) replay.accept(f, performance.now(), reconnect)
    else if (prev?.run && !reconnect) {
      if (f.run.time !== undefined && prev.run.time === undefined) sound.win()
      else if (checkpoint(f.run.step) > checkpoint(prev.run.step)) sound.tick()
    }
    if (fresh) view.reset()
    if (f.phase !== prev?.phase) {
      if (f.phase === 'live' && panel === 'shop') {
        // A timer cannot grant pointer lock. Leave the button visible for
        // one click to return to play if the browser rejects re-acquisition.
        show('')
      }
      if (f.phase === 'result' || f.phase === 'end') {
        if (f.winner === f.self.body.side) sound.win()
        if (panel === 'shop' || panel === 'chat') show('')
      }
      if (f.phase === 'buy') { sound.tick(); buyTick = 0 }
    }
    if (f.mode === 'defusal' && f.round === halftime(f.rules?.rounds) + 1 && f.phase === 'buy' && prev?.round !== f.round) toast('Halftime · Teams switched sides')
    if (f.bomb?.site && !prev?.bomb?.site) toast('Bomb planted at ' + f.bomb.site)
    if (f.phase === 'buy' && seconds(f) <= 3 && buyTick !== seconds(f)) {
      buyTick = seconds(f)
      sound.tick()
    }
    if (panel === 'shop') shop.update(f)
  }
  net.onEffect = e => {
    replay.event(e)
    view.event(e, net.id)
    hud.event(e)
    if (e.t === 'hit') sound.impact(e.head, e.kill)
    if (e.t === 'hurt') sound.hurt()
    if (e.t === 'shot' && e.id === net.id && e.impacts.some(pt => pt.kind === 'target')) sound.impact(false, false)
  }
  document.addEventListener('pointerdown', e => {
    if ((e.target as Element).closest('button')) { sound.unlock(); sound.click() }
  }, true)
  window.addEventListener('pagehide', () => { vault?.leave(); net.leave() })
  window.addEventListener('pageshow', e => { if (e.persisted) stop() })
  function loop() {
    const now = performance.now()
    if (!frame && latest && now - latest < 30) { requestAnimationFrame(loop); return }
    const dt = Math.min(.085, (now - latest) * .001)
    latest = now
    if (frame) {
      frames++
      if (now - measured >= 550) {
        fps = Math.round(frames * 1000 / (now - measured)); measured = now; frames = 0
        if (!panel) view.adjustResolution(fps)
        if (panel === 'pause') settings()
      }
      const body = ctl.sample(now, dt)
      body.skin = heldSkin(net.equipped, body.gun)
      const clip = replay.draw(now)
      view.play(now, dt, frame, body, ctl, clip)
      hud.draw(frame, body, now, fps, !!panel, clip, replay.active)
      hide('hud', false)
    } else if (!document.querySelector('#lockerDialog[open], #tradeDialog[open]')) view.lobby(now)
    requestAnimationFrame(loop)
  }
  loop()
  hide('opening', true)
}
try { start() } catch (e) {
  console.error(e)
  text('opening', 'FPS Arena needs WebGL 2. Enable graphics acceleration, then reload.')
}
