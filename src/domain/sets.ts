import type { BoardStock, CutSet, Item } from '../core/types'

/**
 * 预置余板池：库管量取的单板净尺。
 * 一次试排可同时选用多块板；对纹组限定同板开出。
 */
export const seedBoards: BoardStock[] = [
  { id: 'WO-18', name: '胡桃木主余板 WO-18', width: 620, height: 430, material: '胡桃木' },
  { id: 'WO-19', name: '胡桃木短余板 WO-19', width: 520, height: 360, material: '胡桃木' },
  { id: 'WO-20', name: '档板短余料 WO-20', width: 375, height: 420, material: '松木' },
  { id: 'WO-21', name: '大板余料 WO-21', width: 900, height: 600, material: '胡桃木' },
]

/**
 * 预置套别：交付按整套验收，散件不交。
 * grainGroups 中的零件必须从同一块余板开出（对纹配对）。
 */
export const seedSets: CutSet[] = [
  {
    id: 'SET-DRAWER-A',
    name: '胡桃木抽屉套·甲',
    category: '抽屉套',
    itemIds: ['WO-A01', 'WO-A02', 'WO-A03', 'WO-A04'],
    grainGroups: [
      { id: 'GA-A-FRONT-BACK', label: '前板＋背板顺纹对料', itemIds: ['WO-A01', 'WO-A02'] },
    ],
    note: '经典四件抽屉，前板与背板对纹同板。',
  },
  {
    id: 'SET-DRAWER-B',
    name: '胡桃木抽屉套·乙',
    category: '抽屉套',
    itemIds: ['WO-C01', 'WO-C02', 'WO-C03', 'WO-C04'],
    grainGroups: [
      { id: 'GA-B-FRONT-BACK', label: '加大前板＋背板对纹', itemIds: ['WO-C01', 'WO-C02'] },
    ],
    note: '加大号抽屉，对纹组尺寸更大，小板凑不齐。',
  },
  {
    id: 'SET-BOX-C',
    name: '卡片盒套',
    category: '置物盒套',
    itemIds: ['WO-B01', 'WO-B02', 'WO-B03', 'WO-B04'],
    grainGroups: [
      { id: 'GC-LONG-STRIPS', label: '两根长边隔条同板顺纹', itemIds: ['WO-B02', 'WO-B04'] },
    ],
    note: '卡片盒底与长短隔条，窄料可旋转。',
  },
]

export function setName(sets: CutSet[], setId: string): string {
  return sets.find(set => set.id === setId)?.name ?? setId
}

export function resolveSetItems(set: CutSet, items: Item[]): Item[] {
  const byId = new Map(items.map(item => [item.id, item]))
  return set.itemIds.map(id => byId.get(id)).filter((item): item is Item => Boolean(item))
}

export function setArea(set: CutSet, items: Item[]): number {
  return resolveSetItems(set, items).reduce(
    (sum, item) => sum + Math.max(0, Number(item.values.width) || 0) * Math.max(0, Number(item.values.height) || 0),
    0,
  )
}

export function boardName(boards: BoardStock[], boardId: string): string {
  return boards.find(board => board.id === boardId)?.name ?? boardId
}
