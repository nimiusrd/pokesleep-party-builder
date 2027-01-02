import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useDeferAppUpdate } from '../components/AppLayout.tsx'
import { EvaluationActions } from '../components/EvaluationActions.tsx'
import { IndividualForm } from '../components/IndividualForm.tsx'
import { IndividualRating } from '../components/IndividualRating.tsx'
import { TrainingPreview } from '../components/TrainingPreview.tsx'
import { evaluateTrainingPreview, INGREDIENT_UNLOCK_LEVELS } from '../domain/evaluation.ts'
import { rankEvaluated } from '../domain/rankEvaluation.ts'
import { useEvaluation } from '../evaluation/EvaluationContext.tsx'
import { TrainingComparison } from './ComparePage.tsx'
import { displayName, displaySpecies, shortId } from '../domain/individual.ts'
import { INGREDIENT_COUNTS, MAIN_SKILL_OPTIONS, MEW_OPTIONS } from '../domain/individualOptions.ts'
import { parseIndividualInput, type IndividualInput } from '../domain/individualInput.ts'
import { resolveSpeciesTraits } from '../domain/speciesTraits.ts'
import { blankToNull, numberToInput, textToInput } from '../domain/text.ts'
import { SUBSKILL_UNLOCK_LEVELS, type Individual, type IndividualDraft } from '../domain/types.ts'
import { Icon } from '../components/Icon.tsx'
import { IndividualFields } from '../components/IndividualFields.tsx'
import { OcrSuggestion } from '../components/OcrSuggestion.tsx'
import { SearchSelect } from '../components/SearchSelect.tsx'
import { ScreenshotGuide, ScreenshotInput } from '../components/ScreenshotInput.tsx'
import { SpeciesSuggestions } from '../components/SpeciesSuggestions.tsx'
import { INGREDIENTS, NATURES, SUBSKILLS } from '../ocr/dictionaries.ts'
import {
  leadingSpecies, selectedSpecies, speciesToPrefill, suggestSpeciesForms, trainingCandidateIds,
  type SpeciesEvidence, type SuggestionPurpose,
} from '../ocr/suggestSpecies.ts'
import { inferClippedFirstIngredient, reviewIngredient, topClipRatio } from '../ocr/ingredientReview.ts'
import { suggestIngredients } from '../ocr/ingredientDictionary.ts'
import { rememberIngredientFeature } from '../ocr/featureStore.ts'
import { OcrModuleLoadError, resetOcrEngine } from '../ocr/engine.ts'
import { recognizeScreenshot, type RecognitionOutput } from '../ocr/pipeline.ts'
import { matchMainSkillAgainstMaster } from '../ocr/matchMainSkill.ts'
import { reviewIfLowScore } from '../ocr/fields.ts'
import { estimateBerryCount, inferSpecialty } from '../ocr/specialty.ts'
import { inventoryAfterSkills, RIBBON_BONUSES, type InventoryObservation } from '../ocr/inventory.ts'
import type { DetailExtraction, FieldStatus, IngredientDraft, IngredientRanking, IngredientScores } from '../ocr/types.ts'
import { useStorage } from '../storage/StorageContext.tsx'
import { checkForAppUpdate } from '../pwa/register.ts'
import { readClipboardScreenshot, takeSharedScreenshot } from '../pwa/screenshots.ts'

type ProcessState = 'idle' | 'running' | 'review' | 'error'

type ScreenshotBatch = {
  total: number
  remaining: File[]
  savedCount: number
}

type DetailForm = IndividualInput & {
  speciesChoice?: 'manual' | 'suggestion'
  previewTargetId?: string
  suggestionPurpose: SuggestionPurpose
  observedInventory: string
  ribbonBonus: number | null
  ribbon?: DetailExtraction['ribbon']
  trustedLevel: boolean
  trustedSubskills: boolean[]
  berry?: DetailExtraction['berry']
  ignoreBerryType: boolean
  // null は未読、空文字は手動での解除。推定個数は観測値に戻さない。
  berryCount: string | null
  rawBerryCount?: string | null
  trustedCounts: boolean[]
  subskillLocks?: DetailExtraction['subskillLocks']
  ingredientImages: (IngredientRanking | null)[]
  ingredientObservations: Pick<IngredientDraft, 'state' | 'clipped'>[]
  ingredientSources: Array<'unconfirmed' | 'manual' | 'master' | 'linked'>
  // 採用した画像候補も手動確認済み。取り消せる枠だけを選んだ順に記録する。
  ingredientSuggestionOrder: number[]
  rawName: string | null
  acceptedSkillFor?: string
  ocrMainSkillRaw: string | null
  ocrMainSkillValue: string | null
  action: 'create' | 'link'
  linkedId: string
  notes: string[]
}

function ingredientSlotLabel(index: number) {
  return index === 0 ? '初期' : `Lv.${INGREDIENT_UNLOCK_LEVELS[index]}`
}

function knownScores(scores: IngredientScores): IngredientScores {
  const candidates = scores.candidates.filter(({ name }) => INGREDIENTS.some((item) => item === name))
  const firstExcluded = !!scores.firstExcluded || candidates[0] !== scores.candidates[0]
  return { candidates, firstExcluded, margin: scores.margin }
}

function knownImage(image?: IngredientRanking | null): IngredientRanking | null {
  if (!image) return null
  const scores = knownScores(image)
  const baseline = image.baseline && knownScores(image.baseline)
  return { ...image, ...scores, baseline, accepted: image.accepted && !scores.firstExcluded }
}

function detailFormFromExtraction(extraction: DetailExtraction): DetailForm {
  const notes: string[] = []
  function knownValue(label: string, value: string | null, options: readonly string[]) {
    if (!value || options.includes(value)) return value
    notes.push(`${label}の読取「${value}」は候補にありません。必要に応じて選択してください。`)
    return null
  }
  const fields: Array<[string, { status: FieldStatus }]> = [
    ['SP', extraction.sp], ['Lv', extraction.level], ['表示名', extraction.nickname],
  ]
  extraction.ingredients.forEach((slot, i) => fields.push([`食材${i + 1}の個数`, slot.count]))
  fields.push(['最大所持数', extraction.observedInventory],
    ['メインスキル', extraction.mainSkill], ['メインスキルLv', extraction.mainSkillLevel])
  extraction.subskills.forEach((slot, i) => fields.push([`Lv.${SUBSKILL_UNLOCK_LEVELS[i]}のサブスキル`, slot]))
  fields.push(['性格', extraction.nature])
  const review = fields.filter(([, field]) => field.status === 'needs-review' || field.status === 'unread')
  if (review.length) {
    notes.push(`読み取り時に要確認の項目　${review.map(([label]) => label).join('、')}`)
  }
  if (extraction.nature.status === 'corrected' && extraction.nature.raw) {
    notes.push(`性格の読取「${extraction.nature.raw}」を「${extraction.nature.value}」の候補にしました。`)
  }
  extraction.subskills.forEach((slot, index) => {
    if (slot.status === 'corrected' && slot.raw) {
      notes.push(`サブスキル${index + 1}の読取「${slot.raw}」を「${slot.value}」の候補にしました。`)
    }
  })
  const counts = extraction.ingredients.map(({ count }, i) =>
    knownValue(`食材${i + 1}の個数`, count.value?.toString() ?? null, INGREDIENT_COUNTS))
  return {
    species: '',
    form: '',
    suggestionPurpose: 'none',
    nickname: extraction.nickname.value ?? '',
    rawName: extraction.nickname.raw,
    berry: extraction.berry,
    ignoreBerryType: false,
    rawBerryCount: extraction.berryCount?.raw,
    berryCount: extraction.berryCount?.status === 'ok' ? extraction.berryCount.value?.toString() ?? null : null,
    trustedCounts: extraction.ingredients.map((slot) => slot.count.status === 'ok'),
    subskillLocks: extraction.subskillLocks,
    ingredientSources: ['unconfirmed', 'unconfirmed', 'unconfirmed'],
    ingredientSuggestionOrder: [],
    level: extraction.level.value == null ? '' : String(extraction.level.value),
    observedInventory: extraction.observedInventory.status === 'ok' ? numberToInput(extraction.observedInventory.value) : '',
    ribbon: extraction.ribbon,
    ribbonBonus: extraction.ribbon?.bonus ?? null,
    trustedLevel: extraction.level.status === 'ok',
    trustedSubskills: extraction.subskills.map((slot) =>
      (slot.status === 'ok' || slot.status === 'corrected') && reviewIfLowScore(slot.score, 'ok') === 'ok'),
    sp: extraction.sp.value == null ? '' : String(extraction.sp.value),
    nature: knownValue('性格', extraction.nature.value, NATURES) ?? '',
    ingredientNames: [null, null, null],
    ingredientCounts: [counts[0], counts[1], counts[2]],
    ingredientImages: extraction.ingredients.map((slot) => knownImage(slot.image)),
    ingredientObservations: extraction.ingredients.map(({ state, clipped }) => ({ state, clipped })),
    mainSkillLevel: extraction.mainSkillLevel.value == null ? '' : String(extraction.mainSkillLevel.value),
    ocrMainSkillRaw: extraction.mainSkill.raw,
    ocrMainSkillValue: knownValue('メインスキル', extraction.mainSkill.value, [...MAIN_SKILL_OPTIONS, ...MEW_OPTIONS]),
    subskills: extraction.subskills.map((slot, index) =>
      knownValue(`Lv.${SUBSKILL_UNLOCK_LEVELS[index]}のサブスキル`, slot.value, SUBSKILLS) ?? ''),
    action: 'create',
    linkedId: '',
    notes,
  }
}

function emptyDetailForm(): DetailForm {
  return {
    species: '',
    form: '',
    suggestionPurpose: 'none',
    nickname: '',
    rawName: null,
    ignoreBerryType: false,
    berryCount: null,
    trustedCounts: [false, false, false],
    ingredientSources: ['unconfirmed', 'unconfirmed', 'unconfirmed'],
    ingredientSuggestionOrder: [],
    level: '',
    observedInventory: '',
    ribbonBonus: null,
    trustedLevel: false,
    trustedSubskills: SUBSKILL_UNLOCK_LEVELS.map(() => false),
    sp: '',
    nature: '',
    ingredientNames: [null, null, null],
    ingredientCounts: [null, null, null],
    ingredientImages: [null, null, null],
    ingredientObservations: [],
    mainSkillLevel: '',
    ocrMainSkillRaw: null,
    ocrMainSkillValue: null,
    subskills: ['', '', '', '', ''],
    action: 'create',
    linkedId: '',
    notes: ['読み取りに失敗したため、手入力で続けられます。'],
  }
}

function observedSkills(form: DetailForm) {
  return {
    level: form.trustedLevel && /^\d+$/.test(form.level.trim()) ? Number(form.level) : null,
    subskills: form.subskills.map((value, index) => form.trustedSubskills[index] ? value : null),
  }
}

function inventoryEvidence(form: DetailForm): InventoryObservation | undefined {
  const observed = form.observedInventory.normalize('NFKC').trim()
  if (!observed) return undefined
  // 既存個体から補完した値は撮影時の観測に使わない。
  return {
    observedInventory: /^[1-9]\d*$/.test(observed) ? Number(observed) : null,
    ...observedSkills(form),
    locks: form.subskillLocks,
    ribbonBonus: form.ribbonBonus,
  }
}

function observedCount(value: string | null) {
  const text = value?.normalize('NFKC').trim()
  return text && /^\d+$/.test(text) ? Number(text) : null
}

function speciesEvidence(form: DetailForm): SpeciesEvidence {
  const inferred = inferSpecialty({
    ...observedSkills(form), locks: form.subskillLocks,
    displayed: observedCount(form.berryCount),
    first: form.trustedCounts[0] ? observedCount(form.ingredientCounts[0]) : null,
  })
  return {
    inventory: inventoryEvidence(form),
    displayName: form.nickname,
    // マスターから補ったスキル・タイプ・得意は種族推定の根拠にしない。
    mainSkill: form.mainSkill ?? form.ocrMainSkillValue ?? '',
    type: form.type ?? '',
    berryType: form.type === undefined && !form.ignoreBerryType ? form.berry?.type : null,
    specialty: form.specialty ?? '',
    inferredSpecialty: form.specialty === undefined ? inferred : undefined,
    ingredients: form.ingredientCounts.map((count, i) => ({
      // 選択中の種族で絞り込む前の画像候補を使い、推定結果を根拠に戻さない。
      name: form.ingredientSources[i] === 'manual' ? form.ingredientNames[i] : null,
      image: form.ingredientSources[i] === 'manual' ? undefined : form.ingredientImages[i] ?? undefined,
      count: i === 0 ? inferred.food : form.trustedCounts[i] && count && /^[1-9]\d?$/.test(count.trim()) ? Number(count) : null,
    })),
  }
}

// 手入力と元の画像から始めて、採用した候補を順に加える（最大3枠）。
// 最初に補えた値を使うことで、別の候補を採用・取り消ししても自動入力を失わない。
function autofillEvidence(form: DetailForm) {
  if (!form.ingredientSuggestionOrder.length) return [speciesEvidence(form)]
  const ingredientSources = form.ingredientSources.map((source, i) =>
    form.ingredientSuggestionOrder.includes(i) ? 'unconfirmed' : source)
  const stages = [speciesEvidence({ ...form, ingredientSources })]
  for (const index of form.ingredientSuggestionOrder) {
    ingredientSources[index] = 'manual'
    stages.push(speciesEvidence({ ...form, ingredientSources }))
  }
  return stages
}

function hasUncertainImage(form: DetailForm) {
  return form.ingredientImages.some((image) => image && (image.baseline ?? image).candidates.length && !image.accepted)
}

function prefillSpecies(form: DetailForm): DetailForm {
  const uncertain = hasUncertainImage(form)
  for (const evidence of autofillEvidence(form)) {
    const first = speciesToPrefill(suggestSpeciesForms(evidence), uncertain)
    if (first) return { ...form, species: first.species, form: first.form ?? '' }
  }
  return { ...form, species: '', form: '' }
}

function refreshSuggestion(form: DetailForm): DetailForm {
  return form.speciesChoice || form.linkedId ? form : prefillSpecies(form)
}

function speciesFields(form: DetailForm, baseline: DetailForm, linked?: Individual | null) {
  // 通常のすがたは空欄。種族とすがたは必ず同じ入力元から引き継ぐ。
  if (form.speciesChoice) return { species: form.species, form: form.form }
  if (linked?.species || linked?.form) return { species: linked.species ?? '', form: linked.form ?? '' }
  return { species: baseline.species, form: baseline.form }
}

function similarIndividuals(individuals: Individual[], name: string, level: string): Individual[] {
  const normalized = name.trim()
  const parsedLevel = level.trim() === '' ? null : Number(level)
  return individuals.filter((individual) => {
    const names = [individual.nickname, individual.species].filter(Boolean)
    const nameMatch = normalized !== '' && names.includes(normalized)
    const levelMatch = parsedLevel != null && individual.level === parsedLevel
    return nameMatch || (normalized !== '' && levelMatch)
  })
}

function individualOptionLabel(individual: Individual): string {
  return `${displayName(individual)} / ${displaySpecies(individual)} / ${shortId(individual.id)}`
}

function IndividualSelectOptions({
  individuals,
  matches,
}: {
  individuals: Individual[]
  matches: Individual[]
}) {
  const matchIds = new Set(matches.map((individual) => individual.id))
  const others = individuals.filter((individual) => !matchIds.has(individual.id))

  if (matches.length === 0) {
    return (
      <>
        {individuals.map((individual) => (
          <option key={individual.id} value={individual.id}>
            {individualOptionLabel(individual)}
          </option>
        ))}
      </>
    )
  }

  return (
    <>
      <optgroup label="候補">
        {matches.map((individual) => (
          <option key={individual.id} value={individual.id}>
            {individualOptionLabel(individual)}
          </option>
        ))}
      </optgroup>
      {others.length > 0 ? (
        <optgroup label="すべての個体">
          {others.map((individual) => (
            <option key={individual.id} value={individual.id}>
              {individualOptionLabel(individual)}
            </option>
          ))}
        </optgroup>
      ) : null}
    </>
  )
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

function applyLinkedIndividual(
  form: DetailForm,
  baseline: DetailForm,
  existing: Individual,
  previous: Individual | null,
): DetailForm {
  return {
    ...form,
    action: 'link',
    previewTargetId: undefined,
    linkedId: existing.id,
    // OCRでは判定しない。紐付け前の明示的な使用記録だけを持ち越す。
    mintUsed: !previous && form.mintUsed ? true : undefined,
    ...speciesFields(form, baseline, existing),
    nickname: pickLinkedText(form.nickname, baseline.nickname, previous?.nickname, existing.nickname),
    level: form.trustedLevel ? form.level
      : pickLinkedText(form.level, baseline.level, numberToInput(previous?.level ?? null), numberToInput(existing.level)),
    sp: pickLinkedText(form.sp, baseline.sp, numberToInput(previous?.sp ?? null), numberToInput(existing.sp)),
    nature: pickLinkedText(form.nature, baseline.nature, previous?.nature, existing.nature),
    ingredientSources: form.ingredientSources.map((source, i) =>
      source === 'manual' || source === 'master' ? source : existing.ingredients[i].name ? 'linked' : 'unconfirmed'),
    ingredientNames: form.ingredientNames.map((name, index) =>
      form.ingredientSources[index] === 'manual' || form.ingredientSources[index] === 'master'
        ? name : existing.ingredients[index].name,
    ) as DetailForm['ingredientNames'],
    mainSkillLevel: pickLinkedText(
      form.mainSkillLevel,
      baseline.mainSkillLevel,
      numberToInput(previous?.mainSkillLevel ?? null),
      numberToInput(existing.mainSkillLevel),
    ),
    subskills: form.subskills.map((name, index) => form.trustedSubskills[index] ? name
      : pickLinkedText(name, baseline.subskills[index] ?? '', previous?.subskills[index]?.name, existing.subskills[index]?.name),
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

function clearLinkedAutofill(form: DetailForm, baseline: DetailForm, previous: Individual | null): DetailForm {
  if (!previous) {
    return { ...form, linkedId: '' }
  }

  return {
    ...form,
    linkedId: '',
    previewTargetId: undefined,
    mintUsed: undefined,
    ...speciesFields(form, baseline),
    nickname: restoreLinkedText(form.nickname, baseline.nickname, previous.nickname),
    level: form.trustedLevel ? form.level : restoreLinkedText(form.level, baseline.level, numberToInput(previous.level)),
    sp: restoreLinkedText(form.sp, baseline.sp, numberToInput(previous.sp)),
    nature: restoreLinkedText(form.nature, baseline.nature, previous.nature),
    ingredientSources: form.ingredientSources.map((source) => source === 'linked' ? 'unconfirmed' : source),
    ingredientNames: form.ingredientNames.map((name, index) =>
      form.ingredientSources[index] === 'linked' ? null : name,
    ) as DetailForm['ingredientNames'],
    mainSkillLevel: restoreLinkedText(
      form.mainSkillLevel,
      baseline.mainSkillLevel,
      numberToInput(previous.mainSkillLevel),
    ),
    subskills: form.subskills.map((name, index) => form.trustedSubskills[index] ? name
      : restoreLinkedText(name, baseline.subskills[index] ?? '', previous.subskills[index]?.name),
    ),
  }
}

function mergeLinkedDraft(existing: Individual, draft: IndividualDraft, input: DetailForm): IndividualDraft {
  const species = draft.species ?? existing.species
  // 明示的に選んだ通常のすがたは null。既存の地方のすがたで補わない。
  const form = input.speciesChoice && draft.species ? draft.form : draft.form ?? existing.form
  const sameSpeciesForm = species === existing.species && form === existing.form
  function ingredient(index: number) {
    const previous = existing.ingredients[index]
    const next = draft.ingredients[index]
    const name = next.name ?? previous.name
    const keepCount = input.ingredientCounts[index] === null && sameSpeciesForm && name === previous.name
    return { name, count: next.count ?? (keepCount ? previous.count : null) }
  }
  return {
    species,
    form,
    nickname: draft.nickname ?? existing.nickname,
    level: draft.level ?? existing.level,
    sp: draft.sp ?? existing.sp,
    type: draft.type ?? (sameSpeciesForm ? existing.type : null),
    specialty: draft.specialty ?? (sameSpeciesForm ? existing.specialty : null),
    nature: draft.nature ?? existing.nature,
    mintUsed: draft.mintUsed ?? existing.mintUsed,
    ingredients: [ingredient(0), ingredient(1), ingredient(2)],
    mainSkill: draft.mainSkill ?? (sameSpeciesForm ? existing.mainSkill : null),
    mainSkillLevel: draft.mainSkillLevel ?? existing.mainSkillLevel,
    subskills: existing.subskills.map((slot, index) => ({
      unlockLevel: slot.unlockLevel,
      name: draft.subskills[index]?.name ?? slot.name,
    })),
  }
}

export function ImportPage({ allowLocalFeatures }: { allowLocalFeatures: boolean }) {
  const storage = useStorage()
  const { settings } = useEvaluation()
  const navigate = useNavigate()
  const { hash, pathname, search } = useLocation()
  const heading = useRef<HTMLHeadingElement>(null)
  const reviewNotes = useRef<HTMLDetailsElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const generationRef = useRef(0)
  const fileRef = useRef<File | null>(null)
  const savingRef = useRef(false)
  const detailBaselineRef = useRef<DetailForm | null>(null)
  const lastLinkedRef = useRef<Individual | null>(null)
  const [fileName, setFileName] = useState('')
  const [batch, setBatch] = useState<ScreenshotBatch | null>(null)
  const [manualKey, setManualKey] = useState(0)
  const [receiving, setReceiving] = useState(false)
  const [sourceError, setSourceError] = useState('')
  const [state, setState] = useState<ProcessState>('idle')
  const [message, setMessage] = useState('')
  const [saved, setSaved] = useState<{
    individual: Individual
    candidates: string[]
    previewTargetId?: string
  } | null>(null)
  const [individuals, setIndividuals] = useState<Individual[]>([])
  const [detailForm, setDetailForm] = useState<DetailForm | null>(null)
  const [speciesLimit, setSpeciesLimit] = useState(3)
  const [features, setFeatures] = useState<RecognitionOutput['features']>([])
  const [dictionaryError, setDictionaryError] = useState<string | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [meta, setMeta] = useState<Pick<RecognitionOutput, 'backend' | 'elapsedMs' | 'width' | 'height'> | null>(
    null,
  )

  // 共有キーは受け取り時に消える。連続評価中は残りの画像も再読み込みで復元できない。
  const hasShare = hash.startsWith('#share=')
  useDeferAppUpdate(hasShare || receiving || state !== 'idle' || saving)

  useEffect(() => () => {
    abortRef.current?.abort()
    void resetOcrEngine()
    generationRef.current += 1
    fileRef.current = null
  }, [])

  function focusHeading() {
    heading.current?.focus({ preventScroll: true })
    heading.current?.scrollIntoView?.({ block: 'nearest' })
  }

  useEffect(() => {
    focusHeading()
    void storage.listIndividuals().then(setIndividuals).catch(() => {
      setIndividuals([])
    })
  }, [storage])

  async function receiveScreenshot(source: Promise<File>) {
    const generation = generationRef.current
    setReceiving(true)
    setSourceError('')
    try {
      const file = await source
      if (generation === generationRef.current) startScreenshots([file])
    } catch (error) {
      if (generation === generationRef.current) {
        setSourceError(error instanceof Error ? error.message : '画像を受け取れませんでした。')
      }
    } finally {
      setReceiving(false)
    }
  }

  const openShare = useEffectEvent((id: string) => {
    void navigate({ pathname, search }, { replace: true })
    void receiveScreenshot(takeSharedScreenshot(id))
  })

  useEffect(() => {
    if (!hasShare) return
    // StrictMode の初回再マウント後に一度だけ共有画像を受け取る。
    let active = true
    queueMicrotask(() => {
      if (active) openShare(hash.slice('#share='.length))
    })
    return () => { active = false }
  }, [hasShare, hash])

  async function refreshIndividualsAfterSave() {
    try {
      setIndividuals(await storage.listIndividuals())
    } catch {
      // 書き込みは完了済み。再読込の失敗で保存済みフォームを残さない。
    }
  }

  function startScreenshots([first, ...remaining]: File[]) {
    if (!first || savingRef.current) return
    void processFile(first, remaining.length ? { total: remaining.length + 1, remaining, savedCount: 0 } : null)
  }

  function resetImport(file: File | null = null, batch: ScreenshotBatch | null = null) {
    focusHeading()
    abortRef.current?.abort()
    abortRef.current = null
    generationRef.current += 1
    fileRef.current = file
    setBatch(batch)
    setSourceError('')
    setFileName(file?.name ?? '')
    setSaved(null)
    setState(file ? 'running' : 'idle')
    setSaveError(null)
    setDetailForm(null)
    setSpeciesLimit(3)
    detailBaselineRef.current = null
    lastLinkedRef.current = null
    setFeatures([])
    setRetrying(false)
    setDictionaryError(null)
    setMeta(null)
  }

  async function processFile(file: File, batch: ScreenshotBatch | null) {
    resetImport(file, batch)
    const controller = new AbortController()
    abortRef.current = controller
    const generation = generationRef.current
    setMessage('端末内で読み取っています…')

    try {
      const result = await recognizeScreenshot(file, { signal: controller.signal, allowLocalFeatures })
      if (generation !== generationRef.current) {
        return
      }
      setMeta({
        backend: result.backend,
        elapsedMs: result.elapsedMs,
        width: result.width,
        height: result.height,
      })
      fileRef.current = null
      setFeatures(result.features)
      setDictionaryError(result.dictionaryError)
      const nextForm = prefillSpecies(detailFormFromExtraction(result.detail))
      detailBaselineRef.current = nextForm
      setDetailForm(nextForm)
      setState('review')
      setMessage('読み取り結果は下の入力欄で修正できます。')
    } catch (error) {
      if (generation !== generationRef.current) {
        return
      }
      if (error instanceof DOMException && error.name === 'AbortError') {
        resetImport()
        setMessage('読み取りを中止しました。')
        return
      }
      setState('error')
      void resetOcrEngine()
      setFeatures([])
      if (error instanceof OcrModuleLoadError) {
        if (navigator.onLine === false) {
          setMessage(`${error.message}インターネットに接続して「再試行」を押してください。手入力でも続けられます。`)
          return
        }
        void checkForAppUpdate()
        const cancel = batch ? '連続評価を中止' : 'キャンセル'
        setMessage(
          `${error.message}通信状況を確認して「再試行」を押してください。` +
          `失敗が続く場合は「${cancel}」を押し、未保存の入力を保存してください。` +
          '右上に「更新あり」があればアプリを更新し、なければ画面を再読み込みして、スクショを選び直してください。',
        )
        return
      }
      setMessage(
        error instanceof Error
          ? `${error.message} 手入力で続けることもできます。`
          : '読み取りに失敗しました。手入力で続けられます。',
      )
    }
  }

  function onCancel() {
    if (state === 'running') void resetOcrEngine()
    resetImport()
    setMessage(batch ? '連続評価を中止しました。保存済みの個体は手持ちに残ります。'
      : '取り込みをキャンセルしました。保存データは変更していません。')
  }

  function finishEvaluation(result?: Individual) {
    if (hash) void navigate({ pathname, search }, { replace: true })
    const savedCount = (batch?.savedCount ?? 0) + (result ? 1 : 0)
    if (batch?.remaining.length) {
      const [next, ...remaining] = batch.remaining
      void processFile(next, { ...batch, remaining, savedCount })
      return
    }

    // キャンセル時だけ取り込み前の手入力に戻し、次の評価は空欄から始める。
    setManualKey((key) => key + 1)
    resetImport()
    if (result) {
      setSaved({ individual: result, candidates, previewTargetId: detailForm?.previewTargetId })
    }
    setMessage(batch ? `${batch.total}枚の評価が完了しました。${savedCount}件保存しました。`
      : result ? '個体を保存しました。' : '保存せずに次の個体へ進みました。')
  }

  async function retryDictionary() {
    const generation = generationRef.current
    setRetrying(true)
    try {
      const { matches, error } = await suggestIngredients(features, { retry: true, allowLocalFeatures })
      if (generation !== generationRef.current || !detailBaselineRef.current) return
      setDictionaryError(error)
      const ingredientImages = matches.map(knownImage)
      const baseline = prefillSpecies({ ...detailBaselineRef.current, ingredientImages })
      detailBaselineRef.current = baseline
      const linked = lastLinkedRef.current
      setDetailForm((current) => current && refreshSuggestion({
        ...current,
        ...speciesFields(current, baseline, linked),
        ingredientImages,
      }))
    } finally {
      if (generation === generationRef.current) setRetrying(false)
    }
  }

  function startManual() {
    setSourceError('')
    fileRef.current = null
    setFeatures([])
    const nextForm = emptyDetailForm()
    detailBaselineRef.current = nextForm
    lastLinkedRef.current = null
    setDetailForm(nextForm)
    setState('review')
    setMessage('手入力で評価できます。')
  }

  function unlinkIndividual(form: DetailForm, action: DetailForm['action']) {
    const baseline = detailBaselineRef.current ?? form
    setDetailForm(refreshSuggestion({ ...clearLinkedAutofill(form, baseline, lastLinkedRef.current), action }))
    lastLinkedRef.current = null
  }

  async function save(draft: IndividualDraft) {
    if (savingRef.current || receiving) return
    const generation = generationRef.current
    savingRef.current = true
    setSaving(true)
    setSaveError(null)
    try {
      let result: Individual
      if (detailForm?.action === 'link') {
        if (!detailForm.linkedId) {
          throw new Error('紐付ける個体を選んでください。')
        }
        const existing = await storage.getIndividual(detailForm.linkedId)
        if (!existing) {
          throw new Error('紐付ける個体が見つかりません。')
        }
        result = await storage.saveIndividual({ ...mergeLinkedDraft(existing, draft, detailForm), id: existing.id })
      } else {
        result = await storage.createIndividual(draft)
      }

      if (detailForm && allowLocalFeatures) {
        try {
          await Promise.all(
            detailForm.ingredientNames.map(async (name, index) => {
              const feature = features[index]
              if (detailForm.ingredientSources[index] === 'manual' && name?.trim() && feature) {
                await rememberIngredientFeature(name, feature)
              }
            }),
          )
        } catch {
          // 個体保存は完了済み。特徴量学習の失敗で再作成させない。
        }
      }

      await refreshIndividualsAfterSave()
      if (generation === generationRef.current) finishEvaluation(result)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '個体を保存できませんでした。')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  function editEvidence(changes: Partial<DetailForm>) {
    setDetailForm((current) => current && refreshSuggestion({ ...current, ...changes }))
  }

  function selectSpecies(species: string, form: string, speciesChoice: 'manual' | 'suggestion') {
    setDetailForm((current) => current && { ...current, species, form, speciesChoice, previewTargetId: undefined })
  }

  function setIngredient(index: number, value: string | null, source: DetailForm['ingredientSources'][number] | 'suggestion') {
    if (!detailForm) return
    const ingredientNames = [...detailForm.ingredientNames] as DetailForm['ingredientNames']
    const ingredientSources = [...detailForm.ingredientSources]
    ingredientNames[index] = value
    ingredientSources[index] = source === 'suggestion' ? 'manual' : source
    const ingredientSuggestionOrder = detailForm.ingredientSuggestionOrder.filter((i) => i !== index)
    if (source === 'suggestion') ingredientSuggestionOrder.push(index)
    editEvidence({ ingredientNames, ingredientSources, ingredientSuggestionOrder })
  }

  const selected = detailForm && selectedSpecies(detailForm.species, detailForm.form)
  const inventory = detailForm && inventoryEvidence(detailForm)
  const adjusted = inventory ? inventoryAfterSkills(inventory) : null
  const linked = detailForm?.linkedId ? individuals.find((item) => item.id === detailForm.linkedId) : undefined
  const acceptedSkill = selected && detailForm?.acceptedSkillFor === selected.id ? selected.mainSkill : null
  const editedSkill = detailForm?.mainSkill ?? acceptedSkill
  const readSkill = blankToNull(detailForm?.ocrMainSkillValue)
  const skillMatch = detailForm && matchMainSkillAgainstMaster({
    ocrRaw: detailForm.ocrMainSkillRaw,
    ocrValue: editedSkill ?? readSkill,
    species: detailForm.species,
    form: detailForm.form,
    nickname: detailForm.nickname,
  })

  // 読み取りを絞り込めたときだけ固有名を含む表記に戻す。未読なら既存値と種族の設定を使う。
  const matchedSkill = readSkill && skillMatch?.reason === 'narrowed' ? skillMatch.candidates[0] : readSkill
  const stages = detailForm ? autofillEvidence(detailForm) : []
  // 表示する候補の順位には採用した食材をすべて反映する。
  const evidence = stages.at(-1)
  const ranked = evidence ? suggestSpeciesForms(evidence) : []
  const leaders = leadingSpecies(ranked)
  const explicitSpecies = !!detailForm?.speciesChoice || !!detailForm?.linkedId
  const conflict = detailForm && !detailForm.species && !explicitSpecies &&
    leaders.every((item) => item.typeFoodConflict) && leaders[0]?.typeFoodConflict
  const retainedSpecies = detailForm && selected && !explicitSpecies && stages.length > 1 &&
    speciesToPrefill(ranked, hasUncertainImage(detailForm))?.id !== selected.id
  const candidates = saved?.candidates ?? trainingCandidateIds(leaders)
  const earlier = stages.slice(0, -1).map((input) => ({
    input,
    entries: selected || explicitSpecies ? [] : leadingSpecies(suggestSpeciesForms(input)).map(({ entry }) => entry),
  }))
  const leaderEntries = leaders.map(({ entry }) => entry)
  const reviews = detailForm?.ingredientImages.map((image, index) => {
    if (!image || !evidence) return null
    const review = reviewIngredient(image, index, evidence, selected || undefined, explicitSpecies, leaderEntries)
    // 種族を指定した場合は他の枠の採用に左右されない。見切れた初期枠は下で種族から補う。
    if (explicitSpecies || (index === 0 && image.clipped) || review.automatic.length ||
        detailForm.ingredientSources[index] !== 'unconfirmed') {
      return review
    }
    for (const { input, entries } of earlier) {
      const { automatic, alternatives } = reviewIngredient(image, index, input, selected || undefined, false, entries)
      if (automatic.length) return { ...review, automatic, alternatives }
    }
    return review
  })
  const clippedFirst = detailForm?.ingredientImages[0]?.clipped || detailForm?.ingredientObservations[0]?.clipped
  // 名前を確認した後も未読の個数は再推定し、観測値にはしない。
  let firstIngredientFromSpecies = null
  if (detailForm && evidence && clippedFirst &&
    (detailForm.ingredientSources[0] === 'unconfirmed' || detailForm.ingredientSources[0] === 'manual') &&
    (detailForm.ingredientCounts[0] === null || evidence.ingredients[0].count != null)) {
    for (const input of stages) {
      const pair = inferClippedFirstIngredient(input, selected || undefined, explicitSpecies)
      if (pair && (detailForm.ingredientNames[0] === null || detailForm.ingredientNames[0] === pair.name)) {
        firstIngredientFromSpecies = pair
        break
      }
    }
  }
  const traits = detailForm && resolveSpeciesTraits({
    ...detailForm,
    firstIngredientFromSpecies,
    ingredientCandidates: reviews?.map((review) => review?.automatic ?? []),
    holdIngredients: detailForm.ingredientImages.map((image, i) => {
      const slot = detailForm.ingredientObservations[i]
      return !!image || !!slot?.clipped || (slot?.state != null && slot.state !== 'unlocked')
    }),
    mainSkill: editedSkill ?? matchedSkill ?? undefined,
  }, linked)
  const suggestedSkill = skillMatch?.reason === 'changeable' ? null : selected?.mainSkill
  const berryEstimate = detailForm?.berryCount === null && traits
    ? estimateBerryCount(traits.specialty, { ...observedSkills(detailForm), locks: detailForm.subskillLocks })
    : null
  const input = detailForm && traits && parseIndividualInput({ ...detailForm, ...traits })
  const awaitingLink = detailForm?.action === 'link' && !linked
  const preview = input?.draft && detailForm && !awaitingLink && {
    ...(linked ? mergeLinkedDraft(linked, input.draft, detailForm) : input.draft),
    id: linked?.id ?? '',
  }
  const individual = saved?.individual ?? preview
  const training = individual && evaluateTrainingPreview(
    individual, settings, candidates, detailForm?.previewTargetId ?? saved?.previewTargetId,
  )
  const rating = training && rankEvaluated(training.input, settings)
  const comparing = hash === '#training-compare' && training && !!training.targets?.target
  const isScanReview = !!meta && !saved
  const card = individual && training && rating && (
    <IndividualRating individual={individual} preview={rating} saved={!!saved} compact={isScanReview}>
      {training.targets && (
        <TrainingPreview targets={training.targets} unconfirmed={!individual.species}
          onSelect={detailForm ? (previewTargetId) => setDetailForm({ ...detailForm, previewTargetId }) : undefined} />
      )}
    </IndividualRating>
  )

  useEffect(() => {
    if (hash === '#training-compare' || hash === '#review-rating') {
      document.getElementById(hash.slice(1))?.scrollIntoView?.({ block: 'start' })
    }
  }, [hash])

  const detailMatches = useMemo(
    () => (detailForm ? similarIndividuals(individuals, detailForm.nickname, detailForm.level) : []),
    [detailForm, individuals],
  )

  function openReviewNotes() {
    if (reviewNotes.current) reviewNotes.current.open = true
  }

  const canSuggestSpecies = meta && detailForm && !detailForm.speciesChoice && !detailForm.species && !detailForm.form
  function chooseSpeciesCandidate(species: string, form: string) {
    selectSpecies(species, form, canSuggestSpecies && species ? 'suggestion' : 'manual')
  }

  function speciesSuggestion() {
    if (!meta || !detailForm) return null
    if (detailForm.speciesChoice === 'suggestion') {
      return <OcrSuggestion label="種族" onUndo={() => editEvidence({
        speciesChoice: undefined, species: linked?.species ?? '', form: linked?.form ?? '', previewTargetId: undefined,
      })} />
    }
    if (!canSuggestSpecies || !leaders.length) return null
    if (leaders.length > 1) {
      return <OcrSuggestion label="種族" tied={leaders.length} href="#review-species" onCompare={() => {
        setSpeciesLimit((limit) => Math.max(limit, leaders.length))
        openReviewNotes()
      }} />
    }
    const { entry } = leaders[0]
    return <OcrSuggestion label="種族" value={displaySpecies(entry)}
      onAccept={() => chooseSpeciesCandidate(entry.species, entry.form ?? '')} />
  }

  const speciesInfo = detailForm && (
    <div className="suggestion-link" aria-live="polite">
      {conflict && (
        <span>首位候補はタイプ「{conflict.type}」と初期食材「{conflict.food}」の組み合わせに合わないため、種族の自動入力を保留しました。</span>
      )}
      {retainedSpecies ? (
        <span>食材を選ぶ前に自動入力した「{displaySpecies(selected)}」を残しています。種族とすがたを確認してください。</span>
      ) : !explicitSpecies && detailForm.species && (
        <span>種族を自動入力しました。すがたも確認してください。</span>
      )}
      <a href="#review-species" onClick={openReviewNotes}>種族の候補を確認</a>
    </div>
  )
  const review = detailForm && traits ? {
    compact: !!meta,
    speciesSuggestion: speciesSuggestion(),
    speciesInfo: !conflict && !retainedSpecies && speciesInfo,
    berryHint: detailForm.berryCount === null && (
      <p className="hint">
        {berryEstimate ? (
          <>
            きのみを{berryEstimate.count}個と推定しました（得意「{traits.specialty}」で{berryEstimate.base}個
            {berryEstimate.count > berryEstimate.base && '＋「きのみの数S」で1個'}）。
          </>
        ) : traits.specialty
          ? '「きのみの数S」の解放状況が不明です。Lvとサブスキルを確認してください。'
          : 'きのみの個数を推定するには、種族か得意を選んでください。'}
      </p>
    ),
    berryCount: (
      <SearchSelect
        label={berryEstimate ? '推定 ×' : '×'}
        ariaLabel="きのみの表示個数"
        numeric
        options={['1', '2', '3']}
        value={detailForm.berryCount ?? numberToInput(berryEstimate?.count ?? null)}
        onChange={(berryCount) => editEvidence({ berryCount })}
      />
    ),
    ingredientInfo: (
      <div className="suggestion-link">
        <a href="#review-ingredients" onClick={openReviewNotes}>食材の候補を確認</a>
      </div>
    ),
    ingredientSuggestions: traits.ingredientSlots.map(({ name }, index) => {
      const source = detailForm.ingredientSources[index]
      const label = `${ingredientSlotLabel(index)}の食材`
      if (detailForm.ingredientSuggestionOrder.includes(index)) {
        const previous = linked?.ingredients[index].name
        return <OcrSuggestion label={label} onUndo={() =>
          setIngredient(index, previous ?? null, previous ? 'linked' : 'unconfirmed')} />
      }
      const result = reviews?.[index]
      if (!meta || name || source !== 'unconfirmed' || !result?.leaderCount) return null
      if (result.leaderCount > 1) {
        const id = `review-ingredient-${index}`
        return <OcrSuggestion label={label} tied={result.leaderCount} href={`#${id}`} onCompare={() => {
          openReviewNotes()
          const options = document.getElementById(id)
          if (options instanceof HTMLDetailsElement) options.open = true
        }} />
      }
      const first = result.candidates[0].name
      return <OcrSuggestion label={label} value={first} onAccept={() => setIngredient(index, first, 'suggestion')} />
    }),
    ingredientChoices: traits.ingredientSlots.map(({ imageCandidate, count }, index) => {
      const result = reviews?.[index]
      if (detailForm.ingredientSources[index] !== 'unconfirmed' || !imageCandidate || !result?.alternatives.length) return null
      const slot = ingredientSlotLabel(index)
      return (
        <div key={index} className="ingredient-alternatives" role="group" aria-label={`${slot}の食材候補`}>
          <p className="hint">
            <strong>{slot}</strong>　{!selected && '同率首位のすがた全体で'}×{count}に合う食材は{result.alternatives.length + 1}種類です。
            画像の一致度が最も高い「{imageCandidate}」を自動入力しました。
          </p>
          {result.alternatives.map((name) => {
            const inRanking = result.candidates.some((item) => item.name === name)
            return (
              <button key={name} type="button" className="secondary-button"
                onClick={() => setIngredient(index, name, inRanking ? 'manual' : 'master')}>
                「{name}」に変更
              </button>
            )
          })}
          <button type="button" className="secondary-button" onClick={() => setIngredient(index, '', 'manual')}>
            食材名を保留
          </button>
        </div>
      )
    }),
    inventory: (
      <label className="ability-row">
        <span className="ability-label">最大所持数<span className="visually-hidden">（表示値）</span></span>
        <input
          inputMode="numeric"
          value={detailForm.observedInventory}
          onChange={(event) => editEvidence({ observedInventory: event.target.value })}
        />
      </label>
    ),
    mainSkill: suggestedSkill && suggestedSkill !== traits.mainSkill && (
      <button
        type="button"
        className="secondary-button"
        onClick={() => editEvidence({ mainSkill: undefined, acceptedSkillFor: selected?.id })}
      >
        候補「{suggestedSkill}」を使う
      </button>
    ),
  } : undefined

  const readingDetails = detailForm && traits && evidence && (
    <details className="review-notes" id="review-notes" ref={reviewNotes}>
      <summary>読み取りの詳細</summary>
      <div className="stack-form">
        <div>
          {detailForm.notes.map((note) => <p className="hint" key={note}>{note}</p>)}
          <p className="hint">表示名の読取原文　{detailForm.rawName ?? '未検出'}</p>
          {detailForm.rawBerryCount && <p className="hint">きのみの個数の読取原文　{detailForm.rawBerryCount}</p>}
          {skillMatch?.notes.map((note) => <p className="hint" key={note}>{note}</p>)}
          {detailForm.ocrMainSkillValue && detailForm.ocrMainSkillValue !== detailForm.ocrMainSkillRaw && (
            <p className="hint">メインスキルの識別名　{detailForm.ocrMainSkillValue}</p>
          )}
        </div>
        <fieldset id="review-ingredients">
          <legend>食材の候補</legend>
          {traits.ingredientSlots.map((ingredient, index) => {
            const { name, count, imageCandidate: candidate, matching, filledPair } = ingredient
            const source = detailForm.ingredientSources[index]
            const image = detailForm.ingredientImages[index]
            const candidates = reviews?.[index]?.candidates ?? []
            const leaderCount = reviews?.[index]?.leaderCount ?? 0
            const proposed = candidates[0]?.name
            const observation = detailForm.ingredientObservations[index]
            const state = image?.state ?? observation?.state
            const clipped = image?.clipped || observation?.clipped
            const loss = image && topClipRatio(image)
            const slot = selected?.slots[index]
            const options = slot?.known ?? []
            let hint = candidate || matching.length ? '候補あり・未採用' : '候補なし・要確認'
            if (ingredient.fromSpecies && source === 'manual') {
              hint = `食材名は確認済み・種族候補に共通する個数「×${count}」を自動入力・要確認`
            } else if (ingredient.fromSpecies) {
              hint = `種族候補に共通する「${name} ×${count}」を自動入力・要確認`
            } else if (source === 'unconfirmed' && candidate) {
              const others = reviews?.[index]?.alternatives.length
              hint = `画像候補「${candidate}」を自動入力・要確認`
              if (others) hint += `（同じ個数の候補は${others + 1}種類）`
            } else if (source === 'unconfirmed' && leaderCount > 1) hint = `画像候補は同率1位が${leaderCount}件・要確認`
            else if (source === 'unconfirmed' && proposed) hint = `画像候補「${proposed}」・要確認`
            else if (filledPair) hint = `唯一の候補「${name} ×${count}」を自動入力・要確認`
            else if (source === 'unconfirmed' && name) hint = `個数から「${name}」を自動入力・要確認`
            else if (source === 'linked') hint = '既存個体から入力・要確認'
            else if (source === 'manual' && !name.trim()) hint = '食材名を保留中'
            else if (name.trim()) hint = '確認済み'
            const status = (
              <>
                <strong>食材{index + 1}</strong>
                <span className="hint">
                  {state === 'locked' && '未解放　'}
                  {state === 'unknown' && '解放状態不明　'}
                  {clipped && '見切れ　'}
                  {hint}
                  {proposed && (source !== 'unconfirmed' || (ingredient.fromSpecies && proposed !== name)) &&
                    `　画像候補「${proposed}」`}
                  {options.length > 0 && !matching.length && <strong className="status-error"> 個数が不一致</strong>}
                </span>
              </>
            )
            if (!options.length && !candidates.length) {
              return <div className="review-row" key={index}>{status}</div>
            }
            return (
              <details className="ingredient-options" id={`review-ingredient-${index}`} key={index}>
                <summary className="review-row">
                  {status}
                  <span>候補<Icon name="down" size={16} /></span>
                </summary>
                {image && candidates.length > 0 && (
                  <>
                    <p className="hint">
                      画像の可視率 {Math.round(image.visibleRatio * 100)}%
                      {clipped && (loss == null ? '　上端の欠損率不明' : `　上端の欠損率 ${Number((loss * 100).toFixed(1))}%`)}
                      {image.margin != null && `　画像の上位2件の差 ${image.margin.toFixed(4)}`}
                      {image.candidates[0]?.name !== proposed && '　種族と個数で並べ替え'}
                    </p>
                    {candidates.map((item, rank) => (
                      <button type="button" className="secondary-button" key={item.name}
                        aria-label={`候補「${item.name}」を使う`}
                        disabled={item.name === name && source === 'manual'}
                        onClick={() => setIngredient(index, item.name, !name && source === 'unconfirmed' ? 'suggestion' : 'manual')}>
                        {leaderCount > 1 && rank < leaderCount && '同率1位　'}{item.name}（類似度 {item.score.toFixed(4)}）
                        {item.matchedBands && `　部分一致（4区画中${item.matchedBands}区画）`}
                      </button>
                    ))}
                  </>
                )}
                {options.length > 0 && (
                  <p className="hint">
                    {selected?.species}の{ingredientSlotLabel(index)}候補{slot?.customizable && '（変更可能）'}　
                    {options.map((option) => `${option.name} ×${option.count}`).join('、')}
                    {!matching.length && '（入力した個数と不一致）'}
                  </p>
                )}
                {matching.map((option) => option.name !== name && !candidates.some((item) => item.name === option.name) && (
                  <button
                    type="button"
                    className="secondary-button"
                    key={option.name}
                    onClick={() => setIngredient(index, option.name, 'master')}
                  >
                    種族候補から「{option.name}」を使う
                  </button>
                ))}
              </details>
            )
          })}
        </fieldset>
        <fieldset className="inventory-review">
          <legend>最大所持数の照合（種族の推定用）</legend>
          <label>
            おやすみリボンの累計加算
            <select
              value={detailForm.ribbonBonus ?? ''}
              onChange={(event) => editEvidence({
                ribbonBonus: event.target.value === '' ? null : Number(event.target.value),
              })}
            >
              <option value="">不明</option>
              {RIBBON_BONUSES.map((bonus) => <option key={bonus} value={bonus}>+{bonus}個</option>)}
            </select>
          </label>
          {detailForm.ribbon?.reason === 'partial' ? (
            <p className="hint">
              {detailForm.ribbon.candidate.edge === 'top' ? '上側' : '下側'}{detailForm.ribbon.candidate.fraction * 100}%が部分一致。
              候補は{detailForm.ribbon.candidate.hours.toLocaleString('ja-JP')}時間（+{detailForm.ribbon.candidate.bonus}個）です。
              距離 {detailForm.ribbon.candidate.distance.toFixed(4)}、次点との差 {detailForm.ribbon.candidate.gap.toFixed(4)}。
              照合には選択欄の値だけを使います。
            </p>
          ) : detailForm.ribbon && (
            <p className="hint">
              {detailForm.ribbon.reason === 'matched'
                ? `画像からの推定は+${detailForm.ribbon.bonus}個です。照合には選択欄の値を使います。`
                : {
                    header: '画面上部のリボン欄を確認できませんでした。',
                    dialog: '「証の一覧」の表示中はリボンを判定できません。',
                    pixels: 'リボンの色や形を十分に読み取れませんでした。',
                    dictionary: 'リボン辞書を読み込めませんでした。',
                    distance: 'リボンの特徴がどの段階とも一致しませんでした。',
                    gap: 'リボンの段階を絞り込めませんでした。',
                  }[detailForm.ribbon.reason]}
            </p>
          )}
          <p className="hint">
            {adjusted != null && inventory?.level == null && 'サブスキルのロック表示を使って照合しました。'}
            {adjusted == null
              ? '照合を保留中です。表示値・現在のLv・解放済みサブスキルを確認してください。'
              : `所持数アップ分を除くと${adjusted}個（リボン補正前）。同順位の候補だけを比較します。`}
          </p>
        </fieldset>
        <div id="review-species" className="stack-form">
          {detailForm.berry?.type && detailForm.type === undefined && (
            <button type="button" className="secondary-button"
              onClick={() => editEvidence({ ignoreBerryType: !detailForm.ignoreBerryType })}>
              {detailForm.ignoreBerryType ? 'きのみのタイプ推定を使う' : 'きのみのタイプ推定を解除'}
            </button>
          )}
          {detailForm.type !== undefined && (
            <button type="button" className="secondary-button"
              onClick={() => editEvidence({ type: undefined, ignoreBerryType: false })}>タイプの推定に戻す</button>
          )}
          {detailForm.specialty !== undefined && (
            <button type="button" className="secondary-button"
              onClick={() => editEvidence({ specialty: undefined })}>得意の推定に戻す</button>
          )}
          <SpeciesSuggestions
            berry={detailForm.berry}
            evidence={evidence}
            ranked={ranked}
            leaders={leaders}
            limit={speciesLimit}
            onShowMore={() => setSpeciesLimit(speciesLimit + 10)}
            conflictingSpecies={conflict ? leaders[0].entry.species : undefined}
            purpose={detailForm.suggestionPurpose}
            onPurposeChange={(suggestionPurpose) => setDetailForm({ ...detailForm, suggestionPurpose })}
            species={detailForm.species}
            form={detailForm.form}
            autoFilled={!explicitSpecies && !retainedSpecies && !!detailForm.species}
            onSelect={chooseSpeciesCandidate}
          />
        </div>
        {meta && (
          <div className="hint">
            <p className="hint">選択中: {fileName}</p>
            {meta.width}×{meta.height} / {meta.backend} / {Math.round(meta.elapsedMs)} ms
          </div>
        )}
        <a className="suggestion-link" href="#review-fields">入力欄に戻る</a>
      </div>
    </details>
  )

  const screenshotInput = (
    <ScreenshotInput
      compact={!!meta}
      disabled={receiving || state === 'running' || saving}
      onFiles={startScreenshots}
      onPaste={() => void receiveScreenshot(readClipboardScreenshot())}
    />
  )
  const importPanel = (
    <section className="import-panel" hidden={!!comparing}>
      <div className={meta || batch ? 'review-heading' : undefined}>
        <div className="roster-heading">
          <h2><Link to="/roster" aria-label="手持ち一覧に戻る">手持ち</Link></h2>
          <h3 tabIndex={-1} ref={heading}>個体を評価</h3>
        </div>
        {batch ? (
          <div className="batch-progress" aria-live="polite" aria-atomic="true">
            <strong>{batch.total - batch.remaining.length} / {batch.total} 枚目</strong>
            <span>保存 {batch.savedCount}件</span>
            <button type="button" onClick={onCancel} disabled={saving || receiving}>連続評価を中止</button>
          </div>
        ) : !saved && screenshotInput}
      </div>
      {isScanReview && card}
      {sourceError && <p role="alert" className="status status-error">{sourceError}</p>}
      {fileName && !detailForm && <p className="hint">選択中: {fileName}</p>}

      <p className={`status status-${state === 'review' || saved ? 'ok' : state}`} role="status">
        {receiving ? '画像を受け取っています…' : message}
      </p>

      {saved && (
        <div className="saved-review">
          {card}
          <div className="review-heading">
            <h3>次の個体を評価</h3>
            <Link to="/roster" replace>手持ちに戻る</Link>
          </div>
          {screenshotInput}
          <button type="button" className="secondary-button" disabled={receiving} onClick={() => {
            setSaved(null)
            setMessage('')
            focusHeading()
          }}><Icon name="pencil" size={17} />手入力で評価</button>
        </div>
      )}
      <p className={meta || batch ? 'visually-hidden' : 'hint'} id="import-description">
        個体詳細のスクリーンショット（PNG / JPEG）は複数選べます。端末内で1枚ずつ読み取り、処理後に破棄します。
      </p>
      {!meta && !batch && state !== 'running' && <ScreenshotGuide />}
      {state === 'idle' && !saved && <h3 className="manual-heading"><Icon name="pencil" size={17} />手入力</h3>}
      <IndividualForm
        key={manualKey}
        active={state === 'idle' && !saved}
        saving={saving}
        receiving={receiving}
        error={saveError}
        onSubmit={save}
        onNext={() => finishEvaluation()}
      />

      {state === 'running' && !batch ? (
        <button type="button" className="secondary-button" onClick={onCancel}>
          中止
        </button>
      ) : null}

      {state === 'error' && !receiving ? (
        <div className="button-row">
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              if (fileRef.current) {
                void processFile(fileRef.current, batch)
              }
            }}
          >
            再試行
          </button>
          <button type="button" className="secondary-button" onClick={startManual}>
            手入力で続ける
          </button>
          {batch ? (
            <button type="button" className="secondary-button" onClick={() => finishEvaluation()}>保存せず次へ<Icon name="next" /></button>
          ) : (
            <button type="button" className="secondary-button" onClick={onCancel}>キャンセル</button>
          )}
        </div>
      ) : null}

      {detailForm && traits ? (
        <div className="stack-form review-layout" id="review-fields">
          {awaitingLink && <p className="hint">更新する個体を選ぶと、登録済みの情報を合わせて評価します。</p>}
          {(conflict || retainedSpecies) && speciesInfo}
          {dictionaryError && (
            <div className="error-banner" role="alert">
              <p>{dictionaryError} 食材は一覧から選択できます。</p>
              <button type="button" className="secondary-button" onClick={retryDictionary} disabled={retrying || saving}>
                {retrying ? '再試行中…' : '食材辞書を再試行'}
              </button>
            </div>
          )}
          <IndividualFields
            form={{ ...detailForm, mintUsed: detailForm.mintUsed ?? linked?.mintUsed }}
            traits={traits}
            review={review}
            onMintChange={(mintUsed) => setDetailForm({ ...detailForm, mintUsed })}
            onChange={(key, value) => {
              if (key === 'level') editEvidence({ level: value, trustedLevel: true })
              else if (key === 'mainSkill') editEvidence({ mainSkill: value, acceptedSkillFor: undefined })
              else if (key === 'nickname' || key === 'type' || key === 'specialty') editEvidence({ [key]: value })
              else setDetailForm({ ...detailForm, [key]: value })
            }}
            onSpeciesChange={({ species, form }) => selectSpecies(species, form, 'manual')}
            onIngredientName={(index, value) => setIngredient(index, value, 'manual')}
            onIngredientCount={(index, value) => {
              const next = [...detailForm.ingredientCounts] as DetailForm['ingredientCounts']
              next[index] = value
              editEvidence({ ingredientCounts: next, trustedCounts: detailForm.trustedCounts.map((v, i) => i === index || v) })
            }}
            onSubskill={(index, value) => {
              const next = [...detailForm.subskills]
              next[index] = value
              const trustedSubskills = [...detailForm.trustedSubskills]
              trustedSubskills[index] = true
              editEvidence({ subskills: next, trustedSubskills })
            }}
          />
          {!isScanReview && card}
          <div className="review-save">
            <label>
              保存方法
              <select
                value={detailForm.action}
                onChange={(event) => {
                  if (event.target.value === 'create') unlinkIndividual(detailForm, 'create')
                  else setDetailForm({ ...detailForm, action: 'link', previewTargetId: undefined })
                }}
              >
                <option value="create">新規作成</option>
                <option value="link">既存個体を更新</option>
              </select>
            </label>
            {detailForm.action === 'link' ? (
              <label>
                既存個体
                <select
                  value={detailForm.linkedId}
                  onChange={(event) => {
                    const linkedId = event.target.value
                    if (!linkedId) {
                      unlinkIndividual(detailForm, 'link')
                      return
                    }
                    const existing = individuals.find((individual) => individual.id === linkedId)
                    if (!existing) {
                      setDetailForm({ ...detailForm, linkedId })
                      return
                    }
                    const baseline = detailBaselineRef.current ?? detailForm
                    setDetailForm(applyLinkedIndividual(detailForm, baseline, existing, lastLinkedRef.current))
                    lastLinkedRef.current = existing
                  }}
                >
                  <option value="">選択してください</option>
                  <IndividualSelectOptions individuals={individuals} matches={detailMatches} />
                </select>
              </label>
            ) : null}
          </div>
        </div>
      ) : null}

      {detailForm && !batch && (
        <div className="review-cancel">
          <button type="button" onClick={onCancel} disabled={saving || receiving}>
            キャンセル
          </button>
        </div>
      )}
      {detailForm && (
        <div className="review-actions">
          {(input?.error || saveError) && (
            <div className="error-banner" role="alert">
              <p>{input?.error ?? saveError}</p>
            </div>
          )}
          <EvaluationActions
            busy={saving || receiving}
            saving={saving}
            updating={detailForm.action === 'link'}
            canSave={!!input?.draft}
            onSave={() => input?.draft && void save(input.draft)}
            onNext={() => finishEvaluation()}
          />
        </div>
      )}
      {readingDetails}
    </section>
  )

  return (
    <>
      {comparing && individual && rating && <TrainingComparison origin={individual} ranked={rating} roster={individuals} />}
      {importPanel}
    </>
  )
}
