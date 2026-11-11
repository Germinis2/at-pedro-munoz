import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { applyTheme, club, clubImage, mergeSettings, uploadedCrests, type ClubSettings } from './club'

// Ajustes del club guardados en Supabase (Panel → Club) y escudos de rivales subidos (Panel → Escudos).
// Van aparte de los datos de los equipos: si fallan, la web sigue con los valores por defecto.

interface Saved {
  settings: Partial<ClubSettings>
  crests: Record<string, string>
}

const CACHE = 'club-ajustes'

function apply({ settings, crests }: Saved) {
  Object.assign(club, mergeSettings(settings))
  for (const k of Object.keys(uploadedCrests)) delete uploadedCrests[k]
  Object.assign(uploadedCrests, crests)
  applyTheme(club.color)
  document.title = club.name
}

async function fetchSaved(): Promise<Saved> {
  const [s, c] = await Promise.all([
    supabase.from('club_settings').select('data').eq('id', 1).maybeSingle(),
    supabase.from('rival_crests').select('name, path'),
  ])
  if (s.error) throw s.error
  if (c.error) throw c.error
  return {
    settings: (s.data?.data ?? {}) as Partial<ClubSettings>,
    crests: Object.fromEntries((c.data as { name: string; path: string }[]).map((r) => [r.name, r.path])),
  }
}

// Lo último que se vio, para no mostrar un instante los valores por defecto al abrir la web
function cached(): Saved | null {
  try {
    const raw = localStorage.getItem(CACHE)
    return raw ? (JSON.parse(raw) as Saved) : null
  } catch {
    return null
  }
}

const initial = cached()
if (initial) apply(initial)

const SettingsContext = createContext<{ saved: Saved; reload: () => Promise<void> }>({
  saved: initial ?? { settings: {}, crests: {} },
  reload: async () => {},
})

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [saved, setSaved] = useState<Saved>(initial ?? { settings: {}, crests: {} })
  const reload = useCallback(async () => {
    try {
      const s = await fetchSaved()
      apply(s)
      setSaved(s)
      try {
        localStorage.setItem(CACHE, JSON.stringify(s))
      } catch {
        // sin almacenamiento local: no pasa nada
      }
    } catch (e) {
      console.warn('Ajustes del club por defecto:', e)
    }
  }, [])
  useEffect(() => {
    reload()
  }, [reload])
  return <SettingsContext.Provider value={{ saved, reload }}>{children}</SettingsContext.Provider>
}

// Datos del club en uso; el componente se vuelve a pintar cuando cambian
export function useClub() {
  useContext(SettingsContext)
  return club
}

export const useSettings = () => useContext(SettingsContext)

// Escudo y foto del campo listos para <img>
export const useClubImages = () => {
  const c = useClub()
  return { crest: clubImage(c.crest), stadiumPhoto: clubImage(c.stadiumPhoto) }
}

export async function saveSettings(data: Partial<ClubSettings>) {
  const { error } = await supabase.from('club_settings').update({ data, updated_at: new Date().toISOString() }).eq('id', 1).select('id').single()
  if (error) throw error
}
