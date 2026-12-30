import { describe, expect, it } from 'vitest'
import observations from './main-skill-observations.json'
import convertMasterSource from '../../scripts/convert-master.mjs?raw'

function labelPattern(): RegExp {
  const match = /function label\(value\) \{\n  assert\(typeof value === 'string' && (\/\^.+\/u)\.test\(value\)/.exec(
    convertMasterSource,
  )
  if (!match) {
    throw new Error('表示名の検査規則が見つかりません')
  }
  const literal = match[1]
  const lastSlash = literal.lastIndexOf('/')
  return new RegExp(literal.slice(1, lastSlash), literal.slice(lastSlash + 1))
}

describe('main skill observations', () => {
  it('keeps game-screen halfwidth parentheses in skill names', () => {
    expect(observations.length).toBeGreaterThan(0)
    for (const row of observations) {
      expect(row.mainSkill).not.toMatch(/[（）]/)
    }
    expect(observations.some((row) => row.mainSkill.includes('(') && row.mainSkill.includes(')'))).toBe(
      true,
    )
  })

  it('lets convert-master accept halfwidth skill parentheses and fullwidth form names', () => {
    const pattern = labelPattern()
    expect(pattern.test('ものまね(スキルコピー)')).toBe(true)
    expect(pattern.test('おてつだいブースト(でんき)')).toBe(true)
    expect(pattern.test('ウパー（パルデア）')).toBe(true)
    expect(convertMasterSource).toContain('ウパー（パルデア）')
    expect(convertMasterSource).toContain('(?:（([^（）]+)）)?')
  })
})
