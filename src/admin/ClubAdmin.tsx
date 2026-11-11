import { useEffect, useState, type ReactNode } from 'react'
import { applyTheme, club, CLUB_BUCKET, clubImage, defaults, mergeSettings, parseFedUrl, type ClubSettings, type FedGroup } from '../data/club'
import { saveSettings, useSettings } from '../data/settings'
import { useTeams } from '../data/teams'
import type { TeamRow } from '../data/types'
import { uploadImage } from '../lib/images'
import { supabase } from '../lib/supabase'
import { Button, Field, Input, Notice } from './ui'

type Msg = { kind: 'error' | 'ok' | 'info'; text: string } | null

// Solo se guarda lo que cambia respecto a los valores por defecto: así un campo sin tocar sigue al código
function diff(s: ClubSettings): Partial<ClubSettings> {
  const out: Partial<ClubSettings> = {}
  for (const k of Object.keys(s) as (keyof ClubSettings)[]) {
    if (JSON.stringify(s[k]) !== JSON.stringify(defaults[k])) (out as Record<string, unknown>)[k] = s[k]
  }
  return out
}

// Luminosidad relativa (0 negro, 1 blanco): con colores muy claros el texto blanco no se lee
function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel space-y-4 p-4 md:p-5">
      <h3 className="label-caps">{title}</h3>
      {children}
    </section>
  )
}

function ImagePicker({ label, path, fallback, onChange, wide = false }: { label: string; path: string; fallback: string; onChange: (p: string) => void; wide?: boolean }) {
  const [busy, setBusy] = useState(false)
  const pick = async (file?: File) => {
    if (!file) return
    setBusy(true)
    try {
      onChange(await uploadImage(CLUB_BUCKET, file, wide ? 1600 : 600))
    } catch (e) {
      alert(e instanceof Error ? e.message : 'No se pudo subir la imagen')
    }
    setBusy(false)
  }
  return (
    <div>
      <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-club-300">{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        <img src={clubImage(path)} alt="" className={`${wide ? 'h-20 w-32 object-cover' : 'size-20 object-contain'} rounded-md bg-white/5`} />
        <label className={`cursor-pointer rounded-full bg-white/10 px-4 py-2 text-sm font-semibold hover:bg-white/15 ${busy ? 'pointer-events-none opacity-50' : ''}`}>
          {busy ? 'Subiendo…' : 'Cambiar'}
          <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        {path !== fallback && (
          <Button variant="ghost" onClick={() => onChange(fallback)}>
            Volver al original
          </Button>
        )}
      </div>
    </div>
  )
}

function FedLink({ value, onChange }: { value: FedGroup; onChange: (g: FedGroup) => void }) {
  const [url, setUrl] = useState('')
  const [err, setErr] = useState('')
  const read = () => {
    const g = parseFedUrl(url)
    if (!g) return setErr('No encuentro el código del grupo en ese enlace. Copia el enlace del calendario o de la clasificación de tu grupo.')
    setErr('')
    setUrl('')
    onChange({ ...value, ...g })
  }
  const set = (k: 'temporada' | 'competicion' | 'grupo', v: string) => onChange({ ...value, [k]: Number(v) || 0 })
  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Pega aquí el enlace del calendario del grupo" aria-label="Enlace de la federación" />
        <Button variant="ghost" onClick={read} disabled={!url.trim()}>
          Leer
        </Button>
      </div>
      {err && <p className="text-xs text-red-300">{err}</p>}
      <div className="grid grid-cols-3 gap-2">
        <Field label="Temporada">
          <Input inputMode="numeric" value={value.temporada || ''} onChange={(e) => set('temporada', e.target.value)} />
        </Field>
        <Field label="Competición">
          <Input inputMode="numeric" value={value.competicion || ''} onChange={(e) => set('competicion', e.target.value)} />
        </Field>
        <Field label="Grupo">
          <Input inputMode="numeric" value={value.grupo || ''} onChange={(e) => set('grupo', e.target.value)} />
        </Field>
      </div>
      <p className="text-xs text-white/40">Federación: {(value.origin ?? 'https://www.ffcm.es').replace(/^https?:\/\/(www\.)?/, '')}</p>
    </div>
  )
}

export function ClubAdmin() {
  const { saved, reload } = useSettings()
  const { reload: reloadTeams } = useTeams()
  const [form, setForm] = useState<ClubSettings>(() => mergeSettings(saved.settings))
  const [teams, setTeams] = useState<TeamRow[]>([])
  const [msg, setMsg] = useState<Msg>(null)
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)

  // Si los ajustes llegan después de abrir la pestaña, se cargan mientras no se haya tocado nada
  useEffect(() => {
    if (!dirty) setForm(mergeSettings(saved.settings))
  }, [saved, dirty])

  useEffect(() => {
    supabase
      .from('teams')
      .select('*')
      .order('id', { ascending: false }) // "primer" antes que "juvenil"
      .then(({ data }) => setTeams((data as TeamRow[]) ?? []))
  }, [])

  // El color se ve en todo el panel mientras se elige; al salir sin guardar vuelve el guardado
  useEffect(() => {
    applyTheme(form.color)
  }, [form.color])
  useEffect(() => () => applyTheme(club.color), [])

  const set = <K extends keyof ClubSettings>(k: K, v: ClubSettings[K]) => {
    setDirty(true)
    setForm((f) => ({ ...f, [k]: v }))
  }
  const text = (k: 'name' | 'fedName' | 'shortName' | 'region' | 'season' | 'town' | 'stadiumFull' | 'maps' | 'phone' | 'whatsapp') => ({
    value: form[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(k, e.target.value),
  })
  const setTeam = (id: string, patch: Partial<TeamRow>) => setTeams((ts) => ts.map((t) => (t.id === id ? { ...t, ...patch } : t)))

  const save = async () => {
    if (!form.name.trim() || !form.shortName.trim() || !form.fedName.trim() || !form.season.trim()) return setMsg({ kind: 'error', text: 'Faltan el nombre del club o la temporada.' })
    setBusy(true)
    setMsg(null)
    try {
      const before = mergeSettings(saved.settings)
      await saveSettings(diff(form))
      for (const t of teams) {
        const { error } = await supabase.from('teams').update({ label: t.label, league: t.league, grp: t.grp }).eq('id', t.id)
        if (error) throw error
      }
      // Imágenes subidas que ya no se usan
      const unused = [before.crest, before.stadiumPhoto].filter((p) => !p.startsWith('/') && p !== form.crest && p !== form.stadiumPhoto)
      if (unused.length) await supabase.storage.from(CLUB_BUCKET).remove(unused)
      await Promise.all([reload(), reloadTeams()])
      setDirty(false)
      setMsg({ kind: 'ok', text: 'Guardado. La web ya muestra los cambios.' })
    } catch (e) {
      setMsg({ kind: 'error', text: e instanceof Error ? e.message : 'No se pudo guardar' })
    }
    setBusy(false)
  }

  const light = luminance(form.color) > 0.45

  return (
    <div className="space-y-5">
      <Notice>Datos del club que salen en toda la web. Los cambios no se ven hasta pulsar «Guardar» abajo del todo.</Notice>

      <Section title="Club">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nombre completo">
            <Input {...text('name')} />
          </Field>
          <Field label="Nombre corto (cabecera y partidos)">
            <Input {...text('shortName')} />
          </Field>
          <Field label="Nombre en la federación (como sale en las actas)" className="sm:col-span-2">
            <Input {...text('fedName')} placeholder="AT. PEDRO MUÑOZ C.F." />
          </Field>
          <Field label="Localidad">
            <Input {...text('town')} />
          </Field>
          <Field label="Comunidad autónoma">
            <Input {...text('region')} />
          </Field>
          <Field label="Temporada">
            <Input {...text('season')} placeholder="2026/27" />
          </Field>
        </div>
        <ImagePicker label="Escudo" path={form.crest} fallback={defaults.crest} onChange={(p) => set('crest', p)} />
        <div>
          <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-club-300">Color del club</span>
          <div className="flex flex-wrap items-center gap-3">
            <input type="color" value={form.color} onChange={(e) => set('color', e.target.value)} className="h-11 w-16 cursor-pointer rounded border border-white/15 bg-transparent" aria-label="Color del club" />
            <span className="-skew-x-12 bg-club-500 px-4 py-2 font-display font-bold uppercase tracking-wider">
              <span className="inline-block skew-x-12">Así se ve</span>
            </span>
            {form.color.toLowerCase() !== defaults.color && (
              <Button variant="ghost" onClick={() => set('color', defaults.color)}>
                Volver al original
              </Button>
            )}
          </div>
          {light && <p className="mt-2 text-xs text-amber-300">Es un color muy claro: el texto blanco encima se leerá mal. Prueba con un tono más oscuro.</p>}
        </div>
      </Section>

      <Section title="Equipos y federación">
        {teams.map((t) => (
          <div key={t.id} className="space-y-3 border-t border-white/10 pt-4 first:border-0 first:pt-0">
            <p className="font-display text-lg font-extrabold uppercase italic">{t.id === 'primer' ? 'Primer equipo' : 'Juvenil'}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Nombre del equipo">
                <Input value={t.label} onChange={(e) => setTeam(t.id, { label: e.target.value })} />
              </Field>
              <Field label="Categoría">
                <Input value={t.league} onChange={(e) => setTeam(t.id, { league: e.target.value })} />
              </Field>
              <Field label="Grupo">
                <Input value={t.grp} onChange={(e) => setTeam(t.id, { grp: e.target.value })} />
              </Field>
            </div>
            <FedLink value={form.ffcm[t.id] ?? { temporada: 0, competicion: 0, grupo: 0 }} onChange={(g) => set('ffcm', { ...form.ffcm, [t.id]: g })} />
          </div>
        ))}
        <p className="text-xs text-white/40">Los códigos de la federación cambian cada temporada: al empezar una nueva, pega el enlace del calendario de cada grupo.</p>
      </Section>

      <Section title="Campo y contacto">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Nombre del campo">
            <Input {...text('stadiumFull')} />
          </Field>
          <Field label="Enlace de Google Maps">
            <Input {...text('maps')} />
          </Field>
          <Field label="Teléfono (pie de la web)">
            <Input {...text('phone')} />
          </Field>
          <Field label="WhatsApp de la tienda (con 34 delante)">
            <Input {...text('whatsapp')} inputMode="numeric" />
          </Field>
          <Field label="Instagram">
            <Input value={form.social.instagram} onChange={(e) => set('social', { ...form.social, instagram: e.target.value })} />
          </Field>
          <Field label="Facebook">
            <Input value={form.social.facebook} onChange={(e) => set('social', { ...form.social, facebook: e.target.value })} />
          </Field>
        </div>
        <ImagePicker label="Foto del campo" path={form.stadiumPhoto} fallback={defaults.stadiumPhoto} onChange={(p) => set('stadiumPhoto', p)} wide />
      </Section>

      {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
      <div className="sticky bottom-4 flex justify-end">
        <Button onClick={save} disabled={busy} className="shadow-lg">
          {busy ? 'Guardando…' : 'Guardar'}
        </Button>
      </div>
    </div>
  )
}
