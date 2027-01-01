import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, it } from 'vitest'
import App from './App.tsx'
import { createDemoRepository } from './demo.ts'
import { DEFAULT_EVALUATION_SETTINGS, loadEvaluationSettings, saveEvaluationSettings } from './domain/evaluationSettings.ts'
import { createEmptyDraft } from './domain/individual.ts'
import { indexedDbRepository } from './storage/repository.ts'

it('isolates the interactive sample, including parties and evaluation settings, and resets it on restart', async () => {
  const user = userEvent.setup()
  const original = await indexedDbRepository.createIndividual({ ...createEmptyDraft(), nickname: '手持ちの個体' })
  const settings = { ...DEFAULT_EVALUATION_SETTINGS, partyTargetLevel: 35 }
  saveEvaluationSettings(settings)

  const demo = await createDemoRepository()
  const individuals = await demo.listIndividuals()
  expect(individuals).toHaveLength(8)
  render(
    <MemoryRouter initialEntries={['/demo/roster']} basename="/demo">
      <App repository={demo} demo />
    </MemoryRouter>,
  )
  expect(await screen.findByText('ひかり')).toBeVisible()
  expect(screen.queryByText('手持ちの個体')).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: 'ひかりの同種を比較' })).toHaveAttribute('href', '/demo/compare?from=demo-01')
  expect(screen.getByText('判定保留')).toBeVisible()
  await user.click(screen.getByRole('button', { name: '評価設定' }))
  expect(screen.getByRole('radio', { name: '実用' })).toBeChecked()
  await user.click(screen.getByRole('radio', { name: '完成' }))
  await user.click(screen.getByRole('button', { name: '仮の編成' }))
  expect(screen.getByLabelText('目標Lv')).toHaveValue('60')
  await user.click(screen.getByRole('radio', { name: '現在' }))
  expect(loadEvaluationSettings()).toEqual(settings)

  await user.click(screen.getByText('サンプル'))
  const backup = screen.getByRole('link', { name: 'バックアップ' })
  expect(backup).toBeVisible()
  expect(backup).toHaveAttribute('href', '/demo/backup')
  await user.click(backup)
  expect(backup).not.toBeVisible()
  expect(await screen.findByText(/現在の保存: 個体 8 件、編成 1 件/)).toBeVisible()

  await demo.deleteIndividual(individuals[0].id)
  expect((await demo.listParties())[0].slots[0]).toBeNull()
  expect(await indexedDbRepository.listIndividuals()).toEqual([original])
  expect(await indexedDbRepository.listParties()).toEqual([])
  const restarted = await createDemoRepository()
  expect(await restarted.listIndividuals()).toEqual(individuals)
  expect((await restarted.listParties())[0].slots[0]).toEqual(individuals[0].id)
})
