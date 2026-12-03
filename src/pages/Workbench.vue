<script setup lang="ts">
import { computed, ref } from 'vue'
import { meta } from '../core/workspace'
import { scenarios, trialControls } from '../domain/controls'
import { collectOccupied } from '../domain/orders'
import { useWorkspace, workspace } from '../store'
import FieldInput from '../components/FieldInput.vue'
import ScenarioPicker from '../components/ScenarioPicker.vue'
import SectionHead from '../components/SectionHead.vue'
import TrialResultPanel from '../components/TrialResultPanel.vue'
import type { Parameters } from '../core/types'

const app = useWorkspace()
const scenarioIndex = ref(0)
const values = ref<Parameters>({ ...scenarios[0].values })
const selectedBoardIds = ref<string[]>([...(scenarios[0].boardIds ?? app.state.boards.map(board => board.id))])
const selectedSetIds = ref<string[]>(app.state.pendingSetIds.filter(id => app.state.sets.some(set => set.id === id)))
const error = ref('')
const notice = ref('')

const trial = computed(() => app.state.trials[0])
const activeSetIds = computed(() => new Set(app.state.orders.flatMap(order =>
  order.sets.filter(entry => entry.status === 'active').map(entry => entry.setId))))
const occupiedByBoard = computed(() => {
  const map: Record<string, { x: number; y: number; width: number; height: number }[]> = {}
  for (const item of collectOccupied(app.state)) {
    ;(map[item.boardId] ??= []).push(item.rect)
  }
  return map
})

function choose(index: number) {
  scenarioIndex.value = index
  const scenario = scenarios[index]
  values.value = { ...scenario.values }
  selectedBoardIds.value = [...(scenario.boardIds ?? app.state.boards.map(board => board.id))]
  error.value = ''
  notice.value = ''
}
function toggleBoard(id: string) {
  selectedBoardIds.value = selectedBoardIds.value.includes(id)
    ? selectedBoardIds.value.filter(value => value !== id)
    : [...selectedBoardIds.value, id]
}
function toggleSet(id: string) {
  if (activeSetIds.value.has(id)) return
  selectedSetIds.value = selectedSetIds.value.includes(id)
    ? selectedSetIds.value.filter(value => value !== id)
    : [...selectedSetIds.value, id]
}
function submit() {
  error.value = ''
  notice.value = ''
  const message = workspace.planSets({
    scenario: scenarios[scenarioIndex.value].name,
    parameters: values.value,
    setIds: selectedSetIds.value,
    boardIds: selectedBoardIds.value,
  })
  if (message) error.value = message
  else notice.value = '试排已保存：凑齐的套可到锯房交接签发，凑不齐的整套留在待排。'
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[2]"
      hint="按套选件、一次选用多块余板；需对纹的同套零件从同一块板出。凑不齐就整套留待排，试占板面让给别套。" />
    <div class="work-grid">
      <form class="panel trial-form" novalidate @submit.prevent="submit">
        <h2>试排方案</h2>
        <ScenarioPicker :active="scenarioIndex" @choose="choose" />

        <div class="form-grid compact">
          <FieldInput v-for="field in trialControls" :key="field.key" :field="field"
            :value="values[field.key] ?? ''" @change="values[field.key] = $event" />
        </div>
        <p class="form-hint">板长、板宽按下方余板卡的净尺逐块计算；修边从每边扣除。</p>

        <fieldset class="board-pool">
          <legend>余板池 · 一次用多块板</legend>
          <div class="board-pool-grid">
            <label v-for="board in app.state.boards" :key="board.id" class="board-choice"
              :class="{ chosen: selectedBoardIds.includes(board.id) }" :data-testid="'board-toggle-' + board.id">
              <input type="checkbox" :checked="selectedBoardIds.includes(board.id)" @change="toggleBoard(board.id)" />
              <span class="board-choice-body">
                <strong>{{ board.name }}</strong>
                <small>{{ board.width }} × {{ board.height }} mm<template v-if="board.material"> · {{ board.material }}</template></small>
              </span>
            </label>
          </div>
        </fieldset>

        <fieldset class="set-picker">
          <legend>按套选件 · 整套参与试排</legend>
          <label v-for="set in app.state.sets" :key="set.id" class="set-choice"
            :class="{ chosen: selectedSetIds.includes(set.id), disabled: activeSetIds.has(set.id) }"
            :data-testid="'set-pick-' + set.id">
            <input type="checkbox" :checked="selectedSetIds.includes(set.id)"
              :disabled="activeSetIds.has(set.id)" @change="toggleSet(set.id)" />
            <span class="set-choice-body">
              <span class="set-choice-head">
                <strong>{{ set.name }}</strong>
                <StatusPill :tone="activeSetIds.has(set.id) ? 'neutral' : 'good'">
                  {{ activeSetIds.has(set.id) ? '已在交接单' : '待排' }}
                </StatusPill>
              </span>
              <small>{{ set.category }} · {{ set.itemIds.length }} 件：{{ set.itemIds.map(id => app.state.items.find(item => item.id === id)?.name ?? id).join('、') }}</small>
              <small v-for="group in set.grainGroups" :key="group.id" class="grain-line">对纹同板：{{ group.label }}</small>
            </span>
          </label>
        </fieldset>

        <div class="actions action-row">
          <AppButton primary type="submit" data-testid="run-trial" :disabled="app.state.role === 'reader'">
            {{ meta.action }}
          </AppButton>
          <RouterLink class="app-link" to="/handoff">转到{{ meta.modules[3] }} →</RouterLink>
        </div>
        <p class="selection-count">已选 {{ selectedSetIds.length }} 套 · {{ selectedBoardIds.length }} 块板</p>
        <p v-if="error" class="feedback" role="alert" data-testid="trial-error">{{ error }}</p>
        <p v-if="notice" class="notice" role="status" data-testid="trial-notice">{{ notice }}</p>
        <p v-if="app.state.role === 'reader'" class="feedback">访客仅可查看已有试排结论，切换身份后可运行演算。</p>
      </form>

      <TrialResultPanel v-if="trial" :trial="trial" :sets="app.state.sets" :occupied-by-board="occupiedByBoard" />
      <section v-else class="panel" data-testid="trial-empty">
        <h2>等待试排</h2>
        <p>{{ meta.method }}</p>
        <p class="muted">勾选套别与余板后点击「{{ meta.action }}」：系统按套原子排版，对纹组锁定同板，凑不齐的套自动回滚并留在待排。</p>
      </section>
    </div>
  </main>
</template>

<style scoped>
.trial-form { display: grid; gap: 14px; align-content: start; }
.form-hint { font-size: 12px; margin: -4px 0 0; }
.board-pool, .set-picker { border: 1px solid var(--line); background: var(--bg); padding: 10px 12px 12px; margin: 0; }
.board-pool legend, .set-picker legend { font-size: 13px; font-weight: 600; padding: 0 6px; color: var(--fg); }
.board-pool-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 8px; }
.board-choice { display: flex; align-items: center; gap: 9px; border: 1px solid var(--line); background: var(--panel); padding: 8px 10px; cursor: pointer; font-size: 13px; }
.board-choice.chosen { border-color: var(--accent); background: var(--panel-strong); }
.board-choice-body { display: grid; gap: 2px; min-width: 0; }
.board-choice-body strong { font-size: 13px; }
.board-choice-body small { color: var(--muted); font-size: 11.5px; font-family: var(--code); }
.set-picker { display: grid; gap: 8px; }
.set-choice { display: flex; align-items: flex-start; gap: 10px; border: 1px solid var(--line); background: var(--panel); padding: 10px 12px; cursor: pointer; }
.set-choice.chosen { border-color: var(--accent); background: color-mix(in oklch, var(--accent-soft), var(--panel) 55%); }
.set-choice.disabled { opacity: .62; cursor: not-allowed; }
.set-choice input { margin-top: 3px; }
.set-choice-body { display: grid; gap: 3px; min-width: 0; }
.set-choice-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.set-choice-head strong { font-size: 14.5px; }
.set-choice-body small { color: var(--muted); font-size: 12px; line-height: 1.5; }
.set-choice-body .grain-line { color: var(--accent); font-weight: 600; }
.selection-count { font-size: 12.5px; color: var(--muted); margin: 0; }
.notice { color: var(--good); font-size: 14px; margin: 0; }
</style>
