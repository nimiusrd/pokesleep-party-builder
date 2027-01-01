import { SPECIES_OPTIONS } from '../domain/individualOptions.ts'
import { changeSpecies, type SpeciesFields } from '../domain/speciesTraits.ts'
import { SearchSelect } from './SearchSelect.tsx'

type Props = {
  fields: SpeciesFields
  traits: { formOptions: string[]; hasRegularForm: boolean }
  onChange: (changes: Pick<SpeciesFields, 'species' | 'form'>) => void
}

export function SpeciesSelect({ fields, traits, onChange }: Props) {
  return (
    <>
      <SearchSelect
        label="種族"
        wrapValue
        value={fields.species}
        options={SPECIES_OPTIONS}
        onChange={(species) => onChange(changeSpecies(fields, species))}
      />
      {(traits.formOptions.length > 0 || fields.form) && (
        <SearchSelect
          label="フォルム"
          wrapValue
          value={fields.form}
          options={traits.formOptions}
          emptyLabel={traits.hasRegularForm ? '通常' : undefined}
          onChange={(form) => onChange({ species: fields.species, form })}
        />
      )}
    </>
  )
}
