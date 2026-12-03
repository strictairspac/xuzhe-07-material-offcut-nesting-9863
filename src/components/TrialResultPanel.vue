<script setup lang="ts">
import { computed } from 'vue'
import type { CutSet, TrialRecord } from '../core/types'
import MetricsStrip from './MetricsStrip.vue'
import BoardPlan from './BoardPlan.vue'
import PlacementTable from './PlacementTable.vue'

type Rect = { x: number; y: number; width: number; height: number }

const props = defineProps<{
  trial: TrialRecord
  sets: CutSet[]
  occupiedByBoard?: Record<string, Rect[]>
}>()

const setById = computed(() => new Map(props.sets.map(set => [set.id, set])))
function grainIds(setId: string): string[] {
  return setById.value.get(setId)?.grainGroups.flatMap(group => group.itemIds) ?? []
}
function blockedFor(boardId: string): Rect[] {
  return props.occupiedByBoard?.[boardId] ?? []
}
function okCount() {
  return props.trial.results.filter(result => result.ok).length
}
</script>

<template>
  <section class="panel trial-panel" data-testid="result">
    <div class="trial-head">
      <h2>{{ trial.result.headline }}</h2>
      <StatusPill :tone="okCount() === trial.results.length ? 'good' : 'warn'"
        :data-testid="'trial-pill'">
        {{ okCount() === trial.results.length ? '全部凑齐' : okCount() + ' 套凑齐 · 其余待排' }}
      </StatusPill>
    </div>
    <p>{{ trial.result.summary }}</p>
    <MetricsStrip :metrics="trial.result.metrics" />

    <div class="set-results">
      <article v-for="result in trial.results" :key="result.setId"
        class="set-card" :class="result.ok ? 'is-ok' : 'is-pending'"
        :data-testid="'set-result-' + result.setId">
        <header class="set-card-head">
          <div>
            <h3>{{ setById.get(result.setId)?.name ?? result.setId }}</h3>
            <small>{{ setById.get(result.setId)?.category }} · {{ result.itemCount }} 件零件
              <template v-if="result.ok"> · 动用 {{ result.boards.length }} 块板</template>
            </small>
          </div>
          <StatusPill :tone="result.ok ? 'good' : 'warn'" :data-testid="'set-status-' + result.setId">
            {{ result.ok ? '整套凑齐' : '整套留待排' }}
          </StatusPill>
        </header>

        <p v-if="!result.ok" class="set-reason" role="status">{{ result.reason }}<br />
          <strong>试占板面已释放，本套回到待排，可换大板或调整板池后复排。</strong></p>

        <template v-else>
          <p class="set-grain-note" v-for="group in setById.get(result.setId)?.grainGroups ?? []" :key="group.id">
            对纹约束：{{ group.label }}（{{ group.itemIds.length }} 件）已限定在同一块板上开出。
          </p>
          <div class="board-grid">
            <BoardPlan v-for="board in result.boards" :key="board.boardId" :layout="board"
              :grain-ids="grainIds(result.setId)" :blocked="blockedFor(board.boardId)" />
          </div>
          <details class="coords-details">
            <summary>查看开料坐标与刀序（{{ result.placedCount }} 件）</summary>
            <PlacementTable :boards="result.boards" :grain-ids="grainIds(result.setId)" />
          </details>
        </template>
      </article>
    </div>
  </section>
</template>

<style scoped>
.trial-head { display: flex; align-items: start; justify-content: space-between; gap: 12px; }
.trial-head h2 { margin-bottom: 6px; }
.set-results { display: grid; gap: 16px; margin-top: 18px; }
.set-card { border: 1px solid var(--line); background: var(--bg); padding: 15px 16px; min-width: 0; }
.set-card.is-ok { border-left: 4px solid var(--good); }
.set-card.is-pending { border-left: 4px solid var(--warn); }
.set-card-head { display: flex; justify-content: space-between; align-items: start; gap: 12px; margin-bottom: 8px; }
.set-card-head h3 { font-size: 17px; }
.set-card-head small { color: var(--muted); font-size: 12px; }
.set-reason { font-size: 13px; color: var(--warn); margin-bottom: 0; }
.set-grain-note { font-size: 12.5px; color: var(--muted); margin: 4px 0 10px; }
.board-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); }
.coords-details { margin-top: 12px; }
.coords-details summary { cursor: pointer; font-size: 13px; font-weight: 600; padding: 6px 0; color: var(--accent); }
.coords-details :deep(.coords-table) { margin-top: 8px; }
</style>
