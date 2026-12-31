import { describe, expect, it } from 'vitest'
import observations from '../data/main-skill-observations.json'
import { MAIN_SKILL_ALIASES, MAIN_SKILL_MASTER, MAIN_SKILLS, MEW_SKILL_OPTIONS } from './dictionaries.ts'
import { extractDetail } from './extractDetail.ts'
import { correctMainSkill, identifyMainSkill, MAIN_SKILL_IDENTIFICATION } from './mainSkill.ts'
import { normalizeOcrText } from './normalize.ts'
import type { OcrBox } from './types.ts'

function box(text: string, x: number, y: number, width = 80, height = 24, score = 0.95): OcrBox {
  return { text, score, x, y, width, height }
}

describe('main skill identification', () => {
  it('keeps a master skill name when the input already matches', () => {
    expect(identifyMainSkill('食材セレクトS')).toBe('食材セレクトS')
    expect(identifyMainSkill('ゆびをふる')).toBe('ゆびをふる')
    expect(identifyMainSkill('きのみゾーン')).toBe('きのみゾーン')
    expect(identifyMainSkill('料理アドバンスS')).toBe('料理アドバンスS')
    expect(identifyMainSkill('おてつだいカバーS')).toBe('おてつだいカバーS')
    expect(identifyMainSkill('オールマイティー')).toBe('オールマイティー')
    expect(identifyMainSkill('プラス')).toBe('プラス')
    expect(identifyMainSkill('マイナス')).toBe('マイナス')
    expect(identifyMainSkill('エナジーチャージS(ゆめのかけら)')).toBe('エナジーチャージS(ゆめのかけら)')
    expect(identifyMainSkill('エナジーチャージS(ゆめのかけら)')).toContain('(')
    expect(identifyMainSkill('エナジーチャージS(ゆめのかけら)')).not.toContain('（')
  })

  it('uses the halfwidth parenthetical master skill when the full name is unmatched', () => {
    expect(identifyMainSkill('かいりきバサミ(食材セレクトS)')).toBe('食材セレクトS')
    expect(identifyMainSkill('ものまね(スキルコピー)')).toBe('スキルコピー')
    expect(identifyMainSkill('へんしん(スキルコピー)')).toBe('スキルコピー')
    expect(identifyMainSkill('きょううん(食材セレクトS)')).toBe('食材セレクトS')
    expect(identifyMainSkill('ビルドアップ(料理アシストS)')).toBe('料理アシストS')
    expect(identifyMainSkill('プレゼント(食材ゲットS)')).toBe('食材ゲットS')
    expect(identifyMainSkill('プラス(食材ゲットS)')).toBe('食材ゲットS')
    expect(identifyMainSkill('マイナス(料理パワーアップS)')).toBe('料理パワーアップS')
    expect(identifyMainSkill('たくわえる(エナジーチャージS)')).toBe('エナジーチャージS')
    expect(identifyMainSkill('みかづきのいのり(げんきオールS)')).toBe('げんきオールS')
    expect(identifyMainSkill('ナイトメア(エナジーチャージM)')).toBe('エナジーチャージM')
    expect(identifyMainSkill('ばけのかわ(きのみバースト)')).toBe('きのみバースト')
    expect(identifyMainSkill('つきのひかり(げんきチャージS)')).toBe('げんきチャージS')
    expect(identifyMainSkill('はどうだん(ゆめのかけらゲットS)')).toBe('ゆめのかけらゲットS')
    expect(identifyMainSkill('ほっぺすりすり(げんきエールS)')).toBe('げんきエールS')
    expect(identifyMainSkill('きのみジュース(げんきオールS)')).toBe('げんきオールS')
    expect(identifyMainSkill('いやしのはどう(げんきエールS)')).toBe('げんきエールS')
    expect(identifyMainSkill('りゅうせいぐん(きのみバースト)')).toBe('きのみバースト')
    expect(identifyMainSkill('サイコブレイク(きのみゾーン)')).toBe('きのみゾーン')
    expect(identifyMainSkill('マジカルフレイム(料理アドバンスS)')).toBe('料理アドバンスS')
    expect(identifyMainSkill('テスト固有名(きのみゾーン)')).toBe('きのみゾーン')
    expect(identifyMainSkill('テスト固有名(料理アドバンスS)')).toBe('料理アドバンスS')
    expect(identifyMainSkill('テスト固有名(おてつだいカバーS)')).toBe('おてつだいカバーS')
  })

  it('does not treat a unique skill name without parentheses as the parenthetical skill', () => {
    expect(identifyMainSkill('かいりきバサミ')).toBe('かいりきバサミ')
    expect(identifyMainSkill('かいりきバサミ')).not.toBe('食材セレクトS')
    expect(identifyMainSkill('きょううん')).toBe('きょううん')
    expect(identifyMainSkill('プラス')).not.toBe('食材ゲットS')
    expect(identifyMainSkill('マイナス')).not.toBe('料理パワーアップS')
    expect(identifyMainSkill('つきのひかり')).toBe('つきのひかり')
    expect(identifyMainSkill('つきのひかり')).not.toBe('げんきチャージS')
    expect(identifyMainSkill('はどうだん')).toBe('はどうだん')
    expect(identifyMainSkill('はどうだん')).not.toBe('ゆめのかけらゲットS')
    expect(identifyMainSkill('ほっぺすりすり')).toBe('ほっぺすりすり')
    expect(identifyMainSkill('ほっぺすりすり')).not.toBe('げんきエールS')
    expect(identifyMainSkill('きのみジュース')).toBe('きのみジュース')
    expect(identifyMainSkill('きのみジュース')).not.toBe('げんきオールS')
    expect(identifyMainSkill('いやしのはどう')).toBe('いやしのはどう')
    expect(identifyMainSkill('いやしのはどう')).not.toBe('げんきエールS')
    expect(identifyMainSkill('りゅうせいぐん')).toBe('りゅうせいぐん')
    expect(identifyMainSkill('りゅうせいぐん')).not.toBe('きのみバースト')
    expect(identifyMainSkill('サイコブレイク')).toBe('サイコブレイク')
    expect(identifyMainSkill('サイコブレイク')).not.toBe('きのみゾーン')
    expect(identifyMainSkill('マジカルフレイム')).toBe('マジカルフレイム')
    expect(identifyMainSkill('マジカルフレイム')).not.toBe('料理アドバンスS')
  })

  it('does not convert a non-skill parenthetical into that inner text', () => {
    expect(identifyMainSkill('おてつだいブースト(でんき)')).toBe('おてつだいブースト')
    expect(identifyMainSkill('おてつだいブースト(でんき)')).not.toBe('でんき')
    expect(identifyMainSkill('おてつだいブースト(ほのお)')).toBe('おてつだいブースト')
    expect(identifyMainSkill('おてつだいブースト(みず)')).toBe('おてつだいブースト')
  })

  it('leaves unmatched names unchanged and keeps halfwidth parentheses', () => {
    expect(identifyMainSkill('未知スキル(未確認)')).toBe('未知スキル(未確認)')
    expect(identifyMainSkill('かいりきバサミ(食材セレクトS)')).not.toMatch(/[（）]/)
    expect(MAIN_SKILL_MASTER).not.toContain('かいりきバサミ')
    expect(MAIN_SKILL_MASTER).not.toContain('きょううん')
    expect(MAIN_SKILL_MASTER).toEqual(expect.arrayContaining([
      'ゆびをふる',
      'きのみゾーン',
      '料理アドバンスS',
      'おてつだいカバーS',
      'オールマイティー',
    ]))
    expect(MAIN_SKILLS).toContain('かいりきバサミ')
    expect(MAIN_SKILLS).toContain('きのみジュース')
    expect(MAIN_SKILLS).toContain('りゅうせいぐん')
    expect(MAIN_SKILLS).toContain('サイコブレイク')
    expect(MAIN_SKILLS).toContain('マジカルフレイム')
    expect(MAIN_SKILL_MASTER).not.toContain('きのみジュース')
    expect(MAIN_SKILL_MASTER).not.toContain('りゅうせいぐん')
    expect(MAIN_SKILL_MASTER).not.toContain('サイコブレイク')
    expect(MAIN_SKILL_MASTER).not.toContain('マジカルフレイム')
  })

  it('does not rewrite observation screen labels', () => {
    expect(observations.some((row) => row.mainSkill === 'かいりきバサミ(食材セレクトS)')).toBe(true)
    expect(observations.some((row) => row.mainSkill === 'おてつだいブースト(でんき)')).toBe(true)
    expect(observations.some((row) => row.mainSkill === 'つきのひかり(げんきチャージS)')).toBe(true)
    expect(observations.some((row) => row.mainSkill === 'はどうだん(ゆめのかけらゲットS)')).toBe(true)
    expect(observations.some((row) => row.mainSkill === 'ほっぺすりすり(げんきエールS)')).toBe(true)
    expect(observations.some((row) => row.mainSkill === 'きのみジュース(げんきオールS)')).toBe(true)
    expect(observations.some((row) => row.mainSkill === 'いやしのはどう(げんきエールS)')).toBe(true)
    expect(observations.some((row) => row.mainSkill === 'りゅうせいぐん(きのみバースト)')).toBe(true)
    expect(observations.some((row) => row.mainSkill === 'サイコブレイク(きのみゾーン)')).toBe(true)
    expect(observations.some((row) => row.mainSkill === 'マジカルフレイム(料理アドバンスS)')).toBe(true)
    expect(observations.some((row) => row.species === 'ミュウ' && row.mainSkill === 'オールマイティー')).toBe(true)
    expect(observations.some((row) => row.mainSkill === 'エナジーチャージS(固定)')).toBe(false)
    expect(observations.every((row) => !/[（）]/.test(row.mainSkill))).toBe(true)
  })

  it('identifies from the mapping table rather than rewriting observations', () => {
    for (const master of MAIN_SKILL_MASTER) {
      expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText(master)]).toBe(master)
      expect(identifyMainSkill(master)).toBe(MAIN_SKILL_IDENTIFICATION[normalizeOcrText(master)])
    }

    expect(MAIN_SKILL_ALIASES).toEqual({
      'ものまね(スキルコピー)': 'スキルコピー',
      'へんしん(スキルコピー)': 'スキルコピー',
      'きょううん(食材セレクトS)': '食材セレクトS',
      'ビルドアップ(料理アシストS)': '料理アシストS',
      'プレゼント(食材ゲットS)': '食材ゲットS',
      'おてつだいブースト(でんき)': 'おてつだいブースト',
      'おてつだいブースト(ほのお)': 'おてつだいブースト',
      'おてつだいブースト(みず)': 'おてつだいブースト',
      'かいりきバサミ(食材セレクトS)': '食材セレクトS',
      'プラス(食材ゲットS)': '食材ゲットS',
      'マイナス(料理パワーアップS)': '料理パワーアップS',
      'たくわえる(エナジーチャージS)': 'エナジーチャージS',
      'みかづきのいのり(げんきオールS)': 'げんきオールS',
      'ナイトメア(エナジーチャージM)': 'エナジーチャージM',
      'ばけのかわ(きのみバースト)': 'きのみバースト',
      'つきのひかり(げんきチャージS)': 'げんきチャージS',
      'はどうだん(ゆめのかけらゲットS)': 'ゆめのかけらゲットS',
      'ほっぺすりすり(げんきエールS)': 'げんきエールS',
      'きのみジュース(げんきオールS)': 'げんきオールS',
      'いやしのはどう(げんきエールS)': 'げんきエールS',
      'りゅうせいぐん(きのみバースト)': 'きのみバースト',
      'サイコブレイク(きのみゾーン)': 'きのみゾーン',
      'マジカルフレイム(料理アドバンスS)': '料理アドバンスS',
    })

    for (const [screen, identified] of Object.entries(MAIN_SKILL_ALIASES)) {
      expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText(screen)]).toBe(identified)
      expect(identifyMainSkill(screen)).toBe(identified)
    }

    const observedParentheticals = [
      ...new Set(observations.map((row) => row.mainSkill).filter((name) => name.includes('('))),
    ]
    expect(observedParentheticals).toEqual(expect.arrayContaining(Object.keys(MAIN_SKILL_ALIASES)))
    for (const screen of observedParentheticals) {
      expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText(screen)]).toBeDefined()
      expect(identifyMainSkill(screen)).toBe(MAIN_SKILL_IDENTIFICATION[normalizeOcrText(screen)])
    }

    expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText('かいりきバサミ')]).toBe('かいりきバサミ')
    expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText('かいりきバサミ')]).not.toBe('食材セレクトS')
    expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText('きのみジュース')]).toBe('きのみジュース')
    expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText('きのみジュース')]).not.toBe('げんきオールS')
    expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText('りゅうせいぐん')]).toBe('りゅうせいぐん')
    expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText('サイコブレイク')]).toBe('サイコブレイク')
    expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText('マジカルフレイム')]).toBe('マジカルフレイム')
    expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText('オールマイティー')]).toBe('オールマイティー')
    expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText('プラス')]).toBe('プラス')
    expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText('マイナス')]).toBe('マイナス')
    expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText('エナジーチャージS(ゆめのかけら)')]).toBe(
      'エナジーチャージS(ゆめのかけら)',
    )

    expect(identifyMainSkill('テスト固有名(きのみゾーン)')).toBe('きのみゾーン')
    expect(MAIN_SKILL_IDENTIFICATION[normalizeOcrText('テスト固有名(きのみゾーン)')]).toBe('きのみゾーン')
    expect(observations.every((row) => !/[（）]/.test(row.mainSkill))).toBe(true)
    expect(observations.some((row) => row.mainSkill === 'かいりきバサミ(食材セレクトS)')).toBe(true)
  })
})

describe('main skill OCR correction', () => {
  it('preserves Mew’s display and classifies the outer skill for every setting', () => {
    expect(new Set(MEW_SKILL_OPTIONS).size).toBe(12)
    for (const skill of MEW_SKILL_OPTIONS) {
      const display = `オールマイティー(${skill})`
      expect(identifyMainSkill(display)).toBe('オールマイティー')
      expect(correctMainSkill(display)).toEqual({ raw: display, value: display, corrected: false })
    }
    const raw = 'オールマイティー（食材ゲットS）'
    const detail = extractDetail([box('メインスキル', 0, 20), box(raw, 110, 20)], { width: 600, height: 900 })
    expect(detail.mainSkill).toMatchObject({ raw, value: 'オールマイティー(食材ゲットS)' })
  })

  it.each(['オールマイティー', 'オールマイティー(不明)', 'オールマイティー(きのみゾーン)'])(
    'preserves %s for review without filling the initial setting',
    (raw) => {
      const detail = extractDetail([box('メインスキル', 0, 20), box(raw, 110, 20)], { width: 600, height: 900 })
      expect(detail.mainSkill).toMatchObject({ raw, value: raw, status: 'needs-review' })
    },
  )

  it('corrects a parenthetical unique name to the master skill', () => {
    expect(correctMainSkill('かいりきバサミ(食材セレクトS)')).toEqual({
      raw: 'かいりきバサミ(食材セレクトS)',
      value: '食材セレクトS',
      corrected: true,
    })
    expect(correctMainSkill('エナジーチャージS(ゆめのかけら)')).toEqual({
      raw: 'エナジーチャージS(ゆめのかけら)',
      value: 'エナジーチャージS(ゆめのかけら)',
      corrected: false,
    })
  })

  it('reads a parenthetical unique skill as the master skill on the detail screen', () => {
    const size = { width: 1206, height: 2622 }
    const uniqueWithClass = extractDetail(
      [box('メインスキル', 160, 1200, 140), box('かいりきバサミ(食材セレクトS)', 320, 1200, 280)],
      size,
    )
    const uniqueOnly = extractDetail(
      [box('メインスキル', 160, 1200, 140), box('かいりきバサミ', 320, 1200, 180)],
      size,
    )
    const boost = extractDetail(
      [box('メインスキル', 160, 1200, 140), box('おてつだいブースト(でんき)', 320, 1200, 260)],
      size,
    )

    expect(uniqueWithClass.mainSkill.raw).toBe('かいりきバサミ(食材セレクトS)')
    expect(uniqueWithClass.mainSkill.value).toBe('食材セレクトS')
    expect(uniqueOnly.mainSkill.value).toBe('かいりきバサミ')
    expect(boost.mainSkill.value).toBe('おてつだいブースト')
    expect(boost.mainSkill.value).not.toBe('でんき')
  })
})
