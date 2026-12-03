import type {
  BoardLayout,
  BoardStock,
  CutSet,
  Item,
  Metric,
  Parameters,
  Placement,
  Result,
  SetTrial,
} from '../core/types'

type Rect = { x: number; y: number; width: number; height: number }
type Orientation = { width: number; height: number; rotated: boolean }
type Choice = {
  rect: Rect
  width: number
  height: number
  rotated: boolean
  short: number
  long: number
  boardIndex: number
}
type BoardRuntime = { spec: BoardStock; spaces: Rect[]; placements: Placement[] }
type Block = { key: string; label: string; items: Item[]; group: boolean }
export type OccupiedRect = { boardId: string; rect: Rect }

function dimensions(item: Item) {
  return {
    width: Math.max(0, Number(item.values.width) || 0),
    height: Math.max(0, Number(item.values.height) || 0),
    locked: item.values.grain === '锁定长边',
  }
}

function orientationsOf(width: number, height: number, locked: boolean): Orientation[] {
  const list: Orientation[] = [{ width, height, rotated: false }]
  if (!locked && width !== height && width > 0 && height > 0) {
    list.push({ width: height, height: width, rotated: true })
  }
  return list
}

/** 与单板首件排版一致的择优：短边余量 → 长边余量 → 坐标。 */
function choose(spaces: Rect[], width: number, height: number, locked: boolean): Omit<Choice, 'boardIndex'> | undefined {
  return spaces
    .flatMap(rect => orientationsOf(width, height, locked).filter(value => value.width <= rect.width && value.height <= rect.height).map(value => {
      const across = rect.width - value.width
      const down = rect.height - value.height
      return { rect, ...value, short: Math.min(across, down), long: Math.max(across, down) }
    }))
    .sort((a, b) => a.short - b.short || a.long - b.long || a.rect.y - b.rect.y || a.rect.x - b.rect.x)[0]
}

/** 直切矩形分割并预留锯缝；较长方向让右侧余料通高，保持互不重叠。 */
function cut(choice: Pick<Choice, 'rect' | 'width' | 'height'>, kerf: number): Rect[] {
  const { rect, width, height } = choice
  const horizontal = rect.width - width - kerf
  const vertical = rect.height - height - kerf
  const right: Rect = { x: rect.x + width + kerf, y: rect.y, width: horizontal, height }
  const bottom: Rect = { x: rect.x, y: rect.y + height + kerf, width, height: vertical }
  if (horizontal > vertical) right.height = rect.height
  else bottom.width = rect.width
  return [right, bottom].filter(space => space.width > 0 && space.height > 0)
}

/** 从一块自由矩形集合中挖掉已被在单套占用的矩形，切分为互不重叠的小矩形。 */
export function subtractBlocker(spaces: Rect[], blocker: Rect): Rect[] {
  const out: Rect[] = []
  for (const rect of spaces) {
    const ix = Math.max(rect.x, blocker.x)
    const iy = Math.max(rect.y, blocker.y)
    const ix2 = Math.min(rect.x + rect.width, blocker.x + blocker.width)
    const iy2 = Math.min(rect.y + rect.height, blocker.y + blocker.height)
    if (ix >= ix2 || iy >= iy2) {
      out.push(rect)
      continue
    }
    const overlap: Rect = { x: ix, y: iy, width: ix2 - ix, height: iy2 - iy }
    const pieces: Rect[] = [
      { x: rect.x, y: rect.y, width: overlap.x - rect.x, height: rect.height },
      { x: overlap.x + overlap.width, y: rect.y, width: rect.x + rect.width - (overlap.x + overlap.width), height: rect.height },
      { x: overlap.x, y: rect.y, width: overlap.width, height: overlap.y - rect.y },
      { x: overlap.x, y: overlap.y + overlap.height, width: overlap.width, height: rect.y + rect.height - (overlap.y + overlap.height) },
    ]
    out.push(...pieces.filter(piece => piece.width > 0 && piece.height > 0))
  }
  return out
}

function chooseAcrossBoards(boards: BoardRuntime[], item: Item): Choice | undefined {
  const { width, height, locked } = dimensions(item)
  const candidates: Choice[] = []
  boards.forEach((board, boardIndex) => {
    const fit = choose(board.spaces, width, height, locked)
    if (fit) candidates.push({ ...fit, boardIndex })
  })
  return candidates.sort((a, b) =>
    a.short - b.short || a.long - b.long || a.rect.y - b.rect.y || a.rect.x - b.rect.x || a.boardIndex - b.boardIndex,
  )[0]
}

/** 在指定板上摆放一件；返回新的板运行态（不修改入参）。 */
function placeItemOnBoard(board: BoardRuntime, item: Item, kerf: number): { board: BoardRuntime; placement: Omit<Placement, 'cutOrder'> } | undefined {
  const { width, height, locked } = dimensions(item)
  const fit = choose(board.spaces, width, height, locked)
  if (!fit) return undefined
  const spaces = [...board.spaces.filter(rect => rect !== fit.rect), ...cut(fit, kerf)]
  const placement: Omit<Placement, 'cutOrder'> = {
    itemId: item.id,
    itemName: item.name,
    boardId: board.spec.id,
    x: fit.rect.x,
    y: fit.rect.y,
    width: fit.width,
    height: fit.height,
    rotated: fit.rotated,
  }
  return { board: { ...board, spaces, placements: [...board.placements, { ...placement, cutOrder: 0 }] }, placement }
}

/** 把一个对纹组整体排到同一块板上（组内逐件贪心，失败即返回 undefined）。 */
function placeGroupOnBoard(board: BoardRuntime, members: Item[], kerf: number): BoardRuntime | undefined {
  let current: BoardRuntime = { ...board, spaces: [...board.spaces], placements: [...board.placements] }
  for (const item of members) {
    const result = placeItemOnBoard(current, item, kerf)
    if (!result) return undefined
    current = result.board
  }
  return current
}

function itemArea(item: Item): number {
  const { width, height } = dimensions(item)
  return width * height
}

function blockArea(block: Block): number {
  return Math.max(...block.items.map(itemArea), 0)
}

function buildBlocks(set: CutSet, byId: Map<string, Item>): { blocks: Block[]; missing: string[] } {
  const missing = set.itemIds.filter(id => !byId.has(id))
  const grouped = new Set<string>()
  const blocks: Block[] = []
  for (const group of set.grainGroups) {
    const members = group.itemIds.map(id => byId.get(id)).filter((item): item is Item => Boolean(item))
    group.itemIds.forEach(id => grouped.add(id))
    if (members.length) {
      blocks.push({
        key: group.id,
        label: group.label,
        group: true,
        items: [...members].sort((a, b) => itemArea(b) - itemArea(a) || a.id.localeCompare(b.id)),
      })
    }
  }
  for (const id of set.itemIds) {
    if (grouped.has(id)) continue
    const item = byId.get(id)
    if (item) blocks.push({ key: 'solo-' + id, label: item.name, group: false, items: [item] })
  }
  blocks.sort((a, b) => blockArea(b) - blockArea(a) || a.key.localeCompare(b.key))
  return { blocks, missing }
}

type PlanOneResult = SetTrial & { runtime?: BoardRuntime[] }

/**
 * 单套原子试排：成功则把占用提交回 boards；失败则回滚该套所有试占，
 * 板面恢复到试排前状态，留给后续套别使用。
 */
function planOneSet(set: CutSet, byId: Map<string, Item>, boards: BoardRuntime[], kerf: number, trim: number): SetTrial {
  const { blocks, missing } = buildBlocks(set, byId)
  const totalCount = set.itemIds.length
  const area = set.itemIds.reduce((sum, id) => {
    const item = byId.get(id)
    return sum + (item ? itemArea(item) : 0)
  }, 0)

  if (missing.length) {
    return {
      setId: set.id, ok: false,
      reason: `套内零件记录缺失（${missing.join('、')}），无法凑齐整套。`,
      unplaced: [...set.itemIds], itemCount: totalCount, placedCount: 0, area, boards: [],
    }
  }

  // 快照全部板态，用于失败回滚试占。
  const snapshot: BoardRuntime[] = boards.map(board => ({
    ...board, spaces: [...board.spaces], placements: [...board.placements],
  }))
  const added: Placement[] = []
  let failure = ''

  for (const block of blocks) {
    if (!block.group) {
      const item = block.items[0]
      const choice = chooseAcrossBoards(boards, item)
      if (!choice) {
        const { width, height, locked } = dimensions(item)
        failure = `零件「${item.name}」${width} × ${height} mm${locked ? '（纹向锁定长边）' : ''}在当前余板上排不下，本套凑不齐。`
        break
      }
      const result = placeItemOnBoard(boards[choice.boardIndex], item, kerf)
      if (!result) {
        failure = `零件「${item.name}」落位失败，本套凑不齐。`
        break
      }
      boards[choice.boardIndex] = result.board
      added.push({ ...result.placement, cutOrder: added.length + 1 })
      continue
    }

    // 对纹组：逐块板尝试，整组必须落在同一块板上。
    let candidate: BoardRuntime | undefined
    let targetIndex = -1
    for (let i = 0; i < boards.length; i += 1) {
      const attempt = placeGroupOnBoard(boards[i], block.items, kerf)
      if (attempt) {
        candidate = attempt
        targetIndex = i
        break
      }
    }
    if (!candidate || targetIndex < 0) {
      failure = `对纹组「${block.label}」（${block.items.map(item => `${item.name} ${dimensions(item).width}×${dimensions(item).height}`).join('；')}）无法从同一块板开出，本套凑不齐。`
      break
    }
    const before = boards[targetIndex].placements.length
    boards[targetIndex] = candidate
    for (const placement of candidate.placements.slice(before)) {
      added.push({ ...placement, cutOrder: added.length + 1 })
    }
  }

  if (failure) {
    // 整套回滚：恢复试占前的板面，让给别套。
    boards.splice(0, boards.length, ...snapshot)
    const placedIds = new Set(added.map(placement => placement.itemId))
    return {
      setId: set.id, ok: false, reason: failure,
      unplaced: set.itemIds.filter(id => !placedIds.has(id)),
      itemCount: totalCount, placedCount: 0, area, boards: [],
    }
  }

  const byBoard = new Map<string, Placement[]>()
  for (const placement of added) {
    const list = byBoard.get(placement.boardId) ?? []
    list.push(placement)
    byBoard.set(placement.boardId, list)
  }
  const layouts: BoardLayout[] = []
  for (const [boardId, placements] of byBoard) {
    const runtime = boards.find(board => board.spec.id === boardId)
    const spec = runtime?.spec ?? boards[0]?.spec
    if (!spec) continue
    layouts.push({
      boardId: spec.id,
      boardName: spec.name,
      width: spec.width,
      height: spec.height,
      trim,
      placements: [...placements].sort((a, b) => a.cutOrder - b.cutOrder),
    })
  }
  layouts.sort((a, b) => a.boardId.localeCompare(b.boardId))
  return {
    setId: set.id, ok: true, reason: '', unplaced: [],
    itemCount: totalCount, placedCount: added.length, area, boards: layouts,
  }
}

export type PlanTrialInput = {
  sets: CutSet[]
  items: Item[]
  boards: BoardStock[]
  kerf: number
  trim: number
  occupied?: OccupiedRect[]
}

/** 按套试排：套间按总面积降序，套内原子提交/回滚，共享多块板。 */
export function planSetTrial(input: PlanTrialInput): SetTrial[] {
  const kerf = Math.max(0, input.kerf || 0)
  const trim = Math.max(0, input.trim || 0)
  const byId = new Map(input.items.map(item => [item.id, item]))
  const boards: BoardRuntime[] = input.boards.map(spec => ({
    spec,
    spaces: [{
      x: trim,
      y: trim,
      width: Math.max(0, spec.width - 2 * trim),
      height: Math.max(0, spec.height - 2 * trim),
    }].filter(rect => rect.width > 0 && rect.height > 0),
    placements: [],
  }))
  for (const occupied of input.occupied ?? []) {
    const board = boards.find(runtime => runtime.spec.id === occupied.boardId)
    if (board) board.spaces = subtractBlocker(board.spaces, occupied.rect)
  }
  const ordered = [...input.sets].sort((a, b) => {
    const areaA = a.itemIds.reduce((sum, id) => sum + (byId.get(id) ? itemArea(byId.get(id)!) : 0), 0)
    const areaB = b.itemIds.reduce((sum, id) => sum + (byId.get(id) ? itemArea(byId.get(id)!) : 0), 0)
    return areaB - areaA || a.id.localeCompare(b.id)
  })
  return ordered.map(set => planOneSet(set, byId, boards, kerf, trim))
}

/** 汇总试排结论为页面可复用的 Result（指标、发现与图表）。 */
export function summarizeTrial(sets: CutSet[], boards: BoardStock[], results: SetTrial[], parameters: Parameters): Result {
  const kerf = Number(parameters.kerf) || 0
  const trim = Number(parameters.trim) || 0
  const okSets = results.filter(result => result.ok)
  const failSets = results.filter(result => !result.ok)
  const totalItems = results.reduce((sum, result) => sum + result.itemCount, 0)
  const placedItems = results.reduce((sum, result) => sum + result.placedCount, 0)
  const usedBoardIds = new Set(results.flatMap(result => result.boards.map(board => board.boardId)))
  const usedArea = results.reduce((sum, result) => sum + result.boards.reduce((acc, board) => acc + board.placements.reduce((a, p) => a + p.width * p.height, 0), 0), 0)
  const netArea = boards.reduce((sum, board) => sum + Math.max(0, board.width - 2 * trim) * Math.max(0, board.height - 2 * trim), 0)

  const metrics: Metric[] = [
    { label: '凑齐套数', value: `${okSets.length} / ${results.length}`, detail: '整套入版才可签发' },
    { label: '入版零件', value: `${placedItems} / ${totalItems}`, detail: '已分配可切矩形' },
    { label: '动用余板', value: `${usedBoardIds.size} / ${boards.length} 块`, detail: '一次试排可跨多块板' },
    { label: '净面利用率', value: `${netArea ? (usedArea / netArea * 100).toFixed(1) : '0.0'}%`, detail: '零件面积 ÷ 去修边净面' },
  ]

  const findings: Result['findings'] = results.map(result => {
    const set = sets.find(candidate => candidate.id === result.setId)
    if (result.ok) {
      const boardText = result.boards.map(board => `${board.boardName.replace(/\s+WO-.*$/, '')} ${board.boardId}`).join('、')
      return {
        id: result.setId,
        title: set?.name ?? result.setId,
        detail: `整套凑齐 · ${result.placedCount} 件从 ${boardText} 开出，对纹组同板。`,
        value: '整套凑齐',
        tone: 'good' as const,
      }
    }
    return {
      id: result.setId,
      title: set?.name ?? result.setId,
      detail: result.reason + ' 试占板面已释放，整套留在待排。',
      value: '整套待排',
      tone: 'warn' as const,
    }
  })

  return {
    headline: results.length === 0
      ? '请先按套选件'
      : failSets.length === 0
        ? `${okSets.length} 套全部凑齐`
        : `${okSets.length} 套凑齐 · ${failSets.length} 套留待排`,
    summary: `按套原子试排 ${results.length} 套、${boards.length} 块余板，锯缝 ${kerf} mm、每边修边 ${trim} mm；对纹同套零件限定同一块板。`,
    metrics,
    findings,
    plot: {
      title: '各套零件面积与凑齐情况',
      unit: 'cm²',
      variant: 'bars',
      marks: results.map(result => {
        const set = sets.find(candidate => candidate.id === result.setId)
        return {
          label: set?.name ?? result.setId,
          value: result.ok ? Math.round(result.area / 100) : 0,
          limit: Math.round(result.area / 100),
          group: result.ok ? '已凑齐' : '留待排',
        }
      }),
    },
  }
}
