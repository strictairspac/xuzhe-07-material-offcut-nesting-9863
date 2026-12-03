<script setup lang="ts">
import { computed, ref } from 'vue'
import type { HandoffOrder } from '../core/types'
import { exportOrder } from '../core/exports'
import { rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import BoardPlan from './BoardPlan.vue'
import PlacementTable from './PlacementTable.vue'

const props = defineProps<{ order: HandoffOrder }>()
const app = useWorkspace()

const confirmCut = ref(false)
const busySet = ref('')
const errorMap = ref<Record<string, string>>({})
const requestMap = ref<Record<string, string>>({})

const setById = computed(() => new Map(app.state.sets.map(set => [set.id, set])))
function setName(setId: string) {
  return setById.value.get(setId)?.name ?? setId
}
function grainIds(setId: string): string[] {
  return setById.value.get(setId)?.grainGroups.flatMap(group => group.itemIds) ?? []
}
function boardSummary(setId: string) {
  const entry = props.order.sets.find(item => item.setId === setId)
  if (!entry) return ''
  return entry.plan.boards.map(board => board.boardId).join('、')
}

function withdraw(setId: string) {
  if (busySet.value) return
  busySet.value = setId
  errorMap.value = { ...errorMap.value, [setId]: '' }
  const requestId = requestMap.value[setId] ?? crypto.randomUUID()
  requestMap.value = { ...requestMap.value, [setId]: requestId }
  const outcome = workspace.withdrawSet(props.order.id, setId, requestId)
  busySet.value = ''
  if (!outcome.ok) {
    // 提交失败：原单与待排均未改动，保留错误并允许重试（同一请求号）。
    errorMap.value = { ...errorMap.value, [setId]: outcome.error }
  } else {
    errorMap.value = { ...errorMap.value, [setId]: '' }
    requestMap.value = { ...requestMap.value, [setId]: crypto.randomUUID() }
  }
}

function confirmCutting() {
  const error = workspace.markCutting(props.order.id)
  confirmCut.value = false
  if (error) errorMap.value = { ...errorMap.value, __order__: error }
}
</script>

<template>
  <article class="order-card panel" data-testid="order-card" :data-order-id="order.id" :data-order-no="order.no">
    <header class="order-head">
      <div class="order-title">
        <h3 data-testid="order-no">{{ order.no }}</h3>
        <small>{{ rowTime(order.at) }} 签发 · {{ order.sets.length }} 套 · 交接说明：{{ order.note || '—' }}</small>
      </div>
      <StatusPill :tone="order.status === 'cutting' ? 'warn' : 'good'" data-testid="order-status">
        {{ order.status === 'cutting' ? '已开锯' : '待开锯' }}
      </StatusPill>
    </header>

    <div class="order-toolbar actions">
      <AppButton class="small-button" data-testid="export-order" @click="exportOrder(order)">导出交接凭证</AppButton>
      <template v-if="order.status === 'issued'">
        <AppButton v-if="!confirmCut" class="small-button" data-testid="mark-cutting"
          :disabled="app.state.role === 'reader'" @click="confirmCut = true">标记开锯</AppButton>
        <template v-else>
          <span class="cut-confirm">确认已开锯？开锯后这套单不能再撤回。</span>
          <AppButton class="small-button primary" data-testid="confirm-cutting" @click="confirmCutting">确认开锯</AppButton>
          <AppButton class="small-button" @click="confirmCut = false">取消</AppButton>
        </template>
      </template>
      <span v-else class="muted small">开锯时间 {{ rowTime(order.cuttingAt ?? order.at) }}</span>
      <p v-if="errorMap.__order__" class="feedback" role="alert">{{ errorMap.__order__ }}</p>
    </div>

    <ul class="order-sets">
      <li v-for="entry in order.sets" :key="entry.setId" class="order-set"
        :class="{ 'is-withdrawn': entry.status === 'withdrawn' }" :data-testid="'order-set-' + entry.setId">
        <div class="order-set-head">
          <div class="order-set-name">
            <strong>{{ setName(entry.setId) }}</strong>
            <small>{{ entry.plan.itemCount }} 件零件 · 板号 {{ boardSummary(entry.setId) }}</small>
          </div>
          <StatusPill :tone="entry.status === 'withdrawn' ? 'warn' : 'good'"
            :data-testid="'order-set-status-' + entry.setId">
            {{ entry.status === 'withdrawn' ? '已撤回 · 整套回待排' : '在单' }}
          </StatusPill>
        </div>

        <p v-if="entry.status === 'withdrawn'" class="withdrawn-meta" :data-testid="'withdrawn-mark-' + entry.setId">
          本套已于 {{ rowTime(entry.withdrawnAt ?? order.at) }} 从本单撤回，整套回到待排；旧单保留此撤回标记，其余套别照常开料。
        </p>

        <details class="order-coords">
          <summary>板面坐标与刀序（{{ entry.plan.placedCount }} 件）</summary>
          <div class="board-grid">
            <BoardPlan v-for="board in entry.plan.boards" :key="board.boardId" :layout="board"
              :grain-ids="grainIds(entry.setId)" />
          </div>
          <PlacementTable :boards="entry.plan.boards" :grain-ids="grainIds(entry.setId)" />
        </details>

        <div v-if="errorMap[entry.setId]" class="withdraw-error feedback" role="alert" :data-testid="'withdraw-error-' + entry.setId">
          <span>撤回失败：{{ errorMap[entry.setId] }} 原单与待排均未改动。</span>
          <AppButton class="small-button primary" :data-testid="'withdraw-retry-' + entry.setId"
            :disabled="busySet === entry.setId" @click="withdraw(entry.setId)">重试撤回</AppButton>
        </div>

        <div class="order-set-actions actions">
          <AppButton v-if="entry.status === 'active' && order.status === 'issued'" class="small-button"
            :data-testid="'withdraw-' + entry.setId" :disabled="app.state.role !== 'reviewer' || busySet === entry.setId"
            @click="withdraw(entry.setId)">撤回整套</AppButton>
          <span v-if="entry.status === 'active' && order.status === 'cutting'" class="muted">已开锯，撤回窗口关闭。</span>
          <span v-if="entry.status === 'active' && order.status === 'issued' && app.state.role !== 'reviewer'" class="muted">
            切换到复核员后可在开锯前撤回
          </span>
          <span v-if="entry.status === 'withdrawn'" class="muted">该套已不在本单，可在余板试排页重新选件复排、重签新单。</span>
        </div>
      </li>
    </ul>
  </article>
</template>

<style scoped>
.order-card { display: grid; gap: 14px; }
.order-head { display: flex; justify-content: space-between; align-items: start; gap: 14px; border-bottom: 1px solid var(--line); padding-bottom: 12px; }
.order-title h3 { font-family: var(--code); font-size: 18px; margin-bottom: 3px; }
.order-title small { font-size: 12.5px; }
.order-toolbar { margin: 0; }
.cut-confirm { font-size: 13px; color: var(--warn); }
.order-sets { list-style: none; margin: 0; padding: 0; display: grid; gap: 12px; }
.order-set { border: 1px solid var(--line); background: var(--bg); padding: 13px 15px; display: grid; gap: 9px; }
.order-set.is-withdrawn { border-style: dashed; background: color-mix(in oklch, var(--warn) 7%, var(--bg)); }
.order-set-head { display: flex; justify-content: space-between; align-items: start; gap: 12px; }
.order-set-name strong { display: block; font-size: 15.5px; }
.order-set-name small { font-size: 12px; }
.withdrawn-meta { margin: 0; font-size: 12.5px; color: var(--warn); }
.order-coords summary { cursor: pointer; font-size: 13px; font-weight: 600; color: var(--accent); padding: 2px 0; }
.board-grid { display: grid; gap: 12px; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); margin: 10px 0; }
.withdraw-error { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 0; padding: 9px 12px; border: 1px solid color-mix(in oklch, var(--warn) 55%, var(--line)); background: color-mix(in oklch, var(--warn) 9%, var(--panel)); }
.order-set-actions { margin: 0; }
.small { font-size: 12px; }
</style>
