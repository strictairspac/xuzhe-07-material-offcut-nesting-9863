import { meta } from './workspace'
import { seedRecords } from '../domain/records'
import { seedBoards, seedSets } from '../domain/sets'
import { reconcilePending } from '../domain/orders'
import type { State } from './types'

const key = meta.slug + ':workspace:v1'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

/** 把旧版（只有 items/runs/handoffs/role）或部分字段的存档补齐为当前结构。 */
export function normalizeState(data: Record<string, unknown>): State | undefined {
  if (!Array.isArray(data.items) || !Array.isArray(data.runs) || !Array.isArray(data.handoffs)) return undefined
  if (!['operator', 'reviewer', 'reader'].includes(String(data.role))) return undefined

  const items = (data.items as State['items']).filter(isRecord) as State['items']
  const runs = data.runs as State['runs']
  const handoffs = data.handoffs as State['handoffs']
  const sets = Array.isArray(data.sets) && (data.sets as unknown[]).length
    ? (data.sets as State['sets']).filter(isRecord) as State['sets']
    : structuredClone(seedSets)
  const boards = Array.isArray(data.boards) && (data.boards as unknown[]).length
    ? (data.boards as State['boards']).filter(isRecord) as State['boards']
    : structuredClone(seedBoards)
  const trials = Array.isArray(data.trials) ? data.trials as State['trials'] : []
  const orders = Array.isArray(data.orders) ? data.orders as State['orders'] : []
  const withdrawals = Array.isArray(data.withdrawals) ? data.withdrawals as State['withdrawals'] : []
  const storedPending = Array.isArray(data.pendingSetIds) ? data.pendingSetIds as string[] : sets.map(set => set.id)

  const state: State = {
    items: items.length ? items : structuredClone(seedRecords),
    runs,
    handoffs,
    role: data.role as State['role'],
    sets,
    boards,
    pendingSetIds: storedPending,
    trials,
    orders,
    withdrawals,
  }
  state.pendingSetIds = reconcilePending(state)
  return state
}

export function readState(): State | undefined {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return undefined
    const data = JSON.parse(raw)
    if (!isRecord(data)) return undefined
    return normalizeState(data)
  } catch {
    return undefined
  }
}

export function writeState(state: State) {
  try {
    localStorage.setItem(key, JSON.stringify(state))
    return ''
  } catch {
    return '浏览器无法保存本次更改，请释放存储空间后重试，或先导出交接凭证。'
  }
}

export const storageKey = key
