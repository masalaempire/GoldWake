import { CHAT_LIMIT, type ChatMessage, type Effect } from '../shared/protocol.ts'
import { el, type Controls } from './input.ts'
import type { Fleet } from './net.ts'
import { playerHtml } from './names.ts'

type Channel = ChatMessage['channel']

export class Chat {
  private form = el<HTMLFormElement>('chatForm')
  private field = el<HTMLInputElement>('chatText')
  private lines = el('chatLines')
  private channel: Channel = 'global'
  private hideTimer = 0
  private controls: Controls

  constructor(controls: Controls, net: Fleet) {
    this.controls = controls
    this.field.maxLength = CHAT_LIMIT
    // Keep the input above the software keyboard on phones that overlay it.
    const viewport = window.visualViewport
    const lift = () => {
      if (!viewport || this.form.hidden) return
      const overlap = innerHeight - viewport.offsetTop - viewport.height
      el('corner').style.bottom = overlap > 100 ? (overlap + 8) + 'px' : ''
    }
    viewport?.addEventListener('resize', lift)
    viewport?.addEventListener('scroll', lift)
    el('chatBtn').onclick = () => this.open('global')
    el('chatChannel').onclick = () => this.choose(this.channel === 'global' ? 'team' : 'global')
    this.form.onsubmit = e => {
      e.preventDefault()
      const text = this.field.value.trim()
      if (text && net.connected) net.chat({ channel: this.channel, text })
      this.close()
    }
    document.addEventListener('keydown', e => {
      if (!this.form.hidden) {
        // Let the browser handle editing, including Chinese IME composition.
        e.stopPropagation()
        if (e.isComposing || e.keyCode === 229) return
        if (e.key === 'Escape') {
          e.preventDefault()
          this.close()
        }
        return
      }
      if (controls.paused || !controls.v.player || e.repeat || e.isComposing ||
          e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return
      if (e.key !== 'Enter' && e.code !== 'KeyT') return
      e.preventDefault()
      e.stopPropagation()
      this.open(e.code === 'KeyT' ? 'team' : 'global')
    }, true)
    document.addEventListener('pointerdown', e => {
      if (!this.form.hidden && !this.form.contains(e.target as Node)) {
        e.preventDefault()
        e.stopPropagation()
        this.close()
      }
    }, true)
    window.addEventListener('blur', () => this.close(false))
  }

  private choose(channel: Channel) {
    this.channel = channel
    el('chatChannel').textContent = channel === 'team' ? 'Team' : 'Global'
    this.form.classList.toggle('team', channel === 'team')
    this.field.placeholder = channel === 'team' ? 'Message your crew' : 'Message everyone'
    this.field.focus({ preventScroll: true })
  }

  private open(channel: Channel) {
    const ctl = this.controls
    if (ctl.paused || !ctl.v.player || ctl.v.frame?.win) return
    ctl.paused = true
    ctl.reset()
    ctl.unlock()
    this.form.hidden = false
    this.choose(channel)
    this.reveal()
  }

  close(lock = true) {
    if (this.form.hidden) return
    this.form.hidden = true
    el('corner').style.bottom = ''
    this.field.value = ''
    this.field.blur()
    this.controls.paused = false
    if (lock) this.controls.lock()
    this.reveal()
  }

  private reveal() {
    clearTimeout(this.hideTimer)
    this.lines.classList.add('visible')
    if (this.form.hidden) {
      this.hideTimer = window.setTimeout(() => this.lines.classList.remove('visible'), 7000)
    }
  }

  receive(event: Effect) {
    if (!event.sender || !event.text) return
    const row = document.createElement('div')
    row.classList.toggle('team', !!event.team)
    const name = document.createElement('b')
    name.innerHTML = playerHtml({ name: event.sender, guest: event.guest })
    row.append(name, document.createTextNode(' ' + event.text))
    this.lines.append(row)
    while (this.lines.childElementCount > 4) this.lines.firstElementChild!.remove()
    this.reveal()
  }

  clear() {
    this.close(false)
    clearTimeout(this.hideTimer)
    this.lines.replaceChildren()
    this.lines.classList.remove('visible')
  }
}
