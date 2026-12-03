<script setup lang="ts">
import { computed, useId } from 'vue'
import type { BoardLayout, Placement } from '../core/types'

type Rect = { x: number; y: number; width: number; height: number }

const props = defineProps<{
  layout: BoardLayout
  grainIds?: string[]
  blocked?: Rect[]
}>()

const patternId = 'bp-hatch-' + useId().replace(/[^a-zA-Z0-9_-]/g, '')

const grainSet = computed(() => new Set(props.grainIds ?? []))
const trimRect = computed<Rect>(() => ({
  x: props.layout.trim,
  y: props.layout.trim,
  width: Math.max(0, props.layout.width - 2 * props.layout.trim),
  height: Math.max(0, props.layout.height - 2 * props.layout.trim),
}))
const boardFont = computed(() => Math.max(11, Math.min(17, Math.min(props.layout.width, props.layout.height) * 0.03)))

function labelSize(placement: Placement) {
  return Math.min(15, Math.max(8, Math.min(placement.width, placement.height) * 0.3))
}
function showName(placement: Placement) {
  return placement.width >= 104 && placement.height >= 34
}
function showOrder(placement: Placement) {
  return placement.width >= 26 && placement.height >= 16
}
function titleOf(placement: Placement) {
  return `第 ${placement.cutOrder} 刀 · ${placement.itemName} · (${placement.x}, ${placement.y}) ${placement.width} × ${placement.height} mm${placement.rotated ? ' · 旋转 90°' : ''}${grainSet.value.has(placement.itemId) ? ' · 对纹同板' : ''}`
}
</script>

<template>
  <figure class="board-plan" :data-testid="'board-' + layout.boardId">
    <figcaption>
      <strong>{{ layout.boardName }}</strong>
      <span>{{ layout.width }} × {{ layout.height }} mm · {{ layout.placements.length }} 件</span>
    </figcaption>
    <svg class="bp-svg" :viewBox="`0 0 ${layout.width} ${layout.height}`" role="img"
      :aria-label="`${layout.boardName} 开料坐标图`" preserveAspectRatio="xMidYMid meet">
      <defs>
        <pattern :id="patternId" width="10" height="10" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="10" height="10" fill="var(--panel-strong)" />
          <line x1="0" y1="0" x2="0" y2="10" stroke="var(--line)" stroke-width="2.5" />
        </pattern>
      </defs>
      <rect class="bp-board" x="0" y="0" :width="layout.width" :height="layout.height" />
      <rect class="bp-trim" :x="trimRect.x" :y="trimRect.y" :width="trimRect.width" :height="trimRect.height" />
      <rect v-for="(blockedRect, index) in blocked ?? []" :key="'blocked-' + index" class="bp-blocked"
        :x="blockedRect.x" :y="blockedRect.y" :width="blockedRect.width" :height="blockedRect.height"
        :fill="`url(#${patternId})`" />
      <g v-for="placement in layout.placements" :key="placement.itemId + '-' + placement.cutOrder" class="bp-part-group">
        <title>{{ titleOf(placement) }}</title>
        <rect class="bp-part" :class="{ grain: grainSet.has(placement.itemId) }"
          :x="placement.x" :y="placement.y" :width="placement.width" :height="placement.height" rx="2" />
        <text v-if="showOrder(placement)" class="bp-order"
          :x="placement.x + placement.width / 2" :y="placement.y + placement.height / 2 + (showName(placement) ? -labelSize(placement) * 0.32 : 0)"
          :font-size="labelSize(placement)" text-anchor="middle" dominant-baseline="central">{{ placement.cutOrder }}</text>
        <text v-if="showName(placement)" class="bp-name"
          :x="placement.x + placement.width / 2" :y="placement.y + placement.height / 2 + labelSize(placement) * 0.75"
          :font-size="labelSize(placement) * 0.82" text-anchor="middle" dominant-baseline="central">{{ placement.itemName }}</text>
      </g>
      <text class="bp-axis" x="6" :y="layout.height - 6" :font-size="boardFont * 0.62">(0,0) 板左上角 · 单位 mm</text>
    </svg>
    <div class="bp-legend">
      <span><i class="bp-swatch grain" />对纹同板</span>
      <span><i class="bp-swatch" />普通零件</span>
      <span v-if="(blocked ?? []).length"><i class="bp-swatch blocked" />在单已占</span>
    </div>
  </figure>
</template>

<style scoped>
.board-plan { margin: 0; border: 1px solid var(--line); background: var(--panel); padding: 10px; min-width: 0; }
.board-plan figcaption { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; margin-bottom: 8px; font-size: 13px; }
.board-plan figcaption span { color: var(--muted); font-family: var(--code); font-size: 11px; white-space: nowrap; }
.bp-svg { display: block; width: 100%; height: auto; max-height: 300px; background: var(--bg); border: 1px solid var(--line); }
.bp-board { fill: var(--panel-strong); stroke: var(--line); stroke-width: 2; }
.bp-trim { fill: none; stroke: var(--muted); stroke-width: 1.4; stroke-dasharray: 7 5; opacity: .7; }
.bp-blocked { stroke: var(--warn); stroke-width: 1.5; opacity: .85; }
.bp-part { fill: color-mix(in oklch, var(--accent) 22%, var(--panel)); stroke: var(--accent); stroke-width: 2; }
.bp-part.grain { fill: color-mix(in oklch, var(--accent) 58%, var(--panel)); stroke: var(--accent); stroke-width: 2.6; }
.bp-order { fill: var(--fg); font-family: var(--code); font-weight: 700; pointer-events: none; }
.bp-part.grain ~ .bp-order, .bp-part-group:has(.grain) .bp-order { fill: var(--inverse); }
.bp-name { fill: var(--fg); font-family: var(--heading); font-weight: 600; pointer-events: none; }
.bp-axis { fill: var(--muted); font-family: var(--code); }
.bp-legend { display: flex; gap: 12px; flex-wrap: wrap; margin-top: 7px; font-size: 11px; color: var(--muted); }
.bp-legend span { display: inline-flex; align-items: center; gap: 5px; }
.bp-swatch { width: 11px; height: 11px; border: 1.5px solid var(--accent); background: color-mix(in oklch, var(--accent) 22%, var(--panel)); display: inline-block; }
.bp-swatch.grain { background: color-mix(in oklch, var(--accent) 58%, var(--panel)); }
.bp-swatch.blocked { background: repeating-linear-gradient(45deg, var(--panel-strong) 0 3px, var(--warn) 3px 5px); border-color: var(--warn); }
</style>
