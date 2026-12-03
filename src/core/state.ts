import { fields } from '../domain/records'
import { controls } from '../domain/controls'
import {
  applyCutting,
  applyIssue,
  applyWithdrawal,
  collectOccupied,
  createInitialState,
  makeOrderNo,
} from '../domain/orders'
import { planSetTrial, summarizeTrial } from '../domain/nesting'
import { readState, writeState } from './storage'
import { createSnapshot } from './snapshots'
import { validateFields } from './validation'
import type { Item, Parameters, State, WithdrawOutcome } from './types'

export function createWorkspace() {
  let current: State = readState() ?? createInitialState()
  const observers = new Set<() => void>()

  function commit(next: State) {
    const error = writeState(next)
    if (!error) {
      current = next
      for (const refresh of observers) refresh()
    }
    return error
  }

  return {
    state: () => current,
    subscribe(refresh: () => void) {
      observers.add(refresh)
      return () => { observers.delete(refresh) }
    },
    role(role: State['role']) { return commit({ ...current, role }) },
    save(source: Item) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      const item = { ...source, name: source.name.trim(), group: source.group.trim(), values: { ...source.values } }
      if (!item.name || !item.group) return '请填写记录名称和分组。'
      const error = validateFields(fields, item.values)
      if (error) return error
      if (!item.id) return commit({ ...current, items: [...current.items, { ...item, id: crypto.randomUUID() }] })
      return commit({ ...current, items: current.items.map(existing => existing.id === item.id ? item : existing) })
    },
    remove(id: string) {
      if (current.role !== 'operator') return '当前身份仅可查看原始记录。'
      return commit({ ...current, items: current.items.filter(item => item.id !== id) })
    },
    run(parameters: Parameters, scenario: string, selected: string[]) {
      if (current.role === 'reader') return '访客仅可查看已有结论。'
      const items = current.items.filter(item => selected.includes(item.id))
      if (!items.length) return '请至少选择一条记录。'
      const error = validateFields(controls, parameters)
      if (error) return error
      try {
        const run = createSnapshot(items, parameters, scenario)
        return commit({ ...current, runs: [run, ...current.runs] })
      } catch {
        return '演算未完成，请检查当前输入和参数。'
      }
    },
    sign(runId: string, note: string) {
      if (current.role !== 'reviewer') return '请切换到复核员后签发。'
      if (!note.trim()) return '请填写交接说明。'
      if (!current.runs.some(run => run.id === runId)) return '这份演算记录已经不存在。'
      if (current.handoffs.some(handoff => handoff.runId === runId)) return '这份记录已签发。'
      const handoffs = [{ runId, at: new Date().toISOString(), note: note.trim() }, ...current.handoffs]
      return commit({ ...current, handoffs })
    },

    /** 余板试排：按套选件、一次多板、对纹同板、凑不齐整套回滚留待排。 */
    planSets(input: { scenario: string; parameters: Parameters; setIds: string[]; boardIds: string[] }) {
      if (current.role === 'reader') return '访客仅可查看已有试排结论。'
      const setIds = [...new Set(input.setIds)]
      const boardIds = [...new Set(input.boardIds)]
      if (!setIds.length) return '请至少选择一套零件。'
      if (!boardIds.length) return '请至少选择一块余板。'
      const error = validateFields(controls, input.parameters)
      if (error) return error

      const sets = current.sets.filter(set => setIds.includes(set.id))
      const boards = current.boards.filter(board => boardIds.includes(board.id))
      if (!sets.length) return '所选套别不存在，请重新按套选件。'
      if (!boards.length) return '所选余板不存在，请重新选择板料。'

      try {
        const kerf = Math.max(0, Number(input.parameters.kerf) || 0)
        const trim = Math.max(0, Number(input.parameters.trim) || 0)
        const results = planSetTrial({
          sets,
          items: current.items,
          boards,
          kerf,
          trim,
          occupied: collectOccupied(current),
        })
        const trial = {
          id: crypto.randomUUID(),
          at: new Date().toISOString(),
          scenario: input.scenario,
          parameters: { ...input.parameters },
          boardIds,
          setIds,
          results,
          result: summarizeTrial(sets, boards, results, input.parameters),
        }
        return commit({ ...current, trials: [trial, ...current.trials] })
      } catch {
        return '试排未完成，请检查套别、板料尺寸和锯缝参数。'
      }
    },

    /** 签发交接单：凑齐的整套退出待排，未凑齐的继续留待排。 */
    issueOrder(trialId: string, note: string): string {
      if (current.role !== 'reviewer') return '请切换到复核员后签发交接单。'
      const trial = current.trials.find(candidate => candidate.id === trialId)
      if (!trial) return '这份试排记录已经不存在。'
      const at = new Date()
      const result = applyIssue(current, {
        id: crypto.randomUUID(),
        no: makeOrderNo(at, current.orders.length),
        at: at.toISOString(),
        note,
        trial,
      })
      if ('error' in result) return result.error
      const error = commit(result.state)
      return error
    },

    /** 开锯登记：开锯后该单不能再撤回套。 */
    markCutting(orderId: string): string {
      if (current.role === 'reader') return '访客仅可查看交接单。'
      const result = applyCutting(current, orderId, new Date().toISOString())
      if ('error' in result) return result.error
      if (!result.changed) return ''
      return commit(result.state)
    },

    /**
     * 撤回一整套：原子迁移；提交失败时原单与待排均不变，可用同一请求重试。
     * 重试幂等，且只影响指定旧单，不会撤掉后来重签的新单。
     */
    withdrawSet(orderId: string, setId: string, requestId?: string): WithdrawOutcome {
      if (current.role === 'reader') return { ok: false, error: '访客仅可查看交接单。' }
      const command = {
        orderId,
        setId,
        requestId: requestId || crypto.randomUUID(),
        withdrawalId: crypto.randomUUID(),
        at: new Date().toISOString(),
      }
      const transition = applyWithdrawal(current, command)
      if (!transition.ok) return { ok: false, error: transition.error }
      if (!transition.changed) {
        return { ok: true, changed: false, outcome: transition.outcome, record: transition.record }
      }
      const error = commit(transition.state)
      if (error) return { ok: false, error }
      return { ok: true, changed: true, outcome: 'applied', record: transition.record }
    },
  }
}

export const workspace = createWorkspace()
