import { useMemo, useState } from 'react'
import { Crest } from '../components/Crest'
import { isClub } from '../data/clasificacion'
import { bundledCrestFor, CLUB_BUCKET } from '../data/club'
import { useSettings } from '../data/settings'
import { useTeams } from '../data/teams'
import { uploadImage } from '../lib/images'
import { supabase } from '../lib/supabase'
import { Button, Field, Input, Notice, Select } from './ui'

type Filter = 'todos' | 'faltan'

// Búsqueda de imágenes del escudo; el nombre sin «"B"» ni siglas sueltas encuentra más
const searchUrl = (name: string) => {
  const q = name.replace(/"[^"]*"/g, '').replace(/\b[A-Z]\.(?:[A-Z]\.)*/g, ' ').replace(/\s+/g, ' ').trim()
  return `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(`escudo ${q} fútbol`)}`
}

// Imagen copiada en el portapapeles («Copiar imagen» en el navegador)
async function clipboardImage(): Promise<File> {
  if (!navigator.clipboard?.read) throw new Error('Este navegador no deja pegar imágenes: guarda la imagen y usa «Subir».')
  for (const item of await navigator.clipboard.read()) {
    const type = item.types.find((t) => t.startsWith('image/'))
    if (type) return new File([await item.getType(type)], 'escudo', { type })
  }
  throw new Error('No hay ninguna imagen copiada. En la búsqueda, mantén pulsado (o clic derecho) sobre el escudo → «Copiar imagen».')
}

type TeamId = 'primer' | 'juvenil'
const teamLabel = { primer: 'Primer equipo', juvenil: 'Juvenil' } as const

// Rivales y sus escudos: todos los nombres que salen en partidos, clasificación y jornadas de los dos equipos.
// También se añaden (ascensos), se quitan de la clasificación (descensos, retirados) o se renombran.
export function CrestsAdmin() {
  const { teams, reload: reloadTeams } = useTeams()
  const [newName, setNewName] = useState('')
  const [newTeam, setNewTeam] = useState<TeamId>('primer')
  const { saved, reload } = useSettings()
  const [filter, setFilter] = useState<Filter>('todos')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  const rivals = useMemo(() => {
    const names = new Set<string>()
    for (const t of Object.values(teams)) {
      t.matches.forEach((m) => names.add(m.opponent))
      t.standings.filter((s) => !s.ours).forEach((s) => names.add(s.team))
      t.results.forEach((r) => [r.home, r.away].forEach((n) => names.add(n)))
    }
    return [...names].filter((n) => n && !isClub(n)).sort((a, b) => a.localeCompare(b, 'es'))
  }, [teams])

  // En qué clasificaciones está cada rival
  const inTable = (name: string) => (Object.keys(teams) as TeamId[]).filter((id) => teams[id].standings.some((s) => s.team === name))
  const ownPath = (p?: string) => p && !p.startsWith('/') // subida al bucket (no incluida en la web)

  const run = async (name: string, fn: () => Promise<void>) => {
    setBusy(name)
    setError('')
    try {
      await fn()
      await Promise.all([reload(), reloadTeams()])
    } catch (e) {
      setError(`${name}: ${e instanceof Error ? e.message : 'no se pudo hacer'}`)
    }
    setBusy(null)
  }
  const check = ({ error }: { error: { message: string } | null }) => {
    if (error) throw new Error(error.message)
  }

  // Ascenso o equipo nuevo en el grupo: entra a la clasificación con todo a 0 hasta que se peguen los resultados
  const addRival = () => {
    const name = newName.trim()
    if (!name) return
    if (teams[newTeam].standings.some((s) => s.team.toLowerCase() === name.toLowerCase())) return setError(`${name} ya está en la clasificación del ${teamLabel[newTeam].toLowerCase()}.`)
    run(name, async () => {
      const rank = teams[newTeam].standings.length + 1
      check(await supabase.from('standings').insert({ team_id: newTeam, team: name, rank, ours: false, pts: 0, pj: 0, g: 0, e: 0, p: 0, gf: 0, gc: 0, form: [] }))
      setNewName('')
    })
  }

  // Descenso o retirada: sale de la clasificación; sus partidos y resultados ya jugados se quedan
  const removeFromTables = (name: string) => {
    const ids = inTable(name)
    if (!confirm(`¿Quitar a ${name} de la clasificación (${ids.map((id) => teamLabel[id].toLowerCase()).join(' y ')})? Sus partidos ya jugados no se borran.`)) return
    run(name, async () => {
      for (const id of ids) check(await supabase.from('standings').delete().eq('team_id', id).eq('team', name))
    })
  }

  // Cambio de nombre (patrocinador, fusión…): en partidos, clasificación, jornadas y escudo
  const rename = (name: string) => {
    const next = prompt(`Nuevo nombre para ${name}:`, name)?.trim()
    if (!next || next === name) return
    if (rivals.includes(next) && !confirm(`Ya hay un rival llamado ${next}. ¿Juntarlos en uno?`)) return
    run(name, async () => {
      check(await supabase.from('matches').update({ opponent: next }).eq('opponent', name))
      check(await supabase.from('group_results').update({ home: next }).eq('home', name))
      check(await supabase.from('group_results').update({ away: next }).eq('away', name))
      for (const id of inTable(name)) {
        if (teams[id].standings.some((s) => s.team === next)) check(await supabase.from('standings').delete().eq('team_id', id).eq('team', name))
        else check(await supabase.from('standings').update({ team: next }).eq('team_id', id).eq('team', name))
      }
      // El escudo sigue al equipo, también el incluido en la web (que va por nombre)
      const crest = saved.crests[name] ?? bundledCrestFor(name)
      if (crest && !saved.crests[next] && !bundledCrestFor(next)) check(await supabase.from('rival_crests').upsert({ name: next, path: crest }))
      if (saved.crests[name]) check(await supabase.from('rival_crests').delete().eq('name', name))
    })
  }

  const status = (name: string) => (saved.crests[name] ? 'subido' : bundledCrestFor(name) ? 'incluido' : 'falta')
  const shown = rivals.filter((n) => filter === 'todos' || status(n) === 'falta')
  const missing = rivals.filter((n) => status(n) === 'falta').length

  const upload = async (name: string, file?: File) => {
    if (!file) return
    setBusy(name)
    setError('')
    try {
      const path = await uploadImage(CLUB_BUCKET, file, 300)
      const { error } = await supabase.from('rival_crests').upsert({ name, path })
      if (error) throw error
      const old = saved.crests[name]
      if (ownPath(old)) await supabase.storage.from(CLUB_BUCKET).remove([old!])
      await reload()
    } catch (e) {
      setError(`${name}: ${e instanceof Error ? e.message : 'no se pudo subir'}`)
    }
    setBusy(null)
  }

  const paste = async (name: string) => {
    try {
      await upload(name, await clipboardImage())
    } catch (e) {
      setError(`${name}: ${e instanceof Error ? e.message : 'no se pudo pegar'}`)
    }
  }

  const remove = async (name: string) => {
    const path = saved.crests[name]
    if (!path || !confirm(`¿Quitar el escudo subido de ${name}?`)) return
    setBusy(name)
    const { error } = await supabase.from('rival_crests').delete().eq('name', name)
    if (error) setError(error.message)
    else {
      if (ownPath(path)) await supabase.storage.from(CLUB_BUCKET).remove([path])
      await reload()
    }
    setBusy(null)
  }

  return (
    <div className="space-y-4">
      <Notice>
        Rivales que salen en partidos, clasificación y jornadas, con su escudo. Para el escudo, lo más rápido: «Buscar» abre la búsqueda del escudo; copia la imagen (mantén
        pulsado o clic derecho → «Copiar imagen») y vuelve aquí a «Pegar». Mejor con fondo transparente; se reducen solos.
      </Notice>
      <div className="panel flex flex-wrap items-end gap-2 p-4">
        <Field label="Añadir rival (ascensos, equipos nuevos en el grupo)" className="min-w-52 flex-1">
          <Input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Nombre del club, p. ej. C.D. Ejemplo" />
        </Field>
        <Field label="Clasificación" className="w-40">
          <Select value={newTeam} onChange={(e) => setNewTeam(e.target.value as TeamId)}>
            <option value="primer">Primer equipo</option>
            <option value="juvenil">Juvenil</option>
          </Select>
        </Field>
        <Button onClick={addRival} disabled={!newName.trim() || !!busy}>
          Añadir
        </Button>
        <p className="w-full text-xs text-white/40">
          Al empezar la temporada no hace falta: al pegar el calendario de la federación entran solos todos los equipos del grupo.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            ['todos', `Todos (${rivals.length})`],
            ['faltan', `Sin escudo (${missing})`],
          ] as [Filter, string][]
        ).map(([f, label]) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={`rounded-full px-4 py-2 text-sm font-semibold ${filter === f ? 'bg-white text-club-800' : 'bg-white/10 text-white/70'}`}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <Notice kind="error">{error}</Notice>}
      {shown.length === 0 && <p className="text-sm text-white/40">{filter === 'faltan' ? 'Todos los rivales tienen escudo.' : 'Todavía no hay rivales cargados.'}</p>}
      <ul className="grid gap-2 sm:grid-cols-2">
        {shown.map((name) => {
          const st = status(name)
          return (
            <li key={name} className={`panel flex flex-wrap items-center gap-3 p-3 ${busy === name ? 'opacity-50' : ''}`}>
              <Crest club={false} team={name} className="size-11 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{name}</p>
                <p className={`text-xs ${st === 'falta' ? 'text-amber-300' : 'text-white/40'}`}>
                  {st === 'subido' ? 'Escudo subido desde el panel' : st === 'incluido' ? 'Escudo incluido en la web' : 'Sin escudo'}
                  {inTable(name).length > 0 && <span className="text-white/40"> · En la clasificación: {inTable(name).map((id) => teamLabel[id]).join(', ')}</span>}
                </p>
              </div>
              <div className="flex w-full flex-wrap justify-end gap-1.5 sm:w-auto">
                <a href={searchUrl(name)} target="_blank" rel="noreferrer" className="rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/15">
                  Buscar ↗
                </a>
                <Button variant="ghost" className="!px-3 !py-1.5 text-xs" onClick={() => paste(name)} disabled={!!busy}>
                  Pegar
                </Button>
                <label className="cursor-pointer rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/15">
                  {st === 'falta' ? 'Subir' : 'Cambiar'}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" disabled={!!busy} onChange={(e) => upload(name, e.target.files?.[0])} />
                </label>
                {st === 'subido' && (
                  <Button variant="ghost" className="!px-3 !py-1.5 text-xs" onClick={() => remove(name)} disabled={!!busy}>
                    Quitar escudo
                  </Button>
                )}
                <Button variant="ghost" className="!px-3 !py-1.5 text-xs" onClick={() => rename(name)} disabled={!!busy}>
                  Renombrar
                </Button>
                {inTable(name).length > 0 && (
                  <Button variant="ghost" className="!px-3 !py-1.5 text-xs" onClick={() => removeFromTables(name)} disabled={!!busy}>
                    Sacar de la clasificación
                  </Button>
                )}
              </div>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
