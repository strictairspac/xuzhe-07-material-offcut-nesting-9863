import type { Field, Scenario } from '../core/types'

export const controls: Field[] = [
  { key: 'width', label: '余板长', type: 'number', unit: 'mm', min: 50, max: 3000 },
  { key: 'height', label: '余板宽', type: 'number', unit: 'mm', min: 50, max: 3000 },
  { key: 'kerf', label: '锯缝', type: 'number', unit: 'mm', min: 0, max: 20 },
  { key: 'trim', label: '每边修边', type: 'number', unit: 'mm', min: 0, max: 100 },
]

export const trialControls: Field[] = [
  { key: 'kerf', label: '锯缝', type: 'number', unit: 'mm', min: 0, max: 20 },
  { key: 'trim', label: '每边修边', type: 'number', unit: 'mm', min: 0, max: 100 },
]

export const scenarios: Scenario[] = [
  {
    name: '套裁主池',
    description: 'WO-18＋WO-19＋WO-21 三块余板混排，按套原子试排。',
    values: { width: 620, height: 430, kerf: 3, trim: 8 },
    boardIds: ['WO-18', 'WO-19', 'WO-21'],
  },
  {
    name: 'WO-18 余板',
    description: '只用胡桃木主余板 620 × 430 mm，复核对纹同板。',
    values: { width: 620, height: 430, kerf: 3, trim: 8 },
    boardIds: ['WO-18'],
  },
  {
    name: '小板清退',
    description: '375 × 420 mm 短档余板；凑不齐的套整套留待排。',
    values: { width: 375, height: 420, kerf: 3, trim: 8 },
    boardIds: ['WO-20'],
  },
  {
    name: '大板改排',
    description: '900 × 600 mm 大板加 WO-18，复排上一轮未凑齐的套。',
    values: { width: 900, height: 600, kerf: 3, trim: 8 },
    boardIds: ['WO-21', 'WO-18'],
  },
  {
    name: '旧锯粗切',
    description: '旧锯多留一道修边余量，锯缝 6 mm、修边 15 mm。',
    values: { width: 620, height: 430, kerf: 6, trim: 15 },
    boardIds: ['WO-18', 'WO-19'],
  },
]
