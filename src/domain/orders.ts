import type {
  HandoffOrder,
  OrderSetEntry,
  State,
  TrialRecord,
  WithdrawalRecord,
} from '../core/types'
import { seedRecords } from './records'
import { seedBoards, seedSets } from './sets'

/** 首次打开时的完整演示状态：所有预置套别都在待排队列。 */
export function createInitialState(): State {
  return {
    items: structuredClone(seedRecords),
    runs: [],
    handoffs: [],
    role: 'operator',
    sets: structuredClone(seedSets),
    boards: structuredClone(seedBoards),
    pendingSetIds: seedSets.map(set => set.id),
    trials: [],
    orders: [],
    withdrawals: [],
  }
}

/** 当前仍在某张交接单上（未撤回）的套别。 */
export function activeSetIds(state: State): Set<string> {
  const ids = new Set<string>()
  for (const order of state.orders) {
    for (const entry of order.sets) {
      if (entry.status === 'active') ids.add(entry.setId)
    }
  }
  return ids
}

/** 校正待排队列：去掉已在单的套，补回定义中未在单的套（幂等、不重复）。 */
export function reconcilePending(state: State): string[] {
  const active = activeSetIds(state)
  const known = new Set(state.sets.map(set => set.id))
  const queue = state.pendingSetIds.filter(id => known.has(id) && !active.has(id))
  for (const set of state.sets) {
    if (!active.has(set.id) && !queue.includes(set.id)) queue.push(set.id)
  }
  return queue
}

/** 汇总所有在单套别的已占板面矩形，供新试排避让。 */
export function collectOccupied(state: State): { boardId: string; rect: { x: number; y: number; width: number; height: number } }[] {
  const occupied: { boardId: string; rect: { x: number; y: number; width: number; height: number } }[] = []
  for (const order of state.orders) {
    for (const entry of order.sets) {
      if (entry.status !== 'active') continue
      for (const board of entry.plan.boards) {
        for (const placement of board.placements) {
          occupied.push({
            boardId: board.boardId,
            rect: { x: placement.x, y: placement.y, width: placement.width, height: placement.height },
          })
        }
      }
    }
  }
  return occupied
}

export function makeOrderNo(at: Date, orderCount: number): string {
  const ymd = `${at.getFullYear()}${String(at.getMonth() + 1).padStart(2, '0')}${String(at.getDate()).padStart(2, '0')}`
  return `JJ-${ymd}-${String(orderCount + 1).padStart(3, '0')}`
}

export type IssueCommand = {
  id: string
  no: string
  at: string
  note: string
  trial: TrialRecord
}

/**
 * 签发：只把试排中「凑齐且仍在待排」的套写入新交接单；
 * 未凑齐的套不进单，继续留在待排。
 */
export function applyIssue(state: State, command: IssueCommand): { state: State; order: HandoffOrder; issuedSetIds: string[] } | { error: string } {
  const trialOnOrder = state.orders.some(order => order.trialId === command.trial.id)
  if (trialOnOrder) return { error: '这份试排已经签发过交接单，不能重复签发。' }
  if (!command.note.trim()) return { error: '请填写交接说明。' }

  const pending = new Set(state.pendingSetIds)
  const entries: OrderSetEntry[] = command.trial.results
    .filter(result => result.ok && pending.has(result.setId))
    .map(result => ({ setId: result.setId, status: 'active' as const, plan: result }))

  if (!entries.length) return { error: '没有仍在待排且整套凑齐的套可签发；凑不齐的套会继续留待排。' }

  const order: HandoffOrder = {
    id: command.id,
    no: command.no,
    trialId: command.trial.id,
    at: command.at,
    note: command.note.trim(),
    status: 'issued',
    sets: entries,
  }
  const issued = entries.map(entry => entry.setId)
  const next: State = {
    ...state,
    orders: [order, ...state.orders],
    pendingSetIds: state.pendingSetIds.filter(id => !issued.includes(id)),
  }
  return { state: next, order, issuedSetIds: issued }
}

export type WithdrawCommand = {
  orderId: string
  setId: string
  requestId: string
  withdrawalId: string
  at: string
}

export type WithdrawTransition =
  | { ok: true; changed: boolean; outcome: 'applied' | 'already-withdrawn' | 'replayed'; record?: WithdrawalRecord; state: State }
  | { ok: false; error: string }

/**
 * 撤回整套（纯状态迁移，便于重试与单测）：
 * - 只作用于指定交接单上的指定套，绝不触碰后来重签的其他单；
 * - 同 requestId 已成功处理过 → 幂等回放；
 * - 该套已撤回 → 原样返回，不重复放回、不重复记流水；
 * - 已开锯 / 单或套不存在 → 失败且状态不变，可重试。
 */
export function applyWithdrawal(state: State, command: WithdrawCommand): WithdrawTransition {
  const order = state.orders.find(candidate => candidate.id === command.orderId)
  if (!order) return { ok: false, error: '交接单不存在或已被移除。' }
  const entry = order.sets.find(candidate => candidate.setId === command.setId)
  if (!entry) return { ok: false, error: '这张交接单上没有该套，无法撤回。' }

  const replayed = state.withdrawals.find(record => record.requestId === command.requestId)
  if (replayed) {
    return { ok: true, changed: false, outcome: 'replayed', record: replayed, state }
  }
  if (order.status === 'cutting') {
    return { ok: false, error: '交接单已经开锯，开锯后不能撤回整套。' }
  }
  if (entry.status === 'withdrawn') {
    return { ok: true, changed: false, outcome: 'already-withdrawn', state }
  }
  const setName = state.sets.find(set => set.id === command.setId)?.name ?? command.setId
  const record: WithdrawalRecord = {
    id: command.withdrawalId,
    requestId: command.requestId,
    orderId: order.id,
    orderNo: order.no,
    setId: command.setId,
    setName,
    at: command.at,
  }
  const nextOrders = state.orders.map(candidate => candidate.id !== order.id
    ? candidate
    : {
        ...candidate,
        sets: candidate.sets.map(item => item.setId === entry.setId
          ? { ...item, status: 'withdrawn' as const, withdrawnAt: command.at, withdrawalId: record.id }
          : item),
      })
  // 回到待排：add-if-absent，重试不会重复放回。
  const pendingSetIds = state.pendingSetIds.includes(command.setId)
    ? state.pendingSetIds
    : [...state.pendingSetIds, command.setId]

  return {
    ok: true,
    changed: true,
    outcome: 'applied',
    record,
    state: { ...state, orders: nextOrders, pendingSetIds, withdrawals: [record, ...state.withdrawals] },
  }
}

/** 标记交接单开锯；已开锯则幂等无变化。 */
export function applyCutting(state: State, orderId: string, at: string): { state: State; changed: boolean } | { error: string } {
  const order = state.orders.find(candidate => candidate.id === orderId)
  if (!order) return { error: '交接单不存在或已被移除。' }
  if (order.status === 'cutting') return { state, changed: false }
  return {
    changed: true,
    state: {
      ...state,
      orders: state.orders.map(candidate => candidate.id === orderId
        ? { ...candidate, status: 'cutting' as const, cuttingAt: at }
        : candidate),
    },
  }
}
