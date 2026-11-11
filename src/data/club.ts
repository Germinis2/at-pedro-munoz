import { imageUrl } from '../lib/images'

// Grupo de un equipo en la federación (para copiar sus páginas y pegarlas en el panel). Cambia cada temporada.
export interface FedGroup {
  origin?: string // web de la federación; por defecto la FFCM
  temporada: number
  competicion: number
  grupo: number
}

export interface ClubSettings {
  name: string
  fedName: string // nombre exacto en la federación, como sale en las actas
  shortName: string
  region: string
  season: string
  town: string
  crest: string // "/escudo.webp" (incluido en la web) o ruta en el bucket "club"
  color: string // color principal; el resto de tonos se calcula a partir de él
  stadiumFull: string
  stadiumPhoto: string // igual que crest
  maps: string
  whatsapp: string // tienda: pedidos por WhatsApp (con prefijo de España)
  phone: string // contacto del pie
  ffcm: Record<string, FedGroup>
  social: { instagram: string; facebook: string }
}

// Valores por defecto: los que se usan mientras no se cambien desde el panel (Panel → Club)
export const defaults: ClubSettings = {
  name: 'At. Pedro Muñoz C.F.',
  fedName: 'AT. PEDRO MUÑOZ C.F.',
  shortName: 'At. Pedro Muñoz',
  region: 'Castilla-La Mancha',
  season: '2026/27',
  town: 'Pedro Muñoz',
  crest: '/escudo.webp',
  color: '#d11f3a',
  stadiumFull: 'Estadio Municipal Juande Ramos',
  stadiumPhoto: '/estadio.webp',
  maps: 'https://maps.app.goo.gl/MGuU6u6U9bn4FW3U8',
  whatsapp: '34687815646',
  phone: '687 81 56 46',
  ffcm: {
    primer: { temporada: 22, competicion: 22916217, grupo: 23022018 },
    juvenil: { temporada: 22, competicion: 22916222, grupo: 23172679 },
  },
  social: {
    instagram: 'https://www.instagram.com/atleticopedromunoz/',
    facebook: 'https://www.facebook.com/people/ATC-PEDRO-MU%C3%91OZ/100094759347387/',
  },
}

export const CLUB_BUCKET = 'club'

// Valores en uso (los por defecto con lo guardado encima). Los componentes los leen con useClub()
// para volver a pintarse al cargar; el código que no es React (tienda, imagen del MVP) los lee aquí.
export const club: ClubSettings = structuredClone(defaults)

export function mergeSettings(saved: Partial<ClubSettings>): ClubSettings {
  return {
    ...defaults,
    ...saved,
    social: { ...defaults.social, ...saved.social },
    ffcm: { ...defaults.ffcm, ...saved.ffcm },
  }
}

// Escudos de los rivales incluidos en /public/escudos (generados con scripts/escudos.mjs)
const bundledCrests: Record<string, string> = {
  'C.D. Alto Júcar': 'altojucar',
  'C.D. Casas de Haro': 'casasdeharo',
  'U.D. Casasimarro': 'casasimarro',
  'C.D. Ciudad Encantada': 'ciudadencantada',
  'Cristo de la Vega C.F.': 'cristodelavega',
  'Iniestense Balompié': 'iniestense',
  'C.F. La Santa Cruz': 'lasantacruz',
  'C.D. Don Pefi Los Llanos': 'losllanos',
  'C.D. Manchego Provencio': 'manchegoprovencio',
  'U.D. Puebla de Almenara': 'puebladealmenara',
  'C.D. Triana Tresjuncos': 'trianaresjuncos',
  'C.D. Villagarcía': 'villagarcia',
  'C.P. Villarrobledo "B"': 'villarrobledo',
  // Rivales del juvenil
  'C.P. Villarrobledo': 'villarrobledo',
  'C.D. Atlético Tomelloso "B"': 'tomelloso',
  'C.F. La Solana': 'lasolana',
  'Sporting de Alcázar C.F. "B"': 'sportingalcazar',
  'C.D.U. Criptanense': 'criptanense',
  'C.D.B. Herencia': 'herencia',
  'Atlético Cervantino': 'atleticocervantino',
  'Membrilla C.F.': 'membrilla',
  'E.F.B. Atlético Valdepeñas': 'valdepenasatletico',
  'Carretero E.F.B. Valdepeñas': 'carreterovaldepenas',
  'Daimiel Racing C.F.': 'daimiel',
  'Camuñas F.C.': 'camunas',
  'U.D. Santa Cruz': 'santacruz',
}

// Escudos subidos desde el panel (Panel → Escudos), por nombre del rival: mandan sobre los incluidos
export const uploadedCrests: Record<string, string> = {}

export const bundledCrestFor = (team: string) => (bundledCrests[team] ? `/escudos/${bundledCrests[team]}.webp` : undefined)

export const crestFor = (team: string) =>
  uploadedCrests[team] ? imageUrl(CLUB_BUCKET, uploadedCrests[team]) : bundledCrestFor(team)

export const clubImage = (path: string) => imageUrl(CLUB_BUCKET, path)

// Tonos exactos del rojo por defecto (los mismos que index.css)
const defaultShades = { 950: '#1c0207', 900: '#33050d', 800: '#520a17', 700: '#7a1022', 600: '#a3162c', 500: '#d11f3a', 300: '#f08a9a', 100: '#fde4e8' } as const

// Tonos del color del club, de casi negro (950) a casi blanco (100), mezclando con negro o blanco
export function palette(hex: string): Record<keyof typeof defaultShades, string> {
  if (hex.toLowerCase() === defaults.color) return defaultShades
  const n = parseInt(hex.replace('#', ''), 16)
  const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  const mix = (to: number, t: number) => '#' + rgb.map((c) => Math.round(c + (to - c) * t).toString(16).padStart(2, '0')).join('')
  return {
    950: mix(0, 0.866),
    900: mix(0, 0.755),
    800: mix(0, 0.61),
    700: mix(0, 0.42),
    600: mix(0, 0.22),
    500: hex.toLowerCase(),
    300: mix(255, 0.45),
    100: mix(255, 0.88),
  }
}

// Pinta la web con el color del club (sobrescribe las variables --color-club-* de index.css)
export function applyTheme(color: string) {
  const root = document.documentElement.style
  const shades = palette(color)
  const custom = color.toLowerCase() !== defaults.color
  for (const [k, v] of Object.entries(shades)) {
    if (custom) root.setProperty(`--color-club-${k}`, v)
    else root.removeProperty(`--color-club-${k}`)
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', custom ? shades[900] : '#3b0710')
}

// Lee los códigos de un enlace de la federación (calendario, clasificación o tabla cruzada de un grupo)
export function parseFedUrl(url: string): Partial<FedGroup> | null {
  let u: URL
  try {
    u = new URL(url.trim())
  } catch {
    return null
  }
  const q = new Map([...u.searchParams].map(([k, v]) => [k.toLowerCase(), Number(v)]))
  const grupo = q.get('codgrupo')
  if (!grupo) return null
  const out: Partial<FedGroup> = { origin: u.origin, grupo }
  if (q.get('codcompeticion')) out.competicion = q.get('codcompeticion')
  if (q.get('codtemporada')) out.temporada = q.get('codtemporada')
  return out
}

// Páginas de la federación que se copian en el panel → Clasificación
export function ffcmPages(team: string) {
  const f = club.ffcm[team]
  if (!f) return null
  const base = `${f.origin ?? 'https://www.ffcm.es'}/pnfg/NPcd`
  return {
    cruzada: `${base}/NFG_VisTablaCruzada?cod_primaria=1000120&CodGrupo=${f.grupo}`,
    calendario: `${base}/NFG_VisCalendario_Vis?cod_primaria=1000120&codtemporada=${f.temporada}&codcompeticion=${f.competicion}&codgrupo=${f.grupo}`,
    clasificacion: `${base}/NFG_VisClasificacion?cod_primaria=1000120&codgrupo=${f.grupo}&codcompeticion=${f.competicion}`,
  }
}
