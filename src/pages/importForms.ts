import { createEmptyDraft, displayName, displaySpecies, shortId } from '../domain/individual.ts'
import { blankToNull, numberToInput, parseOptionalNumber, textToInput } from '../domain/text.ts'
import type { Individual, IndividualDraft } from '../domain/types.ts'
import type { DetailExtraction, FieldStatus, PartyExtraction } from '../ocr/types.ts'

export type PartySlotForm = {
  occupancy: 'filled' | 'empty' | 'unread'
  displayName: string
  level: string
  action: 'create' | 'link' | 'empty'
  linkedId: string
  rawName: string | null
  nameStatus: FieldStatus
  rawLevel: string | null
  levelStatus: FieldStatus
}

export type DetailForm = {
  species: string
  form: string
  nickname: string
  level: string
  sp: string
  type: string
  specialty: string
  nature: string
  ingredientNames: [string, string, string]
  ingredientCounts: [string, string, string]
  ingredientCandidates: [string | null, string | null, string | null]
  mainSkill: string
  mainSkillLevel: string
  ocrMainSkillRaw: string | null
  ocrMainSkillValue: string | null
  subskills: string[]
  action: 'create' | 'link'
  linkedId: string
  notes: string[]
}

export function statusLabel(status: FieldStatus): string {
  if (status === 'corrected') {
    return '補正候補'
  }
  if (status === 'needs-review') {
    return '要確認'
  }
  if (status === 'unread') {
    return '未検出'
  }
  if (status === 'empty') {
    return '空き'
  }
  return '読取'
}

export function partyFormsFromExtraction(extraction: PartyExtraction): PartySlotForm[] {
  return extraction.slots.map((slot) => ({
    occupancy: slot.occupancy,
    displayName: slot.displayName.value ?? '',
    level: slot.level.value == null ? '' : String(slot.level.value),
    action: slot.occupancy === 'empty' ? 'empty' : 'create',
    linkedId: '',
    rawName: slot.displayName.raw,
    nameStatus: slot.displayName.status,
    rawLevel: slot.level.raw,
    levelStatus: slot.level.status,
  }))
}

export function detailFormFromExtraction(extraction: DetailExtraction): DetailForm {
  const notes: string[] = []
  if (extraction.nature.status === 'corrected' && extraction.nature.raw) {
    notes.push(`性格の読取「${extraction.nature.raw}」を「${extraction.nature.value}」の候補にしました。`)
  }
  extraction.subskills.forEach((slot, index) => {
    if (slot.status === 'corrected' && slot.raw) {
      notes.push(`サブスキル${index + 1}の読取「${slot.raw}」を「${slot.value}」の候補にしました。`)
    }
  })
  extraction.ingredients.forEach((slot, index) => {
    if (slot.candidate) {
      notes.push(`食材${index + 1}の候補は「${slot.candidate}」です。確定前に確認してください。`)
    } else {
      notes.push(`食材${index + 1}はアイコンのみのため、種類は手入力してください。`)
    }
  })
  if (extraction.speciesHint.value) {
    notes.push(
      `表示名が種族名と一致しています。ニックネームはそのまま残し、種族は必要なら手入力してください。`,
    )
  }

  return {
    species: '',
    form: '',
    nickname: extraction.nickname.value ?? '',
    level: extraction.level.value == null ? '' : String(extraction.level.value),
    sp: extraction.sp.value == null ? '' : String(extraction.sp.value),
    type: '',
    specialty: '',
    nature: extraction.nature.value ?? '',
    ingredientNames: ['', '', ''],
    ingredientCounts: [
      extraction.ingredients[0].count.value == null ? '' : String(extraction.ingredients[0].count.value),
      extraction.ingredients[1].count.value == null ? '' : String(extraction.ingredients[1].count.value),
      extraction.ingredients[2].count.value == null ? '' : String(extraction.ingredients[2].count.value),
    ],
    ingredientCandidates: [
      extraction.ingredients[0].candidate,
      extraction.ingredients[1].candidate,
      extraction.ingredients[2].candidate,
    ],
    mainSkill: extraction.mainSkill.value ?? '',
    mainSkillLevel: extraction.mainSkillLevel.value == null ? '' : String(extraction.mainSkillLevel.value),
    ocrMainSkillRaw: extraction.mainSkill.raw,
    ocrMainSkillValue: extraction.mainSkill.value,
    subskills: extraction.subskills.map((slot) => slot.value ?? ''),
    action: 'create',
    linkedId: '',
    notes,
  }
}

export function emptyDetailForm(): DetailForm {
  return {
    species: '',
    form: '',
    nickname: '',
    level: '',
    sp: '',
    type: '',
    specialty: '',
    nature: '',
    ingredientNames: ['', '', ''],
    ingredientCounts: ['', '', ''],
    ingredientCandidates: [null, null, null],
    mainSkill: '',
    mainSkillLevel: '',
    ocrMainSkillRaw: null,
    ocrMainSkillValue: null,
    subskills: ['', '', '', '', ''],
    action: 'create',
    linkedId: '',
    notes: ['読み取りに失敗したため、手入力で続けられます。'],
  }
}

export function emptyPartyForms(): PartySlotForm[] {
  return [0, 1, 2, 3, 4].map(() => ({
    occupancy: 'unread',
    displayName: '',
    level: '',
    action: 'create',
    linkedId: '',
    rawName: null,
    nameStatus: 'unread',
    rawLevel: null,
    levelStatus: 'unread',
  }))
}

export function toDraft(form: DetailForm): IndividualDraft {
  return {
    ...createEmptyDraft(),
    species: blankToNull(form.species),
    form: blankToNull(form.form),
    nickname: blankToNull(form.nickname),
    level: parseOptionalNumber(form.level),
    sp: parseOptionalNumber(form.sp),
    type: blankToNull(form.type),
    specialty: blankToNull(form.specialty),
    nature: blankToNull(form.nature),
    ingredients: [
      { name: blankToNull(form.ingredientNames[0]), count: parseOptionalNumber(form.ingredientCounts[0]) },
      { name: blankToNull(form.ingredientNames[1]), count: parseOptionalNumber(form.ingredientCounts[1]) },
      { name: blankToNull(form.ingredientNames[2]), count: parseOptionalNumber(form.ingredientCounts[2]) },
    ],
    mainSkill: blankToNull(form.mainSkill),
    mainSkillLevel: parseOptionalNumber(form.mainSkillLevel),
    subskills: createEmptyDraft().subskills.map((slot, index) => ({
      unlockLevel: slot.unlockLevel,
      name: blankToNull(form.subskills[index] ?? ''),
    })),
  }
}

export function similarIndividuals(individuals: Individual[], name: string, level: string): Individual[] {
  const normalized = name.trim()
  const parsedLevel = level.trim() === '' ? null : Number(level)
  return individuals.filter((individual) => {
    const names = [individual.nickname, individual.species].filter(Boolean)
    const nameMatch = normalized !== '' && names.includes(normalized)
    const levelMatch = parsedLevel != null && individual.level === parsedLevel
    return nameMatch || (normalized !== '' && levelMatch)
  })
}

export function individualOptionLabel(individual: Individual): string {
  return `${displayName(individual)} / ${displaySpecies(individual)} / ${shortId(individual.id)}`
}

function pickLinkedText(
  current: string,
  baseline: string,
  previousExisting: string | null | undefined,
  nextExisting: string | null | undefined,
): string {
  if (baseline.trim() !== '') {
    return current
  }
  if (current.trim() !== '' && current !== (previousExisting ?? '')) {
    return current
  }
  return textToInput(nextExisting ?? null)
}

export function applyLinkedIndividual(
  form: DetailForm,
  baseline: DetailForm,
  existing: Individual,
  previous: Individual | null,
): DetailForm {
  return {
    ...form,
    action: 'link',
    linkedId: existing.id,
    species: pickLinkedText(form.species, baseline.species, previous?.species, existing.species),
    form: pickLinkedText(form.form, baseline.form, previous?.form, existing.form),
    nickname: pickLinkedText(form.nickname, baseline.nickname, previous?.nickname, existing.nickname),
    level: pickLinkedText(form.level, baseline.level, numberToInput(previous?.level ?? null), numberToInput(existing.level)),
    sp: pickLinkedText(form.sp, baseline.sp, numberToInput(previous?.sp ?? null), numberToInput(existing.sp)),
    type: pickLinkedText(form.type, baseline.type, previous?.type, existing.type),
    specialty: pickLinkedText(form.specialty, baseline.specialty, previous?.specialty, existing.specialty),
    nature: pickLinkedText(form.nature, baseline.nature, previous?.nature, existing.nature),
    ingredientNames: form.ingredientNames.map((name, index) =>
      pickLinkedText(
        name,
        baseline.ingredientNames[index],
        previous?.ingredients[index]?.name,
        existing.ingredients[index]?.name,
      ),
    ) as DetailForm['ingredientNames'],
    ingredientCounts: form.ingredientCounts.map((count, index) =>
      pickLinkedText(
        count,
        baseline.ingredientCounts[index],
        numberToInput(previous?.ingredients[index]?.count ?? null),
        numberToInput(existing.ingredients[index]?.count ?? null),
      ),
    ) as DetailForm['ingredientCounts'],
    mainSkill: pickLinkedText(form.mainSkill, baseline.mainSkill, previous?.mainSkill, existing.mainSkill),
    mainSkillLevel: pickLinkedText(
      form.mainSkillLevel,
      baseline.mainSkillLevel,
      numberToInput(previous?.mainSkillLevel ?? null),
      numberToInput(existing.mainSkillLevel),
    ),
    subskills: form.subskills.map((name, index) =>
      pickLinkedText(name, baseline.subskills[index] ?? '', previous?.subskills[index]?.name, existing.subskills[index]?.name),
    ),
  }
}

function restoreLinkedText(current: string, baseline: string, previousExisting: string | null | undefined): string {
  if (baseline.trim() !== '') {
    return current
  }
  if (current === (previousExisting ?? '')) {
    return baseline
  }
  return current
}

export function clearLinkedAutofill(form: DetailForm, baseline: DetailForm, previous: Individual | null): DetailForm {
  if (!previous) {
    return { ...form, linkedId: '' }
  }

  return {
    ...form,
    linkedId: '',
    species: restoreLinkedText(form.species, baseline.species, previous.species),
    form: restoreLinkedText(form.form, baseline.form, previous.form),
    nickname: restoreLinkedText(form.nickname, baseline.nickname, previous.nickname),
    level: restoreLinkedText(form.level, baseline.level, numberToInput(previous.level)),
    sp: restoreLinkedText(form.sp, baseline.sp, numberToInput(previous.sp)),
    type: restoreLinkedText(form.type, baseline.type, previous.type),
    specialty: restoreLinkedText(form.specialty, baseline.specialty, previous.specialty),
    nature: restoreLinkedText(form.nature, baseline.nature, previous.nature),
    ingredientNames: form.ingredientNames.map((name, index) =>
      restoreLinkedText(name, baseline.ingredientNames[index], previous.ingredients[index]?.name),
    ) as DetailForm['ingredientNames'],
    ingredientCounts: form.ingredientCounts.map((count, index) =>
      restoreLinkedText(count, baseline.ingredientCounts[index], numberToInput(previous.ingredients[index]?.count ?? null)),
    ) as DetailForm['ingredientCounts'],
    mainSkill: restoreLinkedText(form.mainSkill, baseline.mainSkill, previous.mainSkill),
    mainSkillLevel: restoreLinkedText(
      form.mainSkillLevel,
      baseline.mainSkillLevel,
      numberToInput(previous.mainSkillLevel),
    ),
    subskills: form.subskills.map((name, index) =>
      restoreLinkedText(name, baseline.subskills[index] ?? '', previous.subskills[index]?.name),
    ),
  }
}

export function mergeLinkedDraft(existing: Individual, draft: IndividualDraft): IndividualDraft {
  return {
    species: draft.species ?? existing.species,
    form: draft.form ?? existing.form,
    nickname: draft.nickname ?? existing.nickname,
    level: draft.level ?? existing.level,
    sp: draft.sp ?? existing.sp,
    type: draft.type ?? existing.type,
    specialty: draft.specialty ?? existing.specialty,
    nature: draft.nature ?? existing.nature,
    ingredients: [
      {
        name: draft.ingredients[0].name ?? existing.ingredients[0].name,
        count: draft.ingredients[0].count ?? existing.ingredients[0].count,
      },
      {
        name: draft.ingredients[1].name ?? existing.ingredients[1].name,
        count: draft.ingredients[1].count ?? existing.ingredients[1].count,
      },
      {
        name: draft.ingredients[2].name ?? existing.ingredients[2].name,
        count: draft.ingredients[2].count ?? existing.ingredients[2].count,
      },
    ],
    mainSkill: draft.mainSkill ?? existing.mainSkill,
    mainSkillLevel: draft.mainSkillLevel ?? existing.mainSkillLevel,
    subskills: existing.subskills.map((slot, index) => ({
      unlockLevel: slot.unlockLevel,
      name: draft.subskills[index]?.name ?? slot.name,
    })),
  }
}
