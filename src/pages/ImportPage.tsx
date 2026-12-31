import { useEffect, useMemo, useRef, useState } from 'react'
import { createEmptyDraft, displayName, displaySpecies, shortId } from '../domain/individual.ts'
import { blankToNull, numberToInput, parseOptionalNumber, textToInput } from '../domain/text.ts'
import { SUBSKILL_UNLOCK_LEVELS, type Individual, type IndividualDraft } from '../domain/types.ts'
import { SpeciesSuggestions } from '../components/SpeciesSuggestions.tsx'
import { MainSkillInput } from '../components/MainSkillInput.tsx'
import { selectedSpecies, type SpeciesEvidence } from '../ocr/suggestSpecies.ts'
import { suggestIngredients } from '../ocr/ingredientDictionary.ts'
import type { ImportedPartySlot } from '../storage/repository.ts'
import { rememberIngredientFeature } from '../ocr/featureStore.ts'
import { recognizeScreenshot, type RecognitionOutput } from '../ocr/pipeline.ts'
import { matchMainSkillAgainstMaster } from '../ocr/matchMainSkill.ts'
import type { DetailExtraction, FieldStatus, PartyExtraction, ScreenKind } from '../ocr/types.ts'
import { useStorage } from '../storage/StorageContext.tsx'

type ProcessState = 'idle' | 'running' | 'review' | 'error'

type PartySlotForm = {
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

type DetailForm = {
  species: string
  form: string
  speciesEdited: boolean
  nickname: string
  level: string
  sp: string
  type: string
  specialty: string
  nature: string
  ingredientNames: [string, string, string]
  ingredientCounts: [string, string, string]
  ingredientCandidates: Array<string | null>
  ingredientSources: Array<'unconfirmed' | 'manual' | 'master' | 'linked'>
  rawName: string | null
  skillFromMaster: boolean
  mainSkill: string
  mainSkillLevel: string
  ocrMainSkillRaw: string | null
  ocrMainSkillValue: string | null
  subskills: string[]
  action: 'create' | 'link'
  linkedId: string
  notes: string[]
}

function statusLabel(status: FieldStatus): string {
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

function partyFormsFromExtraction(extraction: PartyExtraction): PartySlotForm[] {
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

function detailFormFromExtraction(extraction: DetailExtraction): DetailForm {
  const notes: string[] = []
  const fields: Array<[string, { status: FieldStatus }]> = [
    ['表示名', extraction.nickname], ['Lv', extraction.level], ['SP', extraction.sp],
    ['性格', extraction.nature], ['メインスキル', extraction.mainSkill], ['メインスキルLv', extraction.mainSkillLevel],
  ]
  extraction.ingredients.forEach((slot, i) => fields.push([`食材${i + 1}の個数`, slot.count]))
  extraction.subskills.forEach((slot, i) => fields.push([`Lv.${SUBSKILL_UNLOCK_LEVELS[i]}のサブスキル`, slot]))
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
  return {
    species: '',
    form: '',
    speciesEdited: false,
    nickname: extraction.nickname.value ?? '',
    rawName: extraction.nickname.raw,
    skillFromMaster: false,
    ingredientSources: ['unconfirmed', 'unconfirmed', 'unconfirmed'],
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
    ingredientCandidates: extraction.ingredients.map((slot) => slot.candidate),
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

function emptyDetailForm(): DetailForm {
  return {
    species: '',
    form: '',
    speciesEdited: false,
    nickname: '',
    rawName: null,
    skillFromMaster: false,
    ingredientSources: ['unconfirmed', 'unconfirmed', 'unconfirmed'],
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

function emptyPartyForms(): PartySlotForm[] {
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

function toDraft(form: DetailForm): IndividualDraft {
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

function speciesEvidence(form: DetailForm): SpeciesEvidence {
  return {
    displayName: form.nickname,
    mainSkill: form.skillFromMaster ? form.ocrMainSkillValue ?? '' : form.mainSkill,
    type: form.type,
    specialty: form.specialty,
    ingredients: form.ingredientCounts.map((count, i) => ({
      // 種族から提案した値は、同じ種族を支持する根拠に戻さない。
      name: form.ingredientSources[i] === 'manual' ? form.ingredientNames[i] : form.ingredientCandidates[i],
      count: /^[1-9]\d?$/.test(count.trim()) ? Number(count) : null,
    })),
  }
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
    linkedId: existing.id,
    species: form.speciesEdited ? form.species : pickLinkedText(form.species, baseline.species, previous?.species, existing.species),
    form: form.speciesEdited ? form.form : pickLinkedText(form.form, baseline.form, previous?.form, existing.form),
    nickname: pickLinkedText(form.nickname, baseline.nickname, previous?.nickname, existing.nickname),
    level: pickLinkedText(form.level, baseline.level, numberToInput(previous?.level ?? null), numberToInput(existing.level)),
    sp: pickLinkedText(form.sp, baseline.sp, numberToInput(previous?.sp ?? null), numberToInput(existing.sp)),
    type: pickLinkedText(form.type, baseline.type, previous?.type, existing.type),
    specialty: pickLinkedText(form.specialty, baseline.specialty, previous?.specialty, existing.specialty),
    nature: pickLinkedText(form.nature, baseline.nature, previous?.nature, existing.nature),
    ingredientSources: form.ingredientSources.map((source, i) =>
      source === 'manual' || source === 'master' ? source : existing.ingredients[i].name ? 'linked' : 'unconfirmed'),
    ingredientNames: form.ingredientNames.map((name, index) =>
      form.ingredientSources[index] === 'manual' || form.ingredientSources[index] === 'master' ? name : pickLinkedText(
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

function clearLinkedAutofill(form: DetailForm, baseline: DetailForm, previous: Individual | null): DetailForm {
  if (!previous) {
    return { ...form, linkedId: '' }
  }

  return {
    ...form,
    linkedId: '',
    species: form.speciesEdited ? form.species : restoreLinkedText(form.species, baseline.species, previous.species),
    form: form.speciesEdited ? form.form : restoreLinkedText(form.form, baseline.form, previous.form),
    nickname: restoreLinkedText(form.nickname, baseline.nickname, previous.nickname),
    level: restoreLinkedText(form.level, baseline.level, numberToInput(previous.level)),
    sp: restoreLinkedText(form.sp, baseline.sp, numberToInput(previous.sp)),
    type: restoreLinkedText(form.type, baseline.type, previous.type),
    specialty: restoreLinkedText(form.specialty, baseline.specialty, previous.specialty),
    nature: restoreLinkedText(form.nature, baseline.nature, previous.nature),
    ingredientSources: form.ingredientSources.map((source) => source === 'linked' ? 'unconfirmed' : source),
    ingredientNames: form.ingredientNames.map((name, index) =>
      form.ingredientSources[index] !== 'linked' ? name : restoreLinkedText(name, baseline.ingredientNames[index], previous.ingredients[index]?.name),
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

function mergeLinkedDraft(existing: Individual, draft: IndividualDraft, speciesEdited: boolean): IndividualDraft {
  return {
    species: draft.species ?? existing.species,
    // 明示的に選んだ通常のすがたは null。既存の地方のすがたで補わない。
    form: speciesEdited && draft.species ? draft.form : draft.form ?? existing.form,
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

export function ImportPage() {
  const storage = useStorage()
  const abortRef = useRef<AbortController | null>(null)
  const generationRef = useRef(0)
  const fileRef = useRef<File | null>(null)
  const savingRef = useRef(false)
  const detailBaselineRef = useRef<DetailForm | null>(null)
  const lastLinkedRef = useRef<Individual | null>(null)
  const [kind, setKind] = useState<ScreenKind>('party')
  const [fileName, setFileName] = useState('')
  const [state, setState] = useState<ProcessState>('idle')
  const [message, setMessage] = useState('編成画面または個体詳細のPNG/JPEGを選んでください。画像は端末内で処理し、処理後に破棄します。')
  const [individuals, setIndividuals] = useState<Individual[]>([])
  const [partyName, setPartyName] = useState('取り込んだ編成')
  const [partySlots, setPartySlots] = useState<PartySlotForm[] | null>(null)
  const [detailForm, setDetailForm] = useState<DetailForm | null>(null)
  const [features, setFeatures] = useState<Array<number[] | null>>([])
  const [dictionaryError, setDictionaryError] = useState<string | null>(null)
  const [retrying, setRetrying] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [meta, setMeta] = useState<Pick<RecognitionOutput, 'backend' | 'elapsedMs' | 'width' | 'height'> | null>(
    null,
  )

  useEffect(() => () => {
    abortRef.current?.abort()
    generationRef.current += 1
    fileRef.current = null
  }, [])

  useEffect(() => {
    void storage.listIndividuals().then(setIndividuals).catch(() => {
      setIndividuals([])
    })
  }, [storage])

  async function refreshIndividualsAfterSave() {
    try {
      setIndividuals(await storage.listIndividuals())
    } catch {
      // 書き込みは完了済み。再読込の失敗で保存済みフォームを残さない。
    }
  }

  async function processFile(file: File, screenKind: ScreenKind) {
    if (savingRef.current) {
      return
    }
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    const generation = generationRef.current + 1
    generationRef.current = generation
    fileRef.current = file
    setFileName(file.name)
    setState('running')
    setSaveError(null)
    setPartySlots(null)
    setDetailForm(null)
    detailBaselineRef.current = null
    lastLinkedRef.current = null
    setFeatures([])
    setRetrying(false)
    setDictionaryError(null)
    setMeta(null)
    setMessage('端末内で読み取っています…')

    try {
      const result = await recognizeScreenshot(file, screenKind, { signal: controller.signal })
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
      setDictionaryError(result.dictionaryError ?? null)
      if (screenKind === 'party' && result.party) {
        setPartySlots(partyFormsFromExtraction(result.party))
      }
      if (screenKind === 'detail' && result.detail) {
        const nextForm = detailFormFromExtraction(result.detail)
        detailBaselineRef.current = nextForm
        lastLinkedRef.current = null
        setDetailForm(nextForm)
      }
      setState('review')
      setMessage('読み取り結果を確認し、必要な項目を直してから保存してください。')
    } catch (error) {
      if (generation !== generationRef.current) {
        return
      }
      if (error instanceof DOMException && error.name === 'AbortError') {
        setState('idle')
        setMessage('読み取りを中止しました。')
        return
      }
      setState('error')
      setFeatures([])
      setMessage(
        error instanceof Error
          ? `${error.message} 手入力で続けることもできます。`
          : '読み取りに失敗しました。手入力で続けられます。',
      )
    }
  }

  function onCancel() {
    abortRef.current?.abort()
    generationRef.current += 1
    fileRef.current = null
    setFileName('')
    setPartySlots(null)
    setDetailForm(null)
    detailBaselineRef.current = null
    lastLinkedRef.current = null
    setFeatures([])
    setRetrying(false)
    setDictionaryError(null)
    setMeta(null)
    setSaveError(null)
    setState('idle')
    setMessage('取り込みをキャンセルしました。保存データは変更していません。')
  }

  async function retryDictionary() {
    const generation = generationRef.current
    setRetrying(true)
    try {
      const { matches, error } = await suggestIngredients(features, true)
      if (generation !== generationRef.current) return
      setDictionaryError(error)
      setDetailForm((current) => current && ({
        ...current,
        ingredientCandidates: matches.map((match) => match?.name ?? null),
      }))
    } finally {
      if (generation === generationRef.current) setRetrying(false)
    }
  }

  function startManual() {
    fileRef.current = null
    setFeatures([])
    if (kind === 'party') {
      setPartySlots(emptyPartyForms())
    } else {
      const nextForm = emptyDetailForm()
      detailBaselineRef.current = nextForm
      lastLinkedRef.current = null
      setDetailForm(nextForm)
    }
    setState('review')
    setMessage('手入力で項目を埋めて保存できます。')
  }

  async function saveParty() {
    if (!partySlots || savingRef.current) {
      return
    }
    const generation = generationRef.current
    savingRef.current = true
    setSaving(true)
    setSaveError(null)
    try {
      const slots = partySlots.map((slot, index) => {
        if (slot.action === 'empty') {
          return { type: 'empty' } satisfies ImportedPartySlot
        }
        if (slot.action === 'link') {
          if (!slot.linkedId) {
            throw new Error(`${index + 1}枠で紐付ける個体を選んでください。`)
          }
          return { type: 'link', id: slot.linkedId } satisfies ImportedPartySlot
        }
        return {
          type: 'create',
          draft: {
            ...createEmptyDraft(),
            nickname: blankToNull(slot.displayName),
            level: parseOptionalNumber(slot.level),
          },
        } satisfies ImportedPartySlot
      }) as [ImportedPartySlot, ImportedPartySlot, ImportedPartySlot, ImportedPartySlot, ImportedPartySlot]

      await storage.saveImportedParty({
        id: crypto.randomUUID(),
        name: partyName,
        slots,
      })
      await refreshIndividualsAfterSave()
      if (generation === generationRef.current) {
        onCancel()
        setMessage('編成を保存しました。')
      }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '編成を保存できませんでした。')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  async function saveDetail() {
    if (!detailForm || savingRef.current) {
      return
    }
    const generation = generationRef.current
    savingRef.current = true
    setSaving(true)
    setSaveError(null)
    try {
      const draft = toDraft(detailForm)
      if (detailForm.action === 'link') {
        if (!detailForm.linkedId) {
          throw new Error('紐付ける個体を選んでください。')
        }
        const existing = await storage.getIndividual(detailForm.linkedId)
        if (!existing) {
          throw new Error('紐付ける個体が見つかりません。')
        }
        await storage.saveIndividual({ ...mergeLinkedDraft(existing, draft, detailForm.speciesEdited), id: existing.id })
      } else {
        await storage.createIndividual(draft)
      }

      try {
        await Promise.all(
          detailForm.ingredientNames.map(async (name, index) => {
            const feature = features[index]
            if (detailForm.ingredientSources[index] === 'manual' && name.trim() && feature) {
              await rememberIngredientFeature(name, feature)
            }
          }),
        )
      } catch {
        // 個体保存は完了済み。特徴量学習の失敗で再作成させない。
      }

      await refreshIndividualsAfterSave()
      if (generation === generationRef.current) {
        onCancel()
        setMessage('個体を保存しました。')
      }
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '個体を保存できませんでした。')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  function setIngredient(index: number, value: string, source: 'manual' | 'master') {
    if (!detailForm) return
    const ingredientNames = [...detailForm.ingredientNames] as DetailForm['ingredientNames']
    const ingredientSources = [...detailForm.ingredientSources]
    ingredientNames[index] = value
    ingredientSources[index] = source
    setDetailForm({ ...detailForm, ingredientNames, ingredientSources })
  }

  const selected = detailForm && selectedSpecies(detailForm.species, detailForm.form)
  const skillMatch = detailForm && matchMainSkillAgainstMaster({
    ocrRaw: detailForm.ocrMainSkillRaw,
    ocrValue: detailForm.mainSkill,
    species: detailForm.species,
    form: detailForm.form,
    nickname: detailForm.nickname,
  })

  const suggestedSkill = skillMatch?.reason === 'changeable' ? null : selected?.mainSkill

  const detailMatches = useMemo(
    () => (detailForm ? similarIndividuals(individuals, detailForm.nickname, detailForm.level) : []),
    [detailForm, individuals],
  )

  return (
    <section className="panel">
      <h2>取り込み</h2>
      <p>
        編成画面や個体詳細のスクリーンショットを端末内で読み取ります。画像は外部へ送らず、処理後に破棄します。ゲーム画像は画面に表示しません。
      </p>

      <fieldset className="choice-set">
        <legend>画面の種類</legend>
        <label className="choice">
          <input
            type="radio"
            name="screen-kind"
            checked={kind === 'party'}
            onChange={() => setKind('party')}
            disabled={state === 'running' || saving}
          />
          編成画面
        </label>
        <label className="choice">
          <input
            type="radio"
            name="screen-kind"
            checked={kind === 'detail'}
            onChange={() => setKind('detail')}
            disabled={state === 'running' || saving}
          />
          個体詳細
        </label>
      </fieldset>

      <div className="file-field">
        <input
          id="import-file"
          className="visually-hidden"
          type="file"
          accept="image/png,image/jpeg"
          disabled={state === 'running' || saving}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) {
              void processFile(file, kind)
            }
          }}
        />
        <label className="secondary-button file-button" htmlFor="import-file">
          PNG / JPEG を選ぶ
        </label>
      </div>
      {fileName ? <p className="hint">選択中: {fileName}</p> : null}

      <p className={`status status-${state === 'error' ? 'error' : state === 'review' ? 'ok' : 'idle'}`} role="status">
        {message}
      </p>
      {meta ? (
        <p className="hint">
          {meta.width}×{meta.height} / {meta.backend} / {Math.round(meta.elapsedMs)} ms
        </p>
      ) : null}

      {state === 'running' ? (
        <button type="button" className="secondary-button" onClick={onCancel}>
          中止
        </button>
      ) : null}

      {state === 'error' ? (
        <div className="button-row">
          <button
            type="button"
            className="primary-button"
            onClick={() => {
              if (fileRef.current) {
                void processFile(fileRef.current, kind)
              }
            }}
          >
            再試行
          </button>
          <button type="button" className="secondary-button" onClick={startManual}>
            手入力で続ける
          </button>
        </div>
      ) : null}

      {partySlots ? (
        <div className="stack-form">
          <label>
            編成名
            <input value={partyName} onChange={(event) => setPartyName(event.target.value)} />
          </label>
          {partySlots.map((slot, index) => {
            const matches = similarIndividuals(individuals, slot.displayName, slot.level)
            return (
              <fieldset key={`party-slot-${index + 1}`}>
                <legend>
                  {index + 1}枠（
                  {slot.occupancy === 'empty' ? '空き' : slot.occupancy === 'unread' ? '読み取り失敗' : '検出'}）
                </legend>
                <p className="hint">
                  名前: {statusLabel(slot.nameStatus)}
                  {slot.rawName ? ` / 読取「${slot.rawName}」` : ''}
                  {' / '}
                  Lv: {statusLabel(slot.levelStatus)}
                  {slot.rawLevel ? ` / 読取「${slot.rawLevel}」` : ''}
                </p>
                <label>
                  表示名
                  <input
                    value={slot.displayName}
                    onChange={(event) => {
                      const next = [...partySlots]
                      next[index] = { ...slot, displayName: event.target.value }
                      setPartySlots(next)
                    }}
                  />
                </label>
                <label>
                  Lv
                  <input
                    inputMode="decimal"
                    value={slot.level}
                    onChange={(event) => {
                      const next = [...partySlots]
                      next[index] = { ...slot, level: event.target.value }
                      setPartySlots(next)
                    }}
                  />
                </label>
                <label>
                  保存方法
                  <select
                    value={slot.action}
                    onChange={(event) => {
                      const next = [...partySlots]
                      next[index] = {
                        ...slot,
                        action: event.target.value as PartySlotForm['action'],
                      }
                      setPartySlots(next)
                    }}
                  >
                    <option value="create">新規作成</option>
                    <option value="link">既存個体に紐付け</option>
                    <option value="empty">空き枠</option>
                  </select>
                </label>
                {slot.action === 'link' ? (
                  <label>
                    既存個体
                    <select
                      value={slot.linkedId}
                      onChange={(event) => {
                        const next = [...partySlots]
                        next[index] = { ...slot, linkedId: event.target.value }
                        setPartySlots(next)
                      }}
                    >
                      <option value="">選択してください</option>
                      <IndividualSelectOptions individuals={individuals} matches={matches} />
                    </select>
                  </label>
                ) : null}
                {matches.length > 0 ? (
                  <p className="hint">同名だけで上書きしません。紐付ける場合は個体IDを選んでください。</p>
                ) : null}
              </fieldset>
            )
          })}
        </div>
      ) : null}

      {detailForm ? (
        <div className="stack-form">
          {detailForm.notes.map((note) => (
            <p className="hint" key={note}>
              {note}
            </p>
          ))}
          {dictionaryError && (
            <div className="error-banner" role="alert">
              <p>{dictionaryError} 食材は手入力できます。</p>
              <button type="button" className="secondary-button" onClick={retryDictionary} disabled={retrying || saving}>
                {retrying ? '再試行中…' : '食材辞書を再試行'}
              </button>
            </div>
          )}
          <label>
            表示名
            <input
              value={detailForm.nickname}
              onChange={(event) => setDetailForm({ ...detailForm, nickname: event.target.value })}
            />
          </label>
          <p className="hint">表示名の読取原文　{detailForm.rawName ?? '未検出'}</p>
          <SpeciesSuggestions
            evidence={speciesEvidence(detailForm)}
            species={detailForm.species}
            form={detailForm.form}
            onSelect={(species, form) => setDetailForm({ ...detailForm, species, form, speciesEdited: true })}
          />
          <div className="field-grid">
            <label>
              種族
              <input
                value={detailForm.species}
                onChange={(event) => setDetailForm({ ...detailForm, species: event.target.value, speciesEdited: true })}
              />
            </label>
            <label>
              フォルム
              <input
                value={detailForm.form}
                onChange={(event) => setDetailForm({ ...detailForm, form: event.target.value, speciesEdited: true })}
              />
            </label>
            <label>
              Lv
              <input
                inputMode="decimal"
                value={detailForm.level}
                onChange={(event) => setDetailForm({ ...detailForm, level: event.target.value })}
              />
            </label>
            <label>
              SP
              <input
                inputMode="decimal"
                value={detailForm.sp}
                onChange={(event) => setDetailForm({ ...detailForm, sp: event.target.value })}
              />
            </label>
            <label>
              タイプ
              <input
                value={detailForm.type}
                onChange={(event) => setDetailForm({ ...detailForm, type: event.target.value })}
              />
            </label>
            <label>
              得意
              <input
                value={detailForm.specialty}
                onChange={(event) => setDetailForm({ ...detailForm, specialty: event.target.value })}
              />
            </label>
            <label>
              性格
              <input
                value={detailForm.nature}
                onChange={(event) => setDetailForm({ ...detailForm, nature: event.target.value })}
              />
            </label>
          </div>
          <fieldset>
            <legend>食材</legend>
            {detailForm.ingredientNames.map((name, index) => {
              const candidate = detailForm.ingredientCandidates[index]
              const count = detailForm.ingredientCounts[index].trim()
              const slot = selected?.slots[index]
              const options = slot?.known ?? []
              const matching = options.filter((item) => !count || item.count === Number(count))
              const confirmed = name.trim() && detailForm.ingredientSources[index] !== 'linked'
              return (
                <div className="ingredient-row" key={`import-ingredient-${index + 1}`}>
                  <label>
                    食材{index + 1}
                    <input
                      value={name}
                      onChange={(event) => setIngredient(index, event.target.value, 'manual')}
                    />
                  </label>
                  <label>
                    個数
                    <input
                      inputMode="decimal"
                      value={detailForm.ingredientCounts[index]}
                      onChange={(event) => {
                        const next = [...detailForm.ingredientCounts] as DetailForm['ingredientCounts']
                        next[index] = event.target.value
                        setDetailForm({ ...detailForm, ingredientCounts: next })
                      }}
                    />
                  </label>
                  <p className="hint">
                    {confirmed ? '確認済み' : candidate || matching.length ? '候補あり・未採用' : '候補なし・要確認'}
                    {candidate && `　画像候補「${candidate}」`}
                    {name && detailForm.ingredientSources[index] === 'linked' && '　既存個体から入力・要確認'}
                  </p>
                  {candidate && candidate !== name && (
                    <button type="button" className="secondary-button" onClick={() => setIngredient(index, candidate, 'manual')}>
                      候補「{candidate}」を使う
                    </button>
                  )}
                  {options.length > 0 && (
                    <p className="hint">
                      {selected?.species}の{index === 0 ? '初期' : `Lv.${index * 30}`}候補{slot?.customizable && '（変更可能）'}　
                      {options.map((option) => `${option.name} ×${option.count}`).join('、')}
                      {!matching.length && '（入力した個数と不一致）'}
                    </p>
                  )}
                  {matching.map((option) => option.name !== name && option.name !== candidate && (
                    <button
                      type="button"
                      className="secondary-button"
                      key={option.name}
                      onClick={() => setIngredient(index, option.name, 'master')}
                    >
                      種族候補から「{option.name}」を使う
                    </button>
                  ))}
                </div>
              )
            })}
          </fieldset>
          {skillMatch?.notes.map((note) => <p className="hint" key={note}>{note}</p>)}
          {detailForm.ocrMainSkillValue && detailForm.ocrMainSkillValue !== detailForm.ocrMainSkillRaw && (
            <p className="hint">メインスキルの識別名　{detailForm.ocrMainSkillValue}</p>
          )}
          <div className="field-grid">
            <MainSkillInput
              species={detailForm.species}
              form={detailForm.form}
              value={detailForm.mainSkill}
              onChange={(value) => setDetailForm({ ...detailForm, mainSkill: value, skillFromMaster: false })}
            />
            {suggestedSkill && suggestedSkill !== detailForm.mainSkill && (
              <button
                type="button"
                className="secondary-button"
                onClick={() => setDetailForm({ ...detailForm, mainSkill: suggestedSkill, skillFromMaster: true })}
              >
                候補「{suggestedSkill}」を使う
              </button>
            )}
            <label>
              メインスキルLv
              <input
                inputMode="decimal"
                value={detailForm.mainSkillLevel}
                onChange={(event) => setDetailForm({ ...detailForm, mainSkillLevel: event.target.value })}
              />
            </label>
          </div>
          <fieldset>
            <legend>サブスキル</legend>
            {detailForm.subskills.map((name, index) => (
              <label key={`import-subskill-${index + 1}`}>
                Lv.{SUBSKILL_UNLOCK_LEVELS[index]}
                <input
                  value={name}
                  onChange={(event) => {
                    const next = [...detailForm.subskills]
                    next[index] = event.target.value
                    setDetailForm({ ...detailForm, subskills: next })
                  }}
                />
              </label>
            ))}
          </fieldset>
          <label>
            保存方法
            <select
              value={detailForm.action}
              onChange={(event) =>
                setDetailForm({
                  ...detailForm,
                  action: event.target.value as DetailForm['action'],
                })
              }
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
                    const baseline = detailBaselineRef.current ?? detailForm
                    setDetailForm(clearLinkedAutofill(detailForm, baseline, lastLinkedRef.current))
                    lastLinkedRef.current = null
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
      ) : null}

      {saveError ? (
        <div className="error-banner" role="alert">
          <p>{saveError}</p>
        </div>
      ) : null}

      {partySlots || detailForm ? (
        <div className="button-row">
          <button
            type="button"
            className="primary-button"
            disabled={saving}
            onClick={() => {
              if (partySlots) {
                void saveParty()
              } else {
                void saveDetail()
              }
            }}
          >
            {saving ? '保存しています…' : '保存'}
          </button>
          <button type="button" className="secondary-button" onClick={onCancel} disabled={saving}>
            キャンセル
          </button>
        </div>
      ) : null}
    </section>
  )
}
