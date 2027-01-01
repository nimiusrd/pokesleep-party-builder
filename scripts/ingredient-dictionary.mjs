import { deepStrictEqual } from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import Ajv from 'ajv/dist/2020.js'

async function readData(file) {
  return JSON.parse(await readFile(new URL(`../src/data/${file}`, import.meta.url), 'utf8'))
}

export async function buildIngredientDictionary() {
  const source = await readData('ingredient-features.json')
  const schema = await readData('schema/ingredient-features.schema.json')
  const validate = new Ajv().compile(schema)
  if (!validate(source)) {
    throw new Error(`ingredient-features.json: ${JSON.stringify(validate.errors)}`)
  }
  const { descriptor, matching } = source
  deepStrictEqual(descriptor, {
    algorithm: 'rgb-difference-direction-histogram',
    backgroundRgb: [255, 252, 231],
    difference: 'background-minus-pixel',
    binsPerChannel: 5,
    range: [-0.25, 1],
    outOfRange: 'discard',
    index: '25*r + 5*g + b',
    weight: 'squared-l2-norm',
    normalization: 'sqrt-then-l2',
    dimensions: 125,
    quantization: 'uint8',
    scale: 255,
  }, 'Unsupported ingredient feature descriptor')
  deepStrictEqual(matching, { metric: 'cosine', aggregation: 'max', suggestedThreshold: 0.985 })
  for (const [name, vectors] of Object.entries(source.ingredients)) {
    if (!name.trim() || vectors.some((vector) => vector.every((value) => value === 0))) {
      throw new Error('ingredient-features.json contains a blank key or empty feature')
    }
  }
  for (const name of Object.keys(source.samples ?? {})) {
    if (!Object.hasOwn(source.ingredients, name)) {
      throw new Error('ingredient-features.json contains a sample without an ingredient')
    }
  }
  return {
    ...(source.samples && { samples: source.samples }),
    version: source.schemaVersion,
    feature: 'bg-diff-direction-hist-125',
    background: descriptor.backgroundRgb,
    binsPerChannel: descriptor.binsPerChannel,
    threshold: matching.suggestedThreshold,
    ingredients: source.ingredients,
  }
}
