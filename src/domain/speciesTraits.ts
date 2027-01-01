import {
  findIngredientCount, findMasterPokemon, publishedMasterCatalog, type MasterIngredientCandidate, type MasterIngredientSlot,
} from '../data/masterCatalog.ts'
import { isChangeableMainSkill } from '../ocr/matchMainSkill.ts'
import { blankToNull, numberToInput, parseOptionalNumber } from './text.ts'
import type { Individual, IndividualDraft } from './types.ts'

const formsBySpecies = new Map<string, string[]>()
for (const { species, form } of publishedMasterCatalog.pokemonById.values()) {
  if (form) formsBySpecies.set(species, [...formsBySpecies.get(species) ?? [], form])
}

type IngredientInputs = [string | null, string | null, string | null]

export type SpeciesFields = {
  species: string
  form: string
  // 未編集なら自動入力し、手で消した空文字はそのまま使う。
  type?: string
  specialty?: string
  mainSkill?: string
  // null は未読・未入力。空文字は明示的な削除。
  ingredientNames: IngredientInputs
  ingredientCounts: IngredientInputs
  // 自動入力できる画像候補。保留中の枠は一意のマスター値でも埋めない。
  holdIngredients?: readonly boolean[]
  ingredientCandidates?: readonly (readonly string[])[]
  // 見切れた初期枠について独立した種族推定で一致した組。観測値には戻さない。
  firstIngredientFromSpecies?: MasterIngredientCandidate | null
}

export function changeSpecies(fields: SpeciesFields, species: string) {
  return { species, form: species.trim() === fields.species.trim() ? fields.form : '' }
}

// A/B/C はその食材が初めて候補になる枠。2枠目が A でも、Lv.60 専用の食材は C。
export function resolveIngredientPattern(slots: MasterIngredientSlot[] | undefined, names: readonly (string | null)[]) {
  if (!slots || slots.some((slot) => slot.customizable)) return null
  return slots.map((slot, index) => {
    const matches = (s: MasterIngredientSlot) => s.candidates.some(({ name }) => name === names[index])
    return matches(slot) ? 'ABC'[slots.findIndex(matches)] : '?'
  }).join('')
}

function ingredientPattern(slots: MasterIngredientSlot[] | undefined, names: readonly (string | null)[]) {
  const pattern = resolveIngredientPattern(slots, names)
  return pattern === '???' ? null : pattern
}

export function savedIngredientPattern({ species, form, ingredients }: Individual) {
  const master = findMasterPokemon(publishedMasterCatalog, species, form)
  return ingredientPattern(master?.ingredientSlots, ingredients.map((slot) => slot.name))
}

export function resolveSpeciesTraits(fields: SpeciesFields, existing?: Individual) {
  const species = blankToNull(fields.species)
  const form = blankToNull(fields.form)
  const master = findMasterPokemon(publishedMasterCatalog, species, form)
  // 種族が未記入の個体に残っている入力も優先し、別のすがたの値は引き継がない。
  const useSaved = existing && ((!existing.species && !existing.form) ||
    (existing.species === species && existing.form === form))
  const saved = useSaved ? existing : undefined
  const fixedSkill = master?.mainSkill && !isChangeableMainSkill(master.mainSkill) ? master.mainSkill : ''
  function ingredientAt(index: number) {
    const slot = master?.ingredientSlots[index]
    const inputName = fields.ingredientNames[index]
    const previous = saved?.ingredients[index]
    const storedCount = previous?.name === blankToNull(inputName) ? previous.count : null
    const count = fields.ingredientCounts[index] ?? storedCount?.toString() ?? null
    // 画像から補った個数を、同じ画像の絞り込みに使わない。
    const digits = count?.trim()
    const matching = slot?.candidates.filter((item) =>
      !digits || (/^[1-9]\d*$/.test(digits) && item.count === Number(digits))) ?? []
    const imageCandidate = fields.ingredientCandidates?.[index]?.find((name) =>
      !slot || matching.some((item) => item.name === name)) ?? null
    // 個数を手で消した場合は枠内の画像候補だけを使い、マスターから補い直さない。
    const unique = !fields.holdIngredients?.[index] && !slot?.customizable && matching.length === 1 && (count === null || digits)
      ? matching[0] : null
    const pair = index === 0 ? fields.firstIngredientFromSpecies : null
    const inferred = pair && (inputName === null || (inputName === pair.name && count === null)) &&
      (count === null || digits === String(pair.count)) ? pair : null
    const name = inputName ?? inferred?.name ?? imageCandidate ?? unique?.name ?? ''
    return {
      name,
      count: count ?? numberToInput(inferred?.count ?? findIngredientCount(master, index, blankToNull(name))),
      fromSpecies: !!inferred,
      imageCandidate,
      matching,
      filledPair: inputName === null && imageCandidate === null && count === null && unique !== null,
    }
  }
  const ingredients = [ingredientAt(0), ingredientAt(1), ingredientAt(2)]
  const ingredientNames = ingredients.map((slot) => slot.name) as [string, string, string]
  return {
    formOptions: formsBySpecies.get(species ?? '') ?? [],
    hasRegularForm: !!findMasterPokemon(publishedMasterCatalog, species, null),
    type: fields.type ?? saved?.type ?? master?.type ?? '',
    specialty: fields.specialty ?? saved?.specialty ?? master?.specialty ?? '',
    mainSkill: fields.mainSkill ?? saved?.mainSkill ?? fixedSkill,
    ingredientNames,
    ingredientPattern: ingredientPattern(master?.ingredientSlots, ingredientNames),
    ingredientCounts: ingredients.map((slot) => slot.count) as [string, string, string],
    ingredientSlots: ingredients,
  }
}

export function ingredientsForDraft(fields: SpeciesFields): IndividualDraft['ingredients'] {
  const ingredient = (index: number) => ({
    name: blankToNull(fields.ingredientNames[index]),
    count: parseOptionalNumber(fields.ingredientCounts[index] ?? ''),
  })
  return [ingredient(0), ingredient(1), ingredient(2)]
}
