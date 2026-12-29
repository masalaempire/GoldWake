import { icon } from '../../client/icons.ts'
import { playerHtml } from '../../client/names.ts'
import { playerLabel } from '../../shared/protocol.ts'
import { parkourCoins, PODIUM_BONUSES, type ParkourLeaderboard } from '../../shared/account.ts'
import { checkpoint, CHECKPOINTS, FINISH, type Run } from '../parkour.ts'
import { shotSpread } from '../aim.ts'
import { ADA_RESET } from '../recoil.ts'
import { CT, TERRORIST, DEFUSE_TIME, PLANT_TIME, WEAPONS, mapName, teamName, isGun, wrap, type Course, type Side, type Slot } from '../catalog.ts'
import { formatRounds, halftime } from '../rules.ts'
import type { ReplayFrame } from './replay.ts'
import type { Effect, Entry, Snapshot } from '../protocol.ts'
import { current, eyes, movementSpread, type Body } from '../sim.ts'
import { heldSkin, skinById } from '../skins.ts'
import { illustration } from './arms.ts'
import { cloud, type Connection } from './connection.ts'
import type { View } from './view.ts'
import type { Controls } from './controls.ts'
import { blocked, distance, siteAt } from '../map.ts'
import { touch } from './controls.ts'
import { slotActions, type Action } from './bindings.ts'
import { $, gold, hide, itemIcon, lineup, safe, seconds, team, text, time } from './ui.ts'

// The same breaking wave and flame identify the sides in the strip, feed and results.
const crest = (side: Side) => '<svg class="crest" viewBox="0 0 28 28" aria-hidden="true" fill="currentColor"><path d="' +
  (side === 0
    ? 'M1 20C9 20 8 4 18 4c5 0 8 3 8 8-2-3-6-4-8-1-3 5 4 9 9 6-3 5-11 6-15 1-3 3-7 4-11 2Zm1 3c4 1 8 0 10-2 4 3 9 3 14 0-3 5-10 6-14 3-3 2-7 2-10-1Z'
    : 'M13 1c1 6-7 9-5 15-2-1-3-4-3-6-6 10 1 16 7 17-5-4-1-7 2-13 0 5 6 7 2 13 10-2 12-11 6-19 0 3-1 4-2 5 0-5-3-10-7-12Z') + '"/></svg>'
const labelName = (p: Entry) => '<span class="fighter ' + team(p.side) + '">' + crest(p.side) + playerHtml(p) + '</span>'
const runTime = (ms: number) => time(Math.floor(ms / 1000)) + '.' + String(Math.floor(ms / 10) % 100).padStart(2, '0')
export class Hud {
  private view: View
  private net: Connection
  private input: Controls
  private belt = ''
  private lastStats = 0
  private kill = 0
  private damageAt = 0
  private hurtAt = 0
  private hurtAngle = 0
  private killer = ''
  private lastBoard = ''
  private round = ''
  private lastHit = 0
  private oldTip = ''
  private damage = 0
  private buttons: HTMLButtonElement[] = []
  private tags = new Map<number, HTMLElement>()
  private held = false
  private scoreVisible = false
  private nextRecords = 0
  private recordsRequest?: AbortController
  constructor(view: View, input: Controls, net: Connection) {
    this.view = view
    this.net = net
    this.input = input
    for (const side of [0, 1] as const) {
      $('match').querySelector('.' + team(side))!.insertAdjacentHTML('afterbegin', crest(side))
    }
    $('bonuses').innerHTML = PODIUM_BONUSES.map((amount, i) =>
      '<span>' + ['WR', '2nd', '3rd'][i] + ' <b>+' + gold(amount) + '</b></span>').join('')
    for (const step of CHECKPOINTS) {
      const marker = document.createElement('span')
      marker.style.left = 100 * step / FINISH + '%'
      $('courseTrack').append(marker)
    }
    for (let n = 1; n <= 5; n++) {
      const b = document.createElement('button')
      b.onclick = () => input.select(n)
      this.buttons.push(b)
      $('belt').append(b)
    }
  }
  reset() {
    this.refreshRecords()
    $('records').replaceChildren()
    this.held = this.scoreVisible = false
    $('match').setAttribute('aria-expanded', 'false')
    hide('board', true)
    hide('clutch', true)
    $('hud').classList.remove('replaying', 'parkour', 'ghost', 'defusal', 'spectating', 'typing', 'inRound')
    for (const id of ['bombStatus', 'bombProgress', 'tacticalMap', 'touchUse', 'touchDrop', 'award', 'runSpeed', 'courseTrack', 'spec']) hide(id, true)
    text('touchUse', 'Use')
    text('touchJump', 'Jump')
    text('touchDuck', 'Duck')
    this.belt = this.lastBoard = this.round = this.oldTip = ''
    this.damageAt = this.hurtAt = this.kill = this.damage = this.lastHit = 0
    this.killer = ''
    $('feed').replaceChildren()
    $('messages').replaceChildren()
    $('mates').replaceChildren()
    $('tip').replaceChildren()
    $('tip').classList.remove('checkpoint')
    this.tags.clear()
  }
  score(on: boolean) { this.held = on }
  toggle() { this.held = !this.held }
  refreshRecords() {
    this.recordsRequest?.abort()
    this.recordsRequest = undefined
    this.nextRecords = 0
  }
  private async loadRecords(now: number, course: Course) {
    const request = this.recordsRequest = new AbortController()
    const timeout = window.setTimeout(() => request.abort(), 8000)
    this.nextRecords = now + 15000
    const panel = $('records')
    if (!panel.querySelector('table')) panel.textContent = 'Loading times…'
    try {
      const res = await fetch('/api/arena/parkour/leaderboard?course=' + course, { signal: request.signal })
      if (!res.ok) throw Error()
      const { leaders, personal }: ParkourLeaderboard = await res.json()
      if (request.signal.aborted) return
      if (!leaders.length) { panel.textContent = 'No recorded finishes yet.'; return }
      if (personal && !leaders.some(r => r.username === personal.username)) leaders.push(personal)
      panel.innerHTML = '<table aria-label="Global Parkour times"><thead><tr><th>Rank</th><th>Runner</th><th>Best</th></tr></thead><tbody>' +
        leaders.map(r => '<tr class="' + (r.username === personal?.username ? 'mine' : '') + '"><td>#' + Number(r.rank) +
          '</td><td>' + safe(r.username) + '</td><td>' + runTime(r.bestMs) + '</td></tr>').join('') + '</tbody></table>'
    } catch {
      if (this.recordsRequest === request) {
        panel.textContent = 'Global times unavailable.'
        this.nextRecords = performance.now() + 3000
      }
    } finally {
      clearTimeout(timeout)
      if (this.recordsRequest === request) this.recordsRequest = undefined
    }
  }
  event(e: Effect) {
    const now = performance.now(), view = this.view
    if (e.t === 'hit') {
      this.damage = (now - this.lastHit < 425 ? this.damage : 0) + e.damage
      this.lastHit = this.damageAt = now
      this.kill = e.kill ? now : 0
      $('crossHit').style.color = e.kill ? '#ff714c' : e.head ? '#ffdd6d' : '#fff'
      text('damage', (e.kill ? 'Eliminated' : String(this.damage)) + (e.head ? ' · Headshot' : ''))
    } else if (e.t === 'shot' && e.id === this.net.id && e.impacts.some(i => i.kind === 'target')) {
      this.damageAt = now
      $('crossHit').style.color = '#fff'
      text('damage', 'Target')
    } else if (e.t === 'hurt') {
      this.hurtAt = now
      this.hurtAngle = Math.atan2(e.from.x - view.camera.position.x, view.camera.position.z - e.from.z)
      if (e.hp <= 0) this.killer = playerLabel(e) + ' · ' + WEAPONS[e.gun].name
    } else if (e.t === 'kill') {
      const row = document.createElement('div')
      if (this.net.id === e.killer.id || this.net.id === e.victim.id) row.className = 'mine'
      row.innerHTML = '<div class="killers">' + labelName(e.killer) + (e.assist ? labelName(e.assist) : '') + '</div>' +
        itemIcon(e.gun, view.pictures) + (e.head ? icon('sights') : '') + labelName(e.victim)
      row.title = WEAPONS[e.gun].name
      row.setAttribute('aria-label', playerLabel(e.killer) + (e.assist ? ' + ' + playerLabel(e.assist) : '') +
        ' eliminated ' + playerLabel(e.victim) + ' with ' + row.title + (e.head ? ' · Headshot' : ''))
      this.line('feed', row, 5000)
    } else if (e.t === 'chat') {
      const row = document.createElement('div')
      row.className = team(e.sender.side)
      row.innerHTML = '<b>' + (e.team ? '[Team] ' : '') + playerHtml(e.sender) + '</b>' + safe(e.text)
      this.line('messages', row, 7400)
    }
  }
  private line(id: string, row: HTMLElement, ms: number) {
    const box = $(id)
    box.append(row)
    if (box.children.length > 4) box.firstElementChild?.remove()
    setTimeout(() => row.remove(), ms)
  }
  private scoreTable(f: Snapshot) {
    const end = f.phase === 'end'
    const key = [this.input.bindings.revision, f.phase, f.round, f.host, ...f.scores, ...f.poses.map(p => p[3]),
      JSON.stringify(f.rules), JSON.stringify(f.mvp), JSON.stringify(this.net.roster)].join()
    if (end) text('next', (this.net.roster.length < this.inputSize * 2 ? 'Warm-up in ' : 'Next match in ') +
      seconds(f) + 's · ' + (touch ? 'Tap × for the menu' : 'Esc for menu'))
    if (key === this.lastBoard) return
    this.lastBoard = key
    $('board').classList.toggle('runners', !!f.run)
    hide('globalRecords', !f.run || !cloud)
    hide('roomHeading', !f.run || !cloud)
    if (f.run) {
      text('boardTitle', cloud ? 'Leaderboard' : 'Runners')
      text('boardRound', mapName('parkour', f.course) + ' · Parkour')
      hide('mvp', true)
      const score = this.input.bindings.describe('score')
      const note = !cloud || this.net.local ? 'Room times only for local runs' :
        this.net.tracking ? 'Best time per account' : 'Sign in before joining to rank'
      text('next', note + ' · ' + (touch || score === 'Unbound' ? 'Tap × to close' : 'Release ' + score + ' to return'))
      const rows = [...this.net.roster].sort((a, b) => (a.run?.best ?? Infinity) - (b.run?.best ?? Infinity) ||
        (b.run?.step ?? 0) - (a.run?.step ?? 0))
      $('roomScores').innerHTML = '<table class="tide"><thead><tr><th>Runner</th><th>Jumps</th><th>Falls</th><th>Best</th><th>ms</th></tr></thead><tbody>' +
        rows.map(p => '<tr class="' + (p.id === this.net.id ? 'mine' : '') + '"><td>' + playerHtml(p) + (p.online ? p.ghost ? ' · Ghost' : '' : ' · Away') +
          '</td><td>' + Number(p.run?.step ?? 0) + '/' + FINISH + '</td><td>' + Number(p.run?.falls ?? 0) + '</td><td>' +
          (p.run?.best === undefined ? '–' : runTime(p.run.best)) + '</td><td>' + (Number(p.ping) || '–') + '</td></tr>').join('') + '</tbody></table>'
      return
    }
    const mode = f.mode ?? 'elimination'
    const title = end ? (f.winner === -1 ? 'Match drawn' : teamName(mode, f.winner) + (mode === 'defusal' ? ' win' : ' wins')) : 'Scoreboard'
    text('boardTitle', title)
    text('boardRound', mapName(mode, f.rules?.map) + ' · ' + (end ? f.reason : f.round ? 'Round ' + f.round : 'Warm-up'))
    const mvp = f.mvp
    hide('mvp', !end || !mvp)
    if (end && mvp) {
      $('mvpName').innerHTML = playerHtml(mvp)
      text('mvpTeam', teamName(mode, mvp.side))
      text('mvpStats', [mvp.kills + (mvp.kills === 1 ? ' kill' : ' kills'), mvp.assists + (mvp.assists === 1 ? ' assist' : ' assists'),
        ...(mode === 'defusal' ? [mvp.objectives + (mvp.objectives === 1 ? ' objective' : ' objectives')] : []),
        mvp.damage + ' damage'].join(' · '))
    }
    const score = this.input.bindings.describe('score')
    if (!end) text('next', formatRounds(mode, f.rules?.rounds) + ' · ' + (touch || score === 'Unbound' ? 'Tap × to close' : 'Release ' + score + ' to return'))
    $('roomScores').innerHTML = ([0, 1] as const).map(s => {
      const rows = this.net.roster.filter(p => p.side === s).sort((a, b) => b.kills - a.kills || b.damage - a.damage)
      const name = teamName(mode, s)
      const short = mode === 'defusal' ? (s === CT ? 'CT' : 'T') : name
      return '<table class="' + team(s) + '" aria-label="' + name + '"><thead><tr><th><div class="teamScore">' + crest(s) +
        '<strong>' + name + '</strong><strong class="abbrev" title="' + name + '">' + short + '</strong><b>' +
        Number(f.scores[s]) + '</b></div></th><th title="Kills">K</th><th title="Deaths">D</th><th title="Assists">A</th>' +
        '<th title="Headshots">HS</th><th title="Damage">DMG</th><th title="Ping">ms</th></tr></thead><tbody>' +
        (rows.length ? rows.map(p => {
          const dead = !f.poses.find(q => q[0] === p.id)?.[3]
          return '<tr class="' + (p.id === this.net.id ? 'mine ' : '') + (dead ? 'dead' : '') + '"><td>' +
            (dead ? icon('skull') : '') + playerHtml(p) + (p.id === f.host ? ' <small>Host</small>' : '') +
            (!p.online ? ' <small>Away</small>' : '') + '</td><td>' + Number(p.kills) +
            '</td><td>' + Number(p.deaths) + '</td><td>' + Number(p.assists) + '</td><td class="heads">' + Number(p.heads) + '</td><td>' +
            Number(p.damage) + '</td><td>' + (Number(p.ping) || '–') + '</td></tr>'
        }).join('') : '<tr><td colspan="7" class="vacant">No players on this side</td></tr>') + '</tbody></table>'
    }).join('')
  }
  private updateBelt(p: Body, infinite: boolean) {
    const g = WEAPONS[p.gun], l = current(p)
    text('mag', l.mag)
    text('reserve', infinite ? '∞' : l.reserve)
    $('ammo').classList.toggle('empty', !l.mag)
    hide('ammo', !isGun(p.gun))
    text('weaponName', g.name)
    const ada = p.gun === 'ada', steady = Math.max(0, 2 - p.spray.count)
    hide('steadyPair', !ada)
    if (ada) $('steadyPair').dataset.left = String(steady)
    const status = ada && p.spray.count ? (steady ? '1 steady shot' : 'Reset in ' +
      (Math.ceil((ADA_RESET - p.spray.age) / 100) / 10).toFixed(1) + 's') : g.label
    const equipped = this.net.equipped
    // The HUD can read a reconciled body before the next rendered sample
    // has attached its finish. Both use the same join-time loadout.
    const inspecting = this.input.inspection.active && skinById(p.skin ?? heldSkin(equipped, p.gun))
    text('mode', p.reload ? 'Reloading' : isGun(p.gun) && !l.mag && !l.reserve ? 'Out of ammo' :
      inspecting && inspecting.weapon === p.gun ? inspecting.name : status)
    const signature = this.input.bindings.revision + p.gun + Object.values(p.belt).map(l => heldSkin(equipped, l.id) ?? l.id).join(',')
    if (this.belt === signature) return
    this.belt = signature
    for (const [index, b] of this.buttons.entries()) {
      const slot = index + 1 as Slot, id = p.belt[slot]?.id
      b.disabled = !id
      b.className = slot === g.slot ? 'active' : ''
      b.setAttribute('aria-pressed', String(slot === g.slot))
      const key = touch ? slot : this.input.bindings.compact(slotActions[index])
      const skin = id && skinById(heldSkin(equipped, id))
      const src = id && illustration(this.view.renderer, id, skin?.id)
      b.innerHTML = '<span>' + safe(String(key)) + '</span>' + (src ? '<img alt="" src="' + src + '">' : '')
      b.title = id ? WEAPONS[id].name : ['Primary', 'Sidearm', 'Knife', 'Powder bomb', 'Smoke flask'][index]
      if (skin) b.title += ' | ' + skin.name
      if (!touch) b.title += ' · ' + this.input.bindings.describe(slotActions[index])
      b.setAttribute('aria-label', b.title)
    }
  }
  private parkour(f: Snapshot, p: Body, run: Run) {
    const done = run.time !== undefined, keys = this.input.bindings
    const elapsed = run.time ?? f.at - (run.started ?? f.at)
    const coins = parkourCoins(elapsed)
    const gate = checkpoint(run.step)
    text('stage', done ? 'Finished' : mapName('parkour', f.course))
    text('clock', p.ghost ? 'Spectator' : runTime(elapsed))
    $('clock').classList.remove('urgent')
    text('role0', 'Jumps')
    text('alive0', '/ ' + FINISH)
    text('total0', run.step)
    text('role1', 'Falls')
    text('alive1', '')
    text('total1', run.falls)
    hide('shopBtn', true)
    hide('startGame', true)
    hide('right', true)
    hide('touchUse', !touch || !done)
    hide('award', !done)
    const ghost = !!p.ghost
    $('hud').classList.toggle('ghost', ghost)
    text('touchJump', ghost ? 'Up' : 'Jump')
    text('touchDuck', ghost ? 'Down' : 'Duck')
    hide('courseTrack', ghost)
    hide('runSpeed', done || ghost)
    if (ghost) {
      text('tip', touch ? 'Fly with the stick · Hold Up or Down' :
        keys.label('jump') + ' up · ' + keys.label('crouch') + ' down · ' + keys.label('sprint') + ' boost')
      text('customTip', touch || keys.label('start') === '—' ? 'Menu → Return to start' : keys.label('start') + ' return to start')
      $('tip').classList.remove('checkpoint')
      this.oldTip = ''
      return
    }
    $('courseTrack').style.setProperty('--progress', String(run.step / FINISH))
    text('velocity', Math.hypot(p.vx, p.vz).toFixed(2))
    const hint = run.step === 0 ? (touch ? 'Stick edge to sprint · Tap Jump' :
      keys.describe('sprint') + ' sprint · ' + keys.describe('jump') + ' jump · ' + keys.describe('reload') + ' reset · ' + keys.describe('score') + ' scores · ' + keys.label('start') + ' spectate') :
      gate === run.step ? 'Checkpoint saved · ' + gate : ''
    text('tip', done ? '' : hint)
    $('tip').classList.toggle('checkpoint', run.step > 0 && gate === run.step)
    // A runner standing on the painted arrow can lose sight of the next
    // landing at a switchback, especially on a portrait screen.
    let turn = ''
    if (!done && p.grounded && f.self.body.grounded) {
      const next = this.input.prediction.map.solids[run.step + 1]
      const angle = wrap(Math.atan2(next.x - p.x, p.z - next.z) - this.input.yaw)
      const camera = this.view.camera
      const halfFov = Math.atan(Math.tan(camera.fov * Math.PI / 360) * camera.aspect)
      if (Math.abs(angle) > halfFov) turn = angle < 0 ? '← ' + (run.step + 1) : (run.step + 1) + ' →'
    }
    text('customTip', turn || (this.net.local && !run.step ? (this.net.inviteReady ? 'Code ' + this.net.pin : 'Invites offline') : ''))
    hide('inviteBtn', false)
    $('left').classList.remove('fixedKit')
    $('left').classList.remove('withBuy')
    text('money', this.net.tracking ? coins + ' reward' : (f.courseCoins ?? 0) + ' this session')
    if (done) {
      text('touchUse', 'Again')
      const credit = f.payout === 'unconfirmed' ? 'Check account balance' : f.payout === 'saving' ? 'Saving reward…' :
        '+' + coins + (f.payout === 'saved' ? ' account coins' : ' session coins')
      const again = touch ? 'Tap Again' : keys.label('use') === '—' ? 'Esc → Run again' : keys.label('use') + ' to run again'
      const place = PODIUM_BONUSES.findIndex(n => n === f.podiumBonus)
      const title = ['World record!', 'Second place!', 'Third place!'][place] ?? 'Course complete'
      const bonus = f.podiumBonus ? ' + ' + gold(f.podiumBonus) + ' bonus' : ''
      const result = title + '<small>' + safe(credit + bonus) + ' · ' + safe(again) + '</small>'
      if (this.oldTip !== result) $('award').innerHTML = this.oldTip = result
    } else this.oldTip = ''
  }
  private layout(f: Snapshot, p: Body) {
    $('hud').classList.toggle('parkour', !!f.run)
    $('hud').classList.toggle('defusal', f.mode === 'defusal')
    $('hud').classList.toggle('spectating', !p.alive)
    $('hud').classList.toggle('inRound', !f.run && f.phase === 'live')
    if (touch) $('hud').classList.toggle('typing', !$('chat').hidden)
    if (f.run) {
      this.round = f.phase + f.round
      this.parkour(f, p, f.run)
      return
    }
    const warm = f.phase === 'warmup', buying = f.phase === 'buy', end = f.phase === 'end'
    const left = seconds(f)
    const group = lineup(this.net.roster), host = warm && f.host === this.net.id
    hide('startGame', !host)
    $<HTMLButtonElement>('startGame').disabled = !!group.waiting || !this.net.connected
    const mode = f.mode ?? 'elimination'
    const defusal = mode === 'defusal'
    const fixed = f.rules && f.rules.loadout !== 'shop'
    const round = 'Round ' + f.round + (f.rules?.rounds ? '/' + f.rules.rounds : '')
    text('role0', defusal ? 'CT' : 'Tide')
    text('role1', defusal ? 'T' : 'Ember')
    text('stage', warm ? 'Warm-up' : buying ? fixed ? 'Get ready' : 'Buy time' : end ? 'Final' : f.bomb?.site ? 'Bomb ' + f.bomb.site : round)
    text('clock', warm ? f.host ? group.format : this.net.roster.length + ' / ' + this.inputSize * 2 : time(left))
    $('clock').classList.toggle('urgent', !warm && left <= 10)
    for (const s of [0, 1] as const) {
      text('total' + s, f.scores[s])
      text('alive' + s, f.poses.filter(q => q[2] === s && q[3]).length + ' alive')
    }
    const key = f.phase + f.round
    if (key !== this.round) {
      this.round = key
      hide('award', f.phase !== 'result')
      if (f.phase === 'result') {
        const win = f.winner
        $('award').innerHTML = (win === -1 ? 'Round drawn' : win === p.side ? 'Round won' : 'Round lost') +
          '<small>' + safe(f.reason) + (fixed ? '' : ' · +' + (win === p.side ? '2,600' : '1,900') + ' gold') + '</small>'
      }
      if (buying || warm) {
        $('feed').replaceChildren()
        this.killer = ''
      }
    }
    const keys = this.input.bindings
    const shortcut = (action: Action, label: string) => {
      const key = keys.label(action)
      return touch || key === '—' ? label : key + '  ' + label
    }
    // The buy and invite buttons already carry their bindings. Keep the
    // remaining line available for the room code or the next useful action.
    const code = this.net.local ? (this.net.inviteReady ? 'Code ' + this.net.pin : 'Invites offline') : ''
    const hostTip = host ? group.waiting || (touch ? '' : 'Esc  Switch team') : 'Waiting for host'
    const hint = warm && f.host ? [code, hostTip].filter(Boolean).join('  ·  ') :
      this.input.fallback && (warm || f.phase === 'live') ? 'Drag to look · ' + shortcut('fire', 'Fire') : warm ?
      (touch ? 'Free buy · Invite friends to start' :
        [shortcut('buy', 'Free buy'), shortcut('invite', 'Invite friends'), shortcut('score', 'Scores')].join('   ·   ')) :
      buying ? (fixed ? WEAPONS[p.gun].name : touch ? 'Tap Buy to equip' : shortcut('buy', 'Buy weapons')) + '  ·  ' + round :
      f.phase === 'live' && !defusal && left >= (f.rules?.seconds ?? 75) - 2 ? 'Eliminate ' + teamName(mode, 1 - p.side) : ''
    if (hint !== this.oldTip) { text('tip', hint); this.oldTip = hint }
    const r = f.rules
    text('customTip', r && (warm || buying) ? [
      r.damage === 'heads' ? 'Headshots only' : r.damage === 'lethal' ? 'One hit kills' : '',
      r.speed !== 1 ? r.speed + '× speed' : '', r.infinite && r.loadout !== 'knife' ? 'Unlimited ammo' : '',
    ].filter(Boolean).join(' · ') : '')
    const spectating = !p.alive && f.phase !== 'result' && !end
    hide('spec', !spectating)
    if (spectating) {
      const mate = this.net.roster.find(s => s.id === this.view.spectator?.id)
      text('downBy', this.killer ? 'Eliminated by ' + this.killer : '')
      text('watching', mate ? 'Watching ' + playerLabel(mate) + '  ·  ' +
        (touch ? 'Tap Fire to switch' : shortcut('jump', 'Switch ally')) : warm ? 'Respawning…' : 'Next round')
    }
    const sideName = teamName(mode, p.side)
    if ($('teamBadge').title !== sideName) {
      $('teamBadge').title = sideName
      $('teamBadge').setAttribute('aria-label', sideName)
      $('teamBadge').innerHTML = '<span>' + sideName + '</span>' +
        (defusal ? '<abbr>' + (p.side === CT ? 'CT' : 'T') + '</abbr>' : '')
    }
    this.objective(f, p)
    $('teamBadge').className = team(p.side)
    text('hp', p.hp)
    text('armor', p.armor)
    hide('helm', !p.helmet)
    $('hpBar').style.width = p.hp + '%'
    $('left').classList.toggle('critical', p.hp <= 30)
    $('armorBar').style.width = p.armor * 2 + '%'
    text('money', warm ? '∞' : gold(f.self.cash))
    hide('shopBtn', !!fixed || !(buying || warm))
    $('left').classList.toggle('fixedKit', !!fixed)
    $('left').classList.toggle('withBuy', !$('shopBtn').hidden)
    hide('inviteBtn', !warm)
    hide('right', !p.alive)
    this.updateBelt(p, !!f.rules?.infinite)
  }
  private objective(f: Snapshot, p: Body) {
    const defusal = f.mode === 'defusal', b = f.bomb
    hide('tacticalMap', !defusal)
    if (defusal) this.drawMap(f, p)
    const live = f.phase === 'live'
    const active = defusal && !!b && (live || f.phase === 'buy')
    hide('bombStatus', !active)
    hide('bombProgress', !active || !p.alive || b?.actor !== p.id)
    if (!active || !b) {
      hide('touchUse', true)
      hide('touchDrop', true)
      return
    }
    const carry = b.carrier === p.id
    const map = this.input.prediction.map
    const close = !!b.pos && distance(eyes(p), b.pos) < 2.35 && !blocked(eyes(p), b.pos, map)
    const site = siteAt(p, map)
    const use = touch ? 'Use' : this.input.bindings.describe('use')
    const drop = touch ? 'Drop' : this.input.bindings.describe('dropCharge')
    const canPlant = carry && !!site
    const canRecover = !b.site && !b.carrier && p.side === TERRORIST && close
    const canDefuse = !!b.site && p.side === CT && close
    const canUse = canPlant || canRecover || canDefuse
    let message: string
    if (b.site) message = 'Bomb planted at ' + b.site + ' · ' +
      (p.side === CT ? canDefuse && p.alive ? 'Hold ' + use + ' to defuse' : 'Defuse the bomb' : 'Protect the bomb')
    else if (p.side === CT) message = 'Defend bombsites A and B'
    else if (carry) message = canPlant && live ? 'Hold ' + use + ' to plant at ' + site!.id :
      'You have the bomb · Go to A or B' + (touch || drop === 'Unbound' ? '' : ' · ' + drop + ' drop')
    else if (!b.carrier) message = canRecover && p.alive ? 'Press ' + use + ' to pick up the bomb' : 'Recover dropped bomb'
    else {
      const carrier = this.net.roster.find(q => q.id === b.carrier)
      message = 'Bomb carrier · ' + (carrier ? playerLabel(carrier) : 'Teammate')
    }
    if (canUse && p.alive && live && use === 'Unbound') message = 'Bind Use in Settings → Keybinds'
    if (f.round === halftime(f.rules?.rounds) + 1 && f.phase === 'buy') message = 'Halftime · Sides switched · ' + message
    text('bombStatus', message)
    $('bombStatus').classList.toggle('planted', !!b.site)
    hide('touchUse', !touch || !p.alive || !live || !canUse)
    hide('touchDrop', !touch || !p.alive || !live || !carry)
    if (b.actor === p.id && p.alive) {
      text('bombAction', b.site ? 'Defusing…' : 'Planting…')
      $('bombFill').style.width = Math.min(100, 100 * (b.progress ?? 0) / (b.site ? DEFUSE_TIME : PLANT_TIME)) + '%'
    }
  }
  private drawMap(f: Snapshot, p: Body) {
    const canvas = $<HTMLCanvasElement>('tacticalMap'), c = canvas.getContext('2d')
    if (!c) return
    const map = this.input.prediction.map
    const w = canvas.width, h = Math.round(w * map.length / map.width), sx = w / map.width, sy = h / map.length
    if (canvas.height !== h) canvas.height = h
    const x = (v: number) => w / 2 + v * sx, z = (v: number) => h / 2 + v * sy
    c.clearRect(0, 0, w, h)
    c.fillStyle = '#14253b'
    c.fillRect(0, 0, w, h)
    for (const b of map.solids) {
      c.fillStyle = b.kind === 'deck' ? '#2e4761' : b.kind === 'step' ? '#536b83' :
        b.h - (b.base ?? 0) < 1.6 ? '#60748a' : '#90a5b7'
      c.fillRect(x(b.x - b.w / 2), z(b.z - b.d / 2), b.w * sx, b.d * sy)
      if (b.kind === 'step') {
        c.fillStyle = '#192f3b'
        c.fillRect(x(b.x - b.w / 2), z(b.z - b.d / 2), b.w * sx, .55)
      }
    }
    for (const s of map.sites) {
      c.fillStyle = s.id === 'A' ? '#b44836' : '#10698a'
      c.fillRect(x(s.x - s.w / 2), z(s.z - s.d / 2), s.w * sx, s.d * sy)
      c.fillStyle = '#fff6df'
      c.font = '800 21px Cond,sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillText(s.id, x(s.x), z(s.z))
    }
    c.lineWidth = 1.6
    c.strokeStyle = '#0d192c'
    c.fillStyle = p.side === CT ? '#68dcd3' : '#ff8c66'
    for (const q of f.poses) if (q[0] !== p.id && q[2] === p.side && q[3]) {
      c.beginPath(); c.arc(x(q[4]), z(q[6]), 4, 0, Math.PI * 2); c.fill(); c.stroke()
    }
    const b = f.bomb
    if (b?.pos && (b.site || p.side === TERRORIST)) {
      c.save(); c.translate(x(b.pos.x), z(b.pos.z)); c.rotate(Math.PI / 4)
      c.fillStyle = b.site ? '#ff694e' : '#ffc555'
      c.fillRect(-5, -5, 10, 10); c.strokeRect(-5, -5, 10, 10)
      if (b.site) { c.fillStyle = '#fff6df'; c.fillRect(-2, -2, 4, 4) }
      c.restore()
    }
    const player = p.alive ? p : this.view.spectator
    if (!player) return
    c.save(); c.translate(x(player.x), z(player.z)); c.rotate(p.alive ? this.input.yaw : player.yaw)
    c.fillStyle = '#fff6dd'
    c.beginPath(); c.moveTo(0, -9); c.lineTo(6, 6); c.lineTo(0, 3); c.lineTo(-6, 6); c.closePath(); c.fill(); c.stroke()
    c.restore()
  }
  inputSize = 1
  private replay(f: Snapshot, clip?: ReplayFrame) {
    hide('clutch', !clip)
    $('hud').classList.toggle('replaying', !!clip)
    if (!clip) return
    const { actor, play, bomb } = clip
    $('clutch').className = team(play.side)
    hide('replayHit', !clip.final || play.play !== 'kill')
    text('replayResult', 'Round ' + f.round + (play.side === f.self.body.side ? ' won' : ' lost'))
    text('replayTeam', teamName(f.mode ?? 'elimination', play.side))
    $('replayName').innerHTML = playerHtml(play)
    text('replayPlay', { kill: 'Final elimination', defuse: 'Bomb defused', plant: 'Winning plant', survival: f.reason }[play.play])
    const objective = play.play === 'plant' || play.play === 'defuse'
    const percent = clip.final ? 100 : Math.min(99, Math.round(100 * (bomb?.progress ?? 0) / (play.play === 'plant' ? PLANT_TIME : DEFUSE_TIME)))
    text('replayDetail', objective ? (play.site ? 'Site ' + play.site + ' · ' : '') + percent + '%' : WEAPONS[play.gun ?? actor.gun].name)
    $('replayProgress').style.transform = 'scaleX(' + clip.progress + ')'
  }
  draw(f: Snapshot, p: Body, now: number, fps: number, paused: boolean, clip?: ReplayFrame, replayActive = false) {
    const view = this.view, body = this.input.prediction.body!
    const showScore = (this.held || (f.phase === 'end' && !replayActive)) && !paused
    this.replay(f, clip)
    if (this.scoreVisible !== showScore) {
      this.scoreVisible = showScore
      $('match').setAttribute('aria-expanded', String(showScore))
      if (showScore) {
        this.lastStats = -Infinity
        $('table').scrollTop = 0
      }
      hide('board', !showScore)
    }
    if (now - this.lastStats >= 50 || f.phase + f.round !== this.round) {
      this.lastStats = now
      this.layout(f, body)
      if (cloud && showScore && f.run && now >= this.nextRecords && !this.recordsRequest) void this.loadRecords(now, f.course ?? 'highwater')
      if (showScore) this.scoreTable(f)
      const label = this.net.local ? this.net.localRoute : this.net.regionLabel
      const route = label ? label + ' ' : ''
      text('stats', fps + ' FPS  ·  ' + route + (this.net.ping || '–') + ' ms')
    }
    hide('optic', !view.scoped)
    hide('reticle', paused || !!p.ghost || (!clip && !p.alive && !view.spectator) || showScore)
    const sight = clip?.actor ?? view.spectator ?? p
    const movement = movementSpread(sight, f.rules?.speed)
    $('reticle').className = view.scoped ? (movement > 0 && sight.aim ? 'scope moving' : 'scope') : ''
    const radius = .5 * innerHeight * shotSpread(sight, sight.duck, movement) / Math.tan(view.camera.fov * Math.PI / 360)
    $('reticle').style.setProperty('--gap', (isGun(sight.gun) ? Math.max(2, radius) : 4).toFixed(1) + 'px')
    hide('crossHit', !this.damageAt || now - this.damageAt > (this.kill ? 310 : 173))
    hide('damage', !this.damageAt || now - this.damageAt > 620)
    hide('load', !p.reload || !p.alive)
    if (p.reload) $('load').style.setProperty('--amount', 100 * (1 - p.reload / WEAPONS[p.gun].reload) + '%')
    hide('bearing', !this.hurtAt || now - this.hurtAt > 930)
    if (!$('bearing').hidden) $('bearing').style.transform = 'rotate(' + (this.hurtAngle - this.input.yaw) + 'rad)'
    $('hurt').style.opacity = this.hurtAt ? String(Math.max(0, 1 - (now - this.hurtAt) / 480)) : '0'
    for (const [id, n] of this.tags) if (!view.mates.some(t => t.id === id)) { n.remove(); this.tags.delete(id) }
    for (const m of view.mates) {
      let n = this.tags.get(m.id)
      if (!n) {
        n = document.createElement('span')
        const mate = this.net.roster.find(p => p.id === m.id)
        if (mate) n.innerHTML = playerHtml(mate)
        n.className = team(p.side)
        this.tags.set(m.id, n)
        $('mates').append(n)
      }
      n.style.left = m.left + '%'
      n.style.top = m.top + '%'
    }
  }
}
