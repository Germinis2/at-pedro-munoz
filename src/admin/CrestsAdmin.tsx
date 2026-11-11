import { useMemo, useState } from 'react'
import { Crest } from '../components/Crest'
import { isClub } from '../data/clasificacion'
import { bundledCrestFor, CLUB_BUCKET } from '../data/club'
import { useSettings } from '../data/settings'
import { useTeams } from '../data/teams'
import { uploadImage } from '../lib/images'
import { supabase } from '../lib/supabase'
import { Button, Notice } from './ui'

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

// Escudos de los rivales: todos los nombres que salen en partidos, clasificación y jornadas de los dos equipos
export function CrestsAdmin() {
  const { teams } = useTeams()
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
      if (old) await supabase.storage.from(CLUB_BUCKET).remove([old])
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
      await supabase.storage.from(CLUB_BUCKET).remove([path])
      await reload()
    }
    setBusy(null)
  }

  return (
    <div className="space-y-4">
      <Notice>
        Escudos de los rivales en partidos, clasificación y jornadas. Lo más rápido: «Buscar» abre la búsqueda del escudo; copia la imagen (mantén
        pulsado o clic derecho → «Copiar imagen») y vuelve aquí a «Pegar». Mejor con fondo transparente; se reducen solos.
      </Notice>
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
                  {st === 'subido' ? 'Subido desde el panel' : st === 'incluido' ? 'Incluido en la web' : 'Sin escudo'}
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
                    Quitar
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
