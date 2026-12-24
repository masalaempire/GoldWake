import type { Match } from './match.ts'
import type { Join } from '../shared/protocol.ts'
import { Rivals } from './rivals.ts'

// A private race starts once its player is aboard. Practice uses the same
// three-person crews as multiplayer, with one fewer ship.
export const PRACTICE_CREWS=4
export class Practice {
  private game: Match
  private rivals?: Rivals
  constructor(m: Match) {
    this.game = m
  }
  start() {
    this.rivals ??= new Rivals(this.game, undefined, PRACTICE_CREWS)
  }
  join(id:number,join:Join) {
    if(this.rivals)return this.rivals.join(id,join)
    const error=this.game.join(id,join)
    if(!error)this.start()
    return error
  }
  think() {
    this.rivals?.think()
  }
}
