export type DuelV1Side = 'player' | 'enemy'
export type DuelV1Rng = () => number
export type DuelV1Action =
  | { type: 'basic' }
  | { type: 'skill'; skillId: string }
  | { type: 'swap'; petInstanceId: string }
  | { type: 'replace'; petInstanceId: string }

export type DuelV1ErrorCode =
  | 'STATE_INVALID'
  | 'CONFIG_INVALID'
  | 'BATTLE_FINISHED'
  | 'INVALID_ACTION'
  | 'INVALID_PHASE'
  | 'REPLACEMENT_REQUIRED'
  | 'ACTIVE_PET_UNAVAILABLE'
  | 'SKILL_NOT_OWNED'
  | 'SKILL_COOLDOWN'
  | 'ENERGY_INSUFFICIENT'
  | 'PET_NOT_FOUND'
  | 'PET_DEFEATED'
  | 'ALREADY_ACTIVE'

export interface DuelV1Skill {
  id: string
  effectCode: string
  name: string
  cost: number
  cooldown: number
  status: string
  isCustom: boolean
  params: Record<string, number | string | string[]>
  remainingCooldown: number
}

export interface DuelV1Pet {
  instanceId: string
  templateId: string
  name: string
  pinyin: string
  tier: number
  trigram: string
  level: number
  awaken: number
  maxHp: number
  hp: number
  baseAtk: number
  baseDef: number
  spd: number
  skills: DuelV1Skill[]
  shield: { value: number; turns: number }
  atkBuff: { ratio: number; turns: number }
  burn: null | { damage: number; turns: number; sourceSide: DuelV1Side; sourcePetInstanceId: string }
  stunCharges: number
}

export interface DuelV1Team {
  activeIndex: number | null
  energy: number
  pets: [DuelV1Pet, DuelV1Pet, DuelV1Pet]
}

export interface DuelV1Environment {
  key: string
  name: string
  effect: 'thunder' | 'tide' | 'wind' | 'resonance'
  params: Record<string, number | string | string[]>
  startTurn?: number
  endTurn?: number
}

export type DuelV1Intent = (
  | Exclude<DuelV1Action, { type: 'replace' }>
  | { type: 'unavailable'; reason: string }
) & { score?: number; targetSide?: DuelV1Side; targetPosition?: 'active' }

export interface DuelV1Event {
  seq: number
  turn: number
  phase: string
  actionSeq: number
  side: DuelV1Side | 'system'
  kind: string
  value: number
  targetSide?: DuelV1Side
  targetPetInstanceId?: string
  message: string
  environment?: DuelV1Environment
  intent?: DuelV1Intent
  winner?: DuelV1Side | null
  reason?: string
}

export interface DuelV1State {
  schemaVersion: 1
  battleId: string
  turn: number
  phase: 'round_start' | 'ai_intent' | 'awaiting_player' | 'swap' | 'first_strike' | 'normal_action' | 'environment' | 'dot' | 'turn_advance' | 'replacement' | 'awaiting_replacement' | 'finished'
  status: 'active' | 'finished'
  winner: DuelV1Side | null
  result: null | { reason: 'wipe' | 'turn_limit'; winner: DuelV1Side | null }
  teams: Record<DuelV1Side, DuelV1Team>
  tieBreakSide: DuelV1Side
  environment: { current: DuelV1Environment | null; next: DuelV1Environment | null; lastKey: string | null }
  intents: { player: DuelV1Intent | null; enemy: DuelV1Intent | null }
  pendingReplacement: 'player' | null
  actionCursor: number
  eventCursor: number
  rngCursor: number
  log: DuelV1Event[]
}

export type DuelV1PublicState = Omit<DuelV1State, 'rngCursor' | 'log'>

export interface DuelV1Config {
  tiers: Array<{ tier: number; powerCoef: number; skillSlots: number; awakenCap: number }>
  trigrams: Array<{ code: string; opposite: string }>
  economy: { levelCoef: number; levelCap: number; awakenBonus: number[] }
  skillEffects: Array<{ code: string }>
  rules: {
    teamSize: 3
    maxTurns: number
    energy: { max: number; initial: number; regen: number }
    basicAttack: { power: number }
    damage: { missChance: number; critChance: number; critMultiplier: number; oppositeCoefficient: number }
    burn: { attackSnapshotPercent: number }
    environment: { firstForecastTurn: number; activeTurns: number; gapTurns: number; tideBonusPercent: number; resonanceCoefficient: number }
  }
  skills: Array<Omit<DuelV1Skill, 'remainingCooldown'>>
  pets: Array<{ id: string; name: string; pinyin: string; tier: number; trigram: string; skillIds: string[] }>
  environments: DuelV1Environment[]
}

export interface DuelV1TeamInput {
  pets: Array<{ instanceId: string; templateId: string; level: number; awaken: number }>
}

export declare function validateDuelV1Config(config: DuelV1Config): DuelV1Config
export declare function createSeededRandom(seed: number): DuelV1Rng
export declare function restoreSeededRandom(seed: number, cursor: number): DuelV1Rng
export declare function createBattle(input: {
  battleId: string
  teams: Record<DuelV1Side, DuelV1TeamInput>
  config: DuelV1Config
  rng: DuelV1Rng
}): { state: DuelV1State; events: DuelV1Event[] }
export declare function submitPlayerAction(
  state: DuelV1State,
  action: DuelV1Action,
  config: DuelV1Config,
  rng: DuelV1Rng,
): { ok: true; state: DuelV1State; events: DuelV1Event[] } | { ok: false; code: DuelV1ErrorCode; state: DuelV1State; events: [] }
export declare function getPublicState(state: DuelV1State): DuelV1PublicState
