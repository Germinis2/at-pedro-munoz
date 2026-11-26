import { supabase } from '../lib/supabase'
import { sortPlayers } from './build'
import type { Lineup, Match, MvpPoll, Player } from './types'

// Las votaciones se cierran solas a las 48 horas (en Supabase, cada 5 minutos); aquí se tiene en cuenta al momento
const HOURS = 48
export const closesAt = (p: MvpPoll) => new Date(new Date(p.opened_at).getTime() + HOURS * 3_600_000)
export const isOpen = (p: MvpPoll, now = Date.now()) => p.status === 'open' && closesAt(p).getTime() > now
export const fmtCloses = (p: MvpPoll) =>
  closesAt(p).toLocaleString('es-ES', { weekday: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })

// El admin elige entre 4 y 5 candidatos al abrir la votación
export const MIN_CANDIDATES = 4
export const MAX_CANDIDATES = 5

// Nombres (como en el acta) de quienes jugaron: titulares y los que entraron
export const playedNames = (l?: Lineup | null) => new Set(l ? [...l.starters.map(([, n]) => n), ...l.subs.map((s) => s.in)] : [])

// Candidatos de una votación: los que eligió el admin; en las antiguas, todos los que jugaron el partido
export function candidates(poll: Pick<MvpPoll, 'candidates'>, match: Match, players: Player[]) {
  if (poll.candidates) return sortPlayers(players.filter((p) => poll.candidates!.includes(p.id)))
  const played = playedNames(match.lineup)
  return players.filter((p) => played.has(p.ffcm))
}

export async function fetchResults(poll: number) {
  const { data, error } = await supabase.rpc('mvp_results', { p_poll: poll })
  if (error) throw error
  return (data as { player_id: string; votes: number }[]).map((r) => ({ ...r, votes: Number(r.votes) }))
}

// 32 caracteres hexadecimales aleatorios. crypto.randomUUID solo existe en páginas https/localhost;
// getRandomValues funciona también en http (p. ej. al probar desde el móvil por la red local)
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')

// Identificador anónimo del dispositivo (un voto por votación y dispositivo)
function deviceId() {
  const key = 'apm-voter'
  try {
    let id = localStorage.getItem(key)
    if (!id) {
      id = randomId()
      localStorage.setItem(key, id)
    }
    return id
  } catch {
    return randomId()
  }
}

const votedKey = (poll: number) => `apm-voted-${poll}`
export const votedFor = (poll: number) => {
  try {
    return localStorage.getItem(votedKey(poll))
  } catch {
    return null
  }
}

export async function vote(poll: number, player: string) {
  const { error } = await supabase.rpc('vote_mvp', { p_poll: poll, p_player: player, p_voter: deviceId() })
  if (error && !error.message.includes('Ya has votado')) throw error
  try {
    localStorage.setItem(votedKey(poll), player)
  } catch {
    /* sin almacenamiento: solo se pierde el recordatorio local */
  }
}
