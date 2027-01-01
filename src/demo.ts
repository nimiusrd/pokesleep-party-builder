import { IDBFactory } from 'fake-indexeddb'
import { findMasterPokemon, publishedMasterCatalog } from './data/masterCatalog.ts'
import { createBackupDocument } from './domain/backup.ts'
import { createIndividual } from './domain/individual.ts'
import { createParty } from './domain/party.ts'
import { SUBSKILL_UNLOCK_LEVELS } from './domain/types.ts'
import { connectDatabase } from './storage/indexedDb.ts'
import { createIndexedDbRepository } from './storage/repository.ts'

// 表示・操作確認用の架空の個体。種族に固有の項目はアプリのマスターから取得する。
const examples = [
  ['ピカチュウ', 'ひかり', 28, 1968, 'ゆうかん', ['きのみの数S', 'おてつだいスピードM', 'おてつだいボーナス']],
  ['フシギダネ', 'よもぎ', 17, 825, 'れいせい', ['食材確率アップM', '食材確率アップS', 'おてつだいスピードM']],
  ['プクリン', 'ましろ', 46, 2450, 'しんちょう', ['スキル確率アップM', 'おてつだいボーナス', '最大所持数アップL']],
  ['ピカチュウ', 'こむぎ', 32, 1572, 'まじめ', ['きのみの数S', 'おてつだいスピードS', 'スキル確率アップS']],
  ['イーブイ', 'こはく', 15, 790, 'おとなしい', ['スキル確率アップS', 'スキル確率アップM', 'おてつだいスピードS']],
  ['リザードン', 'あかね', 53, 2710, 'うっかりや', ['食材確率アップS', 'おてつだいボーナス', '最大所持数アップM']],
  ['ヒノアラシ', 'ほたる', 12, 614, 'ひかえめ', ['最大所持数アップS', '食材確率アップS', 'おてつだいボーナス']],
  ['ゼニガメ', 'しずく', 23, 1015, 'まじめ', ['おてつだいスピードM', '食材確率アップM', 'スキル確率アップS']],
] as const

export async function createDemoRepository() {
  // 毎回独立したメモリ内DBを作る。通常の手持ちには接続しない。
  const database = connectDatabase(new IDBFactory())
  const repository = createIndexedDbRepository(() => database)
  const individuals = examples.map(([species, nickname, level, sp, nature, skills], index) => {
    const entry = findMasterPokemon(publishedMasterCatalog, species, null)!
    const ingredients = entry.ingredientSlots
    const names = [...skills, '睡眠EXPボーナス', 'ゆめのかけらボーナス']
    return createIndividual({
      species, form: null, nickname, level, sp, nature,
      type: entry.type,
      specialty: entry.specialty,
      mainSkill: entry.mainSkill,
      mainSkillLevel: 2,
      ingredients: [
        ingredients[0].candidates[0],
        ingredients[1].candidates[0],
        ingredients[2].candidates[species === 'フシギダネ' || nickname === 'こむぎ' ? 0 : 1],
      ],
      subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, i) => ({ unlockLevel, name: names[i] })),
    }, `demo-0${index + 1}`)
  })
  const party = createParty('おためしチーム', [
    individuals[0].id, individuals[1].id, individuals[2].id, individuals[5].id, null,
  ], 'demo-party')
  await repository.replaceAll(createBackupDocument(individuals, [party]))
  return repository
}
