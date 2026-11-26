import { useCallback, useEffect, useState } from 'react'
import { PlayerImage } from '../components/PlayerImage'
import { clubImage, crestFor } from '../data/club'
import { useClub } from '../data/settings'
import { sortPlayers } from '../data/build'
import { fetchResults, fmtCloses, isOpen, MAX_CANDIDATES, MIN_CANDIDATES, playedNames } from '../data/mvp'
import { mvpImageBlob, shareOrDownload } from '../data/mvpImage'
import { notify } from '../data/push'
import { useTeams } from '../data/teams'
import type { MatchRow, MvpPoll } from '../data/types'
import { supabase } from '../lib/supabase'
import { Button, Notice } from './ui'

export function MvpAdmin({ team }: { team: 'primer' | 'juvenil' }) {
  const { teams, reload } = useTeams()
  const club = useClub()
  const [matches, setMatches] = useState<MatchRow[]>([])
  const [polls, setPolls] = useState<MvpPoll[]>([])
  const [results, setResults] = useState<Record<number, { player_id: string; votes: number }[]>>({})
  const [error, setError] = useState('')
  const [picking, setPicking] = useState<number | null>(null) // partido para el que se están eligiendo candidatos
  const [selected, setSelected] = useState<string[]>([])

  const load = useCallback(async () => {
    const m = await supabase.from('matches').select('*').eq('team_id', team).not('score_us', 'is', null).order('date', { ascending: false })
    const ms = (m.data as MatchRow[]) ?? []
    const p = await supabase.from('mvp_polls').select('*').in('match_id', ms.map((x) => x.id!))
    const ps = (p.data as MvpPoll[]) ?? []
    setMatches(ms)
    setPolls(ps)
    const entries = await Promise.all(ps.map(async (poll) => [poll.id, await fetchResults(poll.id)] as const))
    setResults(Object.fromEntries(entries))
  }, [team])
  useEffect(() => {
    load()
  }, [load])

  const run = async (q: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await q
    setError(error?.message ?? '')
    load()
    reload()
  }
  // Abre la votación con los candidatos elegidos y avisa a quien tenga los avisos activados
  const openVote = async (matchId: number, candidates: string[]) => {
    const { data, error } = await supabase.from('mvp_polls').insert({ match_id: matchId, candidates }).select('id').single()
    if (!error) {
      await notify('mvp', data.id)
      setPicking(null)
      setSelected([])
    }
    run(Promise.resolve({ error }))
  }
  const startPicking = (matchId: number) => {
    setPicking(matchId)
    setSelected([])
    setError('')
  }
  const toggle = (id: string) =>
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : cur.length < MAX_CANDIDATES ? [...cur, id] : cur))
  const players = teams[team].players
  const squad = sortPlayers(players)
  const name = (id: string) => {
    const p = players.find((x) => x.id === id)
    return p ? `${p.firstName} ${p.lastName}` : id
  }
  const openPoll = polls.find((p) => isOpen(p))

  // Imagen vertical del ganador para publicar en Instagram (en el móvil se comparte directamente)
  const instagram = async (m: MatchRow, playerId: string, votes: number, total: number) => {
    const p = players.find((x) => x.id === playerId)
    const us = { name: club.shortName, crest: clubImage(club.crest), goals: m.score_us ?? 0 }
    const them = { name: m.opponent, crest: crestFor(m.opponent), goals: m.score_them ?? 0 }
    try {
      const blob = await mvpImageBlob({
        name: p ? `${p.firstName} ${p.lastName}` : name(playerId),
        photo: p?.photo,
        round: m.round,
        pct: Math.round((votes / total) * 100),
        votes: total,
        juvenil: team === 'juvenil',
        home: m.home ? us : them,
        away: m.home ? them : us,
      })
      await shareOrDownload(blob, `mvp-${team}-jornada-${m.round}.jpg`)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo crear la imagen')
    }
  }

  return (
    <div className="space-y-3">
      <Notice>
        Abre la votación de un partido jugado y elige {MIN_CANDIDATES} o {MAX_CANDIDATES} jugadores: solo ellos saldrán en la portada para votar. Se cierra sola a las 48 horas (o antes, con «Cerrar votación»); al reabrirla vuelve a tener 48 horas. Al cerrarse, la portada muestra al ganador.
        {openPoll && ' Solo conviene tener una votación abierta a la vez.'}
      </Notice>
      {error && <Notice kind="error">{error}</Notice>}
      {matches.map((m) => {
        const poll = polls.find((p) => p.match_id === m.id)
        const res = poll ? (results[poll.id] ?? []) : []
        const total = res.reduce((a, r) => a + r.votes, 0)
        return (
          <div key={m.id} className="panel space-y-3 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="mr-auto text-sm font-semibold">
                J{m.round} · {m.home ? 'vs' : 'en'} {m.opponent} <span className="text-white/50">({m.score_us}-{m.score_them})</span>
              </p>
              {!m.lineup && <span className="text-xs text-white/50">Sin alineación: importa el acta primero</span>}
              {m.lineup && !poll && picking !== m.id && <Button onClick={() => startPicking(m.id!)}>Abrir votación</Button>}
              {poll && isOpen(poll) && (
                <Button variant="danger" onClick={() => run(supabase.from('mvp_polls').update({ status: 'closed', closed_at: new Date().toISOString() }).eq('id', poll.id))}>
                  Cerrar votación
                </Button>
              )}
              {poll && !isOpen(poll) && total > 0 && (
                <Button onClick={() => instagram(m, res[0].player_id, res[0].votes, total)}>📸 Imagen para Instagram</Button>
              )}
              {poll && !isOpen(poll) && (
                <Button variant="ghost" onClick={() => run(supabase.from('mvp_polls').update({ status: 'open', closed_at: null, opened_at: new Date().toISOString() }).eq('id', poll.id))}>
                  Reabrir
                </Button>
              )}
            </div>
            {picking === m.id && !poll && (
              <div className="space-y-3 border-t border-white/10 pt-3">
                <p className="text-sm text-white/70">
                  Elige {MIN_CANDIDATES} o {MAX_CANDIDATES} jugadores para votar <b className="tabular-nums text-white">({selected.length}/{MAX_CANDIDATES})</b>. Primero salen los que jugaron.
                </p>
                <ul className="grid gap-2 sm:grid-cols-2">
                  {[...squad]
                    .sort((a, b) => Number(playedNames(m.lineup).has(b.ffcm)) - Number(playedNames(m.lineup).has(a.ffcm)))
                    .map((p) => {
                      const on = selected.includes(p.id)
                      const played = playedNames(m.lineup).has(p.ffcm)
                      return (
                        <li key={p.id}>
                          <label
                            className={`flex cursor-pointer items-center gap-3 rounded-xl border p-2 transition ${on ? 'border-gold bg-gold/10' : 'border-white/10 bg-white/5 hover:bg-white/10'} ${!on && selected.length >= MAX_CANDIDATES ? 'opacity-40' : ''}`}
                          >
                            <input type="checkbox" className="sr-only" checked={on} onChange={() => toggle(p.id)} disabled={!on && selected.length >= MAX_CANDIDATES} />
                            <span className="size-10 shrink-0 overflow-hidden rounded-full bg-club-800">
                              <PlayerImage player={p} className="size-full" />
                            </span>
                            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p.firstName} {p.lastName}</span>
                            <span className={`text-[11px] font-semibold uppercase tracking-wider ${played ? 'text-emerald-300' : 'text-white/40'}`}>{played ? 'Jugó' : 'No jugó'}</span>
                            <span className={`grid size-5 shrink-0 place-items-center rounded-full border text-xs ${on ? 'border-gold bg-gold text-club-950' : 'border-white/30'}`} aria-hidden>{on ? '✓' : ''}</span>
                          </label>
                        </li>
                      )
                    })}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <Button disabled={selected.length < MIN_CANDIDATES} onClick={() => openVote(m.id!, selected)}>
                    {selected.length < MIN_CANDIDATES ? `Faltan ${MIN_CANDIDATES - selected.length} por elegir` : `Abrir votación con estos ${selected.length}`}
                  </Button>
                  <Button variant="ghost" onClick={() => setPicking(null)}>Cancelar</Button>
                </div>
              </div>
            )}
            {poll && (
              <div className="text-sm">
                <p className="mb-1 text-xs text-white/50">{isOpen(poll) ? `Abierta · se cierra sola el ${fmtCloses(poll)}` : 'Cerrada'} · {total} votos</p>
                {poll.candidates && <p className="mb-1 text-xs text-white/50">Candidatos: {poll.candidates.map(name).join(', ')}</p>}
                <ol className="space-y-0.5">
                  {res.slice(0, 5).map((r, i) => (
                    <li key={r.player_id} className="flex justify-between">
                      <span>{i + 1}. {name(r.player_id)}</span>
                      <span className="tabular-nums text-white/70">{r.votes} ({Math.round((r.votes / total) * 100)}%)</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
