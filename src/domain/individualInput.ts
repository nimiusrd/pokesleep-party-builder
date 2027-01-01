import { ingredientsForDraft, type SpeciesFields } from './speciesTraits.ts'
import { blankToNull, parseOptionalNumber } from './text.ts'
import { SUBSKILL_UNLOCK_LEVELS, type IndividualDraft } from './types.ts'

export type IndividualInput = SpeciesFields & {
  nickname: string
  level: string
  sp: string
  nature: string
  mintUsed?: boolean
  mainSkillLevel: string
  subskills: string[]
}

function toDraft(form: IndividualInput): IndividualDraft {
  return {
    species: blankToNull(form.species),
    form: blankToNull(form.form),
    nickname: blankToNull(form.nickname),
    level: parseOptionalNumber(form.level),
    sp: parseOptionalNumber(form.sp),
    type: blankToNull(form.type),
    specialty: blankToNull(form.specialty),
    nature: blankToNull(form.nature),
    mintUsed: form.mintUsed,
    ingredients: ingredientsForDraft(form),
    mainSkill: blankToNull(form.mainSkill),
    mainSkillLevel: parseOptionalNumber(form.mainSkillLevel),
    subskills: SUBSKILL_UNLOCK_LEVELS.map((unlockLevel, index) => ({
      unlockLevel,
      name: blankToNull(form.subskills[index] ?? ''),
    })),
  }
}

// 入力途中の数値は評価・保存に使わない。どちらも同じ下書きから始める。
export function parseIndividualInput(form: IndividualInput) {
  try {
    return { draft: toDraft(form), error: null }
  } catch (error) {
    return { draft: null, error: error instanceof Error ? error.message : '入力内容を確認してください。' }
  }
}
