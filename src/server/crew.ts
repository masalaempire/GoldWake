import type {Pirate,Ship} from '../shared/world.ts'

// Stable negative seat IDs let an existing crew return to its ship, even
// when a player replaced its captain before a checkpoint.
export const CREW_SIZE=3
export const crews = [
  { slot: 1, flag: 4, names: ['Mira Drift', 'Kit Sparks', 'Nell Brine'], sail: .60, cruise: .68 },
  { slot: 3, flag: 2, names: ['Sawyer Pike', 'Ada Flint', 'Bo Finch'], sail: .65, cruise: .73 },
  { slot: 18, flag: 3, names: ['Inez Gale', 'Rook Harlow', 'Finn Reed'], sail: .63, cruise: .70 },
  { slot: 47, flag: 6, names: ['Joss Green', 'Faye Ash', 'Pip Bly'], sail: .62, cruise: .71 },
  { slot: 44, flag: 5, names: ['Mae Cove', 'Cal Stone', 'Rose West'], sail: .66, cruise: .72 },
]
export const RIVAL_COUNT=crews.length
export const member=(team:number,role:number)=>-(team*CREW_SIZE+role+1)
export const crewIndex=(s:Ship)=>s.fleet??RIVAL_COUNT+s.slot

const first=['Indigo','Pearl','Rye','Perry','Sam','Ivy','Finley','Remy','Ruby','Eli','Moss','Cora','Rowan']
const last=['Cross','Wren','Blake','Black','Silver','Flynn','Sands','Reef','Briar','Wells','Brook']
export function sailorName(team:number,role:number){
  if(team<RIVAL_COUNT)return crews[team].names[role]
  const n=(team-RIVAL_COUNT)*2+role-1
  return first[n%first.length]+' '+last[n*7%last.length]
}

// Replace the skipper first so a new human crew can steer. The gunner
// stays until the third person boards. Never displace a human seat.
export function openSeat(ship:Ship,players:Map<number,Pirate>){
  for(const role of [0,2,1]){
    const p=players.get(member(crewIndex(ship),role))
    if(p?.bot&&p.team===ship.id)return p
  }
}
