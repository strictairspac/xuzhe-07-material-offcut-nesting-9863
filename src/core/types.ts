export type InputValue = string | number
export type Field = { key: string; label: string; type: 'number' | 'text' | 'select'; unit?: string; min?: number; max?: number; step?: number; options?: string[] }
export type Item = { id: string; name: string; group: string; values: Record<string, InputValue>; note: string }
export type Scenario = { name: string; description: string; values: Record<string, InputValue>; boardIds?: string[] }
export type Tone = 'good' | 'warn' | 'neutral'
export type Finding = { id: string; title: string; detail: string; value: string; tone: Tone }
export type Metric = { label: string; value: string; detail: string }
export type Mark = { label: string; value: number; limit?: number; group?: string }
export type Plot = { title: string; unit: string; marks: Mark[]; variant: 'bars' | 'line' | 'range' | 'matrix' | 'stack' }
export type Result = { headline: string; summary: string; metrics: Metric[]; findings: Finding[]; plot: Plot }
export type Parameters = Record<string, InputValue>

export type Role = 'operator' | 'reviewer' | 'reader'
export type Snapshot = { id: string; at: string; scenario: string; parameters: Parameters; inputs: string[]; result: Result }
export type Handoff = { runId: string; at: string; note: string }

/** 余板规格：库管量取的单板净尺（mm），试排时再扣每边修边与锯缝。 */
export type BoardStock = { id: string; name: string; width: number; height: number; material?: string }

/** 对纹组：同组零件必须从同一块余板上开出。 */
export type GrainGroup = { id: string; label: string; itemIds: string[] }

/** 套别：交付与排料的最小整套单位。 */
export type CutSet = {
  id: string
  name: string
  category: string
  itemIds: string[]
  grainGroups: GrainGroup[]
  note?: string
}

/** 单个零件在某块板上的开料位置（坐标为相对板左上角的绝对坐标）。 */
export type Placement = {
  itemId: string
  itemName: string
  boardId: string
  x: number
  y: number
  width: number
  height: number
  rotated: boolean
  cutOrder: number
}

/** 一块板上属于某一套的排版结果。 */
export type BoardLayout = {
  boardId: string
  boardName: string
  width: number
  height: number
  trim: number
  placements: Placement[]
}

/** 一套零件的试排结论：ok=false 时整套留待排，boards 为空、试占已回滚。 */
export type SetTrial = {
  setId: string
  ok: boolean
  reason: string
  unplaced: string[]
  itemCount: number
  placedCount: number
  area: number
  boards: BoardLayout[]
}

/** 一次按套试排的完整演算记录。 */
export type TrialRecord = {
  id: string
  at: string
  scenario: string
  parameters: Parameters
  boardIds: string[]
  setIds: string[]
  results: SetTrial[]
  result: Result
}

/** 交接单中一套的在单状态。 */
export type OrderSetStatus = 'active' | 'withdrawn'
export type OrderSetEntry = {
  setId: string
  status: OrderSetStatus
  plan: SetTrial
  withdrawnAt?: string
  withdrawalId?: string
}

/** 锯房交接单：签发后整套退出待排；开锯前可整套撤回，旧单保留撤回标记。 */
export type HandoffOrder = {
  id: string
  no: string
  trialId: string
  at: string
  note: string
  status: 'issued' | 'cutting'
  cuttingAt?: string
  sets: OrderSetEntry[]
}

/** 撤回操作流水（含幂等请求号），失败不落库、可重试。 */
export type WithdrawalRecord = {
  id: string
  requestId: string
  orderId: string
  orderNo: string
  setId: string
  setName: string
  at: string
}

export type State = {
  items: Item[]
  runs: Snapshot[]
  handoffs: Handoff[]
  role: Role
  sets: CutSet[]
  boards: BoardStock[]
  pendingSetIds: string[]
  trials: TrialRecord[]
  orders: HandoffOrder[]
  withdrawals: WithdrawalRecord[]
}

export type WithdrawOutcome =
  | { ok: true; changed: boolean; outcome: 'applied' | 'already-withdrawn' | 'replayed'; record?: WithdrawalRecord }
  | { ok: false; error: string }
