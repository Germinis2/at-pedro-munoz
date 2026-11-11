import { describe, expect, it } from 'vitest'
import { isClub } from './clasificacion'
import { club, defaults, mergeSettings, palette, parseFedUrl } from './club'

describe('ajustes del club', () => {
  it('sin nada guardado quedan los valores por defecto', () => {
    expect(mergeSettings({})).toEqual(defaults)
  })

  it('lo guardado manda, sin perder las redes ni los grupos que no se tocan', () => {
    const s = mergeSettings({ season: '2027/28', social: { instagram: 'https://instagram.com/otro', facebook: defaults.social.facebook } })
    expect(s.season).toBe('2027/28')
    expect(s.social.instagram).toBe('https://instagram.com/otro')
    expect(s.ffcm.juvenil).toEqual(defaults.ffcm.juvenil)
  })

  it('con el rojo por defecto los tonos son exactamente los de index.css', () => {
    const p = palette('#D11F3A')
    expect(p[950]).toBe('#1c0207')
    expect(p[300]).toBe('#f08a9a')
  })

  it('otro color saca sus tonos mezclando con negro y blanco', () => {
    const p = palette('#1f5fbf')
    expect(p[500]).toBe('#1f5fbf')
    expect(p[950]).toBe('#040d1a')
    expect(p[100]).toBe('#e4ecf7')
  })

  it('reconoce al club por su nombre en la federación, sin las palabras genéricas', () => {
    expect(isClub('AT. PEDRO MUÑOZ C.F.')).toBe(true)
    expect(isClub('C.D. UTICA')).toBe(false)
    club.fedName = 'C.D. UTICA'
    expect(isClub('C.D. UTICA')).toBe(true)
    expect(isClub('U.D. LA GUARDIA')).toBe(false)
    club.fedName = defaults.fedName
  })

  it('lee los códigos del enlace del calendario de la federación andaluza', () => {
    const g = parseFedUrl('https://www.rfaf.es/pnfg/NPcd/NFG_VisCalendario_Vis?cod_primaria=1000120&codtemporada=22&codcompeticion=48466104&codgrupo=48466105')
    expect(g).toEqual({ origin: 'https://www.rfaf.es', temporada: 22, competicion: 48466104, grupo: 48466105 })
  })

  it('del enlace de la tabla cruzada solo saca el grupo', () => {
    expect(parseFedUrl('https://www.ffcm.es/pnfg/NPcd/NFG_VisTablaCruzada?cod_primaria=1000120&CodGrupo=23022018')).toEqual({ origin: 'https://www.ffcm.es', grupo: 23022018 })
    expect(parseFedUrl('no es un enlace')).toBeNull()
  })
})
