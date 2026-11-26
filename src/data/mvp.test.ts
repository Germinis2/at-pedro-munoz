import { describe, expect, it } from 'vitest'
import { candidates, playedNames } from './mvp'
import type { Match, Player } from './types'

const player = (id: string, ffcm: string, position: Player['position'], number: number): Player => ({ id, ffcm, firstName: id, lastName: '', fullName: id, position, number }) as Player

const players = [
  player('delantero', 'A, DELANTERO', 'DEL', 9),
  player('portero', 'B, PORTERO', 'POR', 1),
  player('defensa', 'C, DEFENSA', 'DEF', 4),
  player('suplente', 'D, SUPLENTE', 'MED', 8),
  player('banquillo', 'E, BANQUILLO', 'MED', 14),
]

const match = {
  lineup: {
    starters: [[9, 'A, DELANTERO'], [1, 'B, PORTERO'], [4, 'C, DEFENSA']],
    bench: [[8, 'D, SUPLENTE'], [14, 'E, BANQUILLO']],
    subs: [{ min: 60, in: 'D, SUPLENTE', out: 'A, DELANTERO' }],
    goals: [],
  },
} as unknown as Match

describe('candidatos al MVP', () => {
  it('votación nueva: solo los que eligió el admin, ordenados por posición y dorsal', () => {
    const list = candidates({ candidates: ['delantero', 'portero', 'suplente', 'defensa'] }, match, players)
    expect(list.map((p) => p.id)).toEqual(['portero', 'defensa', 'suplente', 'delantero'])
  })

  it('puede elegirse a alguien que no jugó, y se ignoran ids que ya no están en la plantilla', () => {
    const list = candidates({ candidates: ['banquillo', 'delantero', 'borrado'] }, match, players)
    expect(list.map((p) => p.id).sort()).toEqual(['banquillo', 'delantero'])
  })

  it('votación antigua (sin candidatos): todos los que jugaron, titulares y los que entraron', () => {
    const list = candidates({ candidates: null }, match, players)
    expect(list.map((p) => p.id).sort()).toEqual(['defensa', 'delantero', 'portero', 'suplente'])
  })

  it('sin alineación no hay nadie que haya jugado', () => {
    expect(playedNames(null).size).toBe(0)
    expect(candidates({ candidates: null }, { lineup: undefined } as Match, players)).toEqual([])
  })
})
