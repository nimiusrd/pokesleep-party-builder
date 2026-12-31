import masterDocument from '../data/pokemon-master.json'
import {
  confirmedMainSkill,
  formsForSpecies,
  type MasterSkillDocument,
} from '../data/mainSkillReconciliation.ts'
import { MAIN_SKILL_MASTER, MAIN_SKILLS } from './dictionaries.ts'
import { identifyMainSkill, parseMewSkill } from './mainSkill.ts'
import { normalizeOcrText } from './normalize.ts'

const CHANGEABLE_SKILLS = new Set(['ゆびをふる', 'スキルコピー', 'へんしん', 'ものまね', 'オールマイティー'])

export type MainSkillMatchInput = {
  ocrRaw: string | null
  ocrValue: string | null
  species: string
  form: string
  nickname: string
}

export type MainSkillMatchResult = {
  autoConfirm: boolean
  candidates: string[]
  notes: string[]
  reason:
    | 'narrowed'
    | 'nickname'
    | 'unverified'
    | 'conflict'
    | 'changeable'
    | 'ambiguous-candidates'
    | 'ambiguous-form'
    | 'unknown-species'
    | 'empty'
}

function publishedMaster(): MasterSkillDocument {
  return masterDocument as MasterSkillDocument
}

function blankToNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : trimmed
}

export function isChangeableMainSkill(skill: string | null): boolean {
  if (!skill) {
    return false
  }
  if (parseMewSkill(skill)) return true
  const identified = identifyMainSkill(skill)
  return CHANGEABLE_SKILLS.has(skill) || CHANGEABLE_SKILLS.has(identified)
}

export function collectMainSkillCandidates(ocrRaw: string | null, ocrValue: string | null): string[] {
  const seeds = [ocrRaw, ocrValue].filter((value): value is string => Boolean(value && value.trim()))
  const found = new Set<string>()

  for (const seed of seeds) {
    const mew = parseMewSkill(seed)
    if (mew) {
      if (mew.effect) found.add(mew.display)
      continue
    }
    const identified = identifyMainSkill(seed)
    found.add(identified)
    const normalized = normalizeOcrText(seed)
    for (const entry of MAIN_SKILLS) {
      if (normalizeOcrText(entry) === normalized) {
        found.add(entry)
      }
    }
    if (normalized.length >= 2) {
      for (let index = 0; index < normalized.length; index += 1) {
        const shortened = `${normalized.slice(0, index)}${normalized.slice(index + 1)}`
        for (const entry of MAIN_SKILLS) {
          if (normalizeOcrText(entry) === shortened) {
            found.add(entry)
          }
        }
      }
    }
    if (normalized.length >= 4) {
      for (const entry of MAIN_SKILLS) {
        if (normalizeOcrText(entry).startsWith(normalized)) {
          found.add(entry)
        }
      }
    }
  }

  return [...found]
}

export function skillsMatch(left: string, right: string): boolean {
  return (
    normalizeOcrText(left) === normalizeOcrText(right) ||
    normalizeOcrText(identifyMainSkill(left)) === normalizeOcrText(identifyMainSkill(right))
  )
}

export function matchMainSkillAgainstMaster(
  input: MainSkillMatchInput,
  master: MasterSkillDocument = publishedMaster(),
): MainSkillMatchResult {
  const species = input.species.trim()
  const form = blankToNull(input.form)
  const nickname = input.nickname
  const ocrSkill = input.ocrValue ?? input.ocrRaw
  const notes: string[] = []

  if (input.ocrRaw) {
    notes.push(`メインスキルの読取原文は「${input.ocrRaw}」です。`)
  }

  if (species === '') {
    if (nickname.trim() !== '') {
      notes.push('表示名はニックネームの可能性があります。種族・すがたを選択するか、空欄で保留できます。')
      return { autoConfirm: false, candidates: [], notes, reason: 'nickname' }
    }
    notes.push('種族が未入力のため、確認済みスキルでは自動確定しません。原文と手動修正を優先します。')
    return { autoConfirm: false, candidates: [], notes, reason: 'unknown-species' }
  }

  const forms = formsForSpecies(master, species)
  if (forms.length === 0) {
    notes.push('未登録の種族のため、確認済みスキルでは自動確定しません。原文と手動修正を優先します。')
    return { autoConfirm: false, candidates: [], notes, reason: 'unknown-species' }
  }

  const resolvedForm = form
  if (resolvedForm != null && !forms.includes(resolvedForm)) {
    notes.push('指定したすがたは未登録のため、確認済みスキルでは自動確定しません。原文と手動修正を優先します。')
    return { autoConfirm: false, candidates: [], notes, reason: 'ambiguous-form' }
  }
  if (resolvedForm == null && !forms.includes(null)) {
    notes.push('すがたが未入力のため、確認済みスキルでは自動確定しません。原文と手動修正を優先します。')
    return { autoConfirm: false, candidates: [], notes, reason: 'ambiguous-form' }
  }

  const confirmed = confirmedMainSkill(master, species, resolvedForm)
  if (confirmed == null) {
    notes.push('この種族・すがたのメインスキルは未確認のため、自動確定しません。原文と手動修正を優先します。')
    return { autoConfirm: false, candidates: [], notes, reason: 'unverified' }
  }

  if (isChangeableMainSkill(confirmed) || isChangeableMainSkill(ocrSkill)) {
    notes.push(
      `変更可能なスキル「${confirmed}」のため、自動確定しません。原文と手動修正を優先します。`,
    )
    return {
      autoConfirm: false,
      candidates: collectMainSkillCandidates(input.ocrRaw, input.ocrValue),
      notes,
      reason: 'changeable',
    }
  }

  const ocrCandidates = collectMainSkillCandidates(input.ocrRaw, input.ocrValue)
  const identifiedOcr = ocrSkill ? identifyMainSkill(ocrSkill) : null
  const identifiedKnown =
    identifiedOcr != null &&
    (MAIN_SKILLS.some((entry) => normalizeOcrText(entry) === normalizeOcrText(identifiedOcr)) ||
      MAIN_SKILL_MASTER.some((entry) => normalizeOcrText(entry) === normalizeOcrText(identifiedOcr)) ||
      skillsMatch(identifiedOcr, confirmed))

  if (identifiedKnown && identifiedOcr && !skillsMatch(identifiedOcr, confirmed)) {
    notes.push(
      `入力「${ocrSkill}」は確認済みスキル「${confirmed}」と矛盾するため、自動確定しません。原文と手動修正を優先します。`,
    )
    return { autoConfirm: false, candidates: ocrCandidates, notes, reason: 'conflict' }
  }

  const narrowed = ocrCandidates.filter((candidate) => skillsMatch(candidate, confirmed))
  if (ocrCandidates.length > 1 && narrowed.length !== 1 && identifiedOcr && !skillsMatch(identifiedOcr, confirmed)) {
    notes.push('同名スキルの候補が複数あるため、自動確定しません。原文と手動修正を優先します。')
    return { autoConfirm: false, candidates: ocrCandidates, notes, reason: 'ambiguous-candidates' }
  }

  notes.push(`確認済みスキル「${confirmed}」で候補を絞り込みました。確定前に原文を確認してください。`)
  if (confirmed.includes('(')) {
    notes.push('メインスキル名の括弧は半角のまま扱います。')
  }
  return {
    autoConfirm: false,
    candidates: [confirmed],
    notes,
    reason: 'narrowed',
  }
}
