/**
 * Save maker for the built-in portraits' photo walk (scripts/dev/face-pool-snap.mjs): one career, and the same career with one
 * young player grown old and then behind his old club's bench. Runs only when asked; needs an exported face pack:
 *
 *   FACE_POOL_SAVES=<userDataDir> FACE_POOL_INDEX=K:/facegen-lab/export/faces.json npx vitest run src/engine/career/facePoolSaves.harness.test.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { generateLeague } from '@data/generate'
import { readFacePool } from '@domain/facePool'
import { hireRetiredPlayer } from '@engine/league/staff'
import { Rng } from '@engine/shared/rng'
import { Career } from './career'

const OUT = process.env.FACE_POOL_SAVES ?? ''
const INDEX = process.env.FACE_POOL_INDEX ?? ''

describe.skipIf(!OUT || !INDEX)('save maker for the built-in portraits', () => {
  it('young, old, behind the bench', () => {
    const pool = readFacePool(JSON.parse(readFileSync(INDEX, 'utf8')))
    expect(pool.length).toBeGreaterThan(0)
    const data = generateLeague({ seed: 77 })
    const club = [...data.teams.values()].find((t) => t.abbreviation === 'BOS')!
    const career = new Career(data, 77, club.id)
    career.handOutFaces(pool)
    const man = club.roster.map((id) => data.players.get(id)!).filter((p) => p.faceId && p.position !== 'G').sort((a, b) => a.age - b.age)[0]!
    const save = (name: string): void => {
      mkdirSync(join(OUT, 'saves'), { recursive: true })
      writeFileSync(join(OUT, 'saves', `${name}.json`), JSON.stringify(career.exportSnapshot(name, new Date(0).toISOString())))
    }
    const young = man.age
    save('faces-young')
    man.age = 38
    save('faces-old')
    man.age = 56
    const coach = { ...hireRetiredPlayer({ player: man, role: 'headCoach', rng: new Rng(3) }), born: career.year - 56 }
    const staff = career.getTeamStaff(club.id as string)
    coach.profile = staff.headCoach.profile!
    Object.assign(staff.headCoach, coach)
    club.roster = club.roster.filter((id) => id !== man.id)
    man.retiredYear = career.year - 1
    save('faces-coach')
    writeFileSync(join(OUT, 'face-pool.meta.json'), JSON.stringify({ player: man.name, faceId: man.faceId, young, club: club.name }))
  }, 600_000)
})
