<script setup lang="ts">
import { computed, ref } from 'vue'
import { exportHandoff } from '../core/exports'
import { meta, rowTime } from '../core/workspace'
import { useWorkspace, workspace } from '../store'
import OrderCard from '../components/OrderCard.vue'
import SectionHead from '../components/SectionHead.vue'

const app = useWorkspace()

const selectedTrialId = ref('')
const note = ref('')
const issueError = ref('')
const issueNotice = ref('')

const trial = computed(() => app.state.trials.find(row => row.id === selectedTrialId.value) ?? app.state.trials[0])
const issuedOrder = computed(() => app.state.orders.find(order => order.trialId === trial.value?.id))
const issuableCount = computed(() => trial.value?.results.filter(result => result.ok && app.state.pendingSetIds.includes(result.setId)).length ?? 0)

const legacyRun = computed(() => app.state.runs.find(row => row.id === legacySelected.value) ?? app.state.runs[0])
const legacySigned = computed(() => app.state.handoffs.find(item => item.runId === legacyRun.value?.id))
const legacySelected = ref('')
const legacyNote = ref('')
const legacyError = ref('')

function chooseTrial(id: string) {
  selectedTrialId.value = id
  note.value = ''
  issueError.value = ''
  issueNotice.value = ''
}
function issue() {
  if (!trial.value) return
  issueError.value = ''
  issueNotice.value = ''
  const message = workspace.issueOrder(trial.value.id, note.value)
  if (message) {
    issueError.value = message
    return
  }
  const order = app.state.orders.find(candidate => candidate.trialId === trial.value.id)
  issueNotice.value = `交接单 ${order?.no ?? ''} 已签发，凑齐的整套已退出待排；开锯前可从单据撤回整套。`
  note.value = ''
}
function chooseLegacy(id: string) {
  legacySelected.value = id
  legacyNote.value = ''
  legacyError.value = ''
}
function signLegacy() {
  if (!legacyRun.value) return
  legacyError.value = workspace.sign(legacyRun.value.id, legacyNote.value)
}
function setName(setId: string) {
  return app.state.sets.find(set => set.id === setId)?.name ?? setId
}
</script>

<template>
  <main>
    <SectionHead :title="meta.modules[3]"
      hint="复核员签发交接单后，整套退出待排；开锯前可从单据撤回一套，旧单标出撤回的套，别套照常开料。" />

    <div class="handoff-grid">
      <div class="handoff-side result-stack">
        <section class="panel">
          <div class="actions">
            <h2>待签发试排</h2>
            <StatusPill :tone="trial ? 'neutral' : 'warn'">{{ app.state.trials.length }} 份试排</StatusPill>
          </div>
          <div v-if="app.state.trials.length" class="run-list">
            <button v-for="row in app.state.trials" :key="row.id" type="button" class="run-choice"
              :aria-pressed="trial?.id === row.id" :data-testid="'trial-choice-' + row.id" @click="chooseTrial(row.id)">
              <strong>{{ row.scenario }}</strong>
              <small>{{ rowTime(row.at) }} · {{ row.results.length }} 套 ·
                {{ row.results.filter(r => r.ok).length }} 套凑齐</small>
            </button>
          </div>
          <p v-else class="empty">还没有按套试排记录。<RouterLink class="app-link" to="/workbench">前往{{ meta.modules[2] }}</RouterLink></p>

          <div v-if="trial" class="issue-box">
            <p class="issue-summary" data-testid="issue-summary">
              本份试排可签发 <strong>{{ issuableCount }}</strong> 套（凑齐且仍在待排）；
              未凑齐的套不进单，继续留待排。
            </p>
            <ul class="issue-set-list">
              <li v-for="result in trial.results" :key="result.setId" :class="result.ok ? 'ok' : 'pending'">
                <StatusPill :tone="result.ok ? 'good' : 'warn'">{{ result.ok ? '凑齐' : '待排' }}</StatusPill>
                <span>{{ setName(result.setId) }}</span>
              </li>
            </ul>

            <template v-if="issuedOrder">
              <div class="signed-note" data-testid="already-issued">
                已签发为交接单 <strong>{{ issuedOrder.no }}</strong>（{{ rowTime(issuedOrder.at) }}），可在右侧单据撤回。
              </div>
            </template>
            <template v-else>
              <label class="field"><span>交接说明</span>
                <textarea v-model="note" rows="3" :disabled="app.state.role !== 'reviewer'"
                  placeholder="例如：首件顺序见坐标表，先开对纹组同板件。" data-testid="issue-note" />
              </label>
              <div class="actions action-row">
                <AppButton primary data-testid="issue-order" :disabled="app.state.role !== 'reviewer' || !issuableCount"
                  @click="issue">签发交接单</AppButton>
                <span v-if="app.state.role !== 'reviewer'" class="muted">请切换到复核员后签发。</span>
              </div>
            </template>
            <p v-if="issueError" class="feedback" role="alert" data-testid="issue-error">{{ issueError }}</p>
            <p v-if="issueNotice" class="notice-good" role="status" data-testid="issue-notice">{{ issueNotice }}</p>
          </div>
        </section>

        <section class="panel">
          <h2>撤回流水</h2>
          <ul v-if="app.state.withdrawals.length" class="withdraw-log" data-testid="withdrawal-log">
            <li v-for="record in app.state.withdrawals" :key="record.id">
              <strong>{{ record.orderNo }}</strong> · {{ record.setName }}
              <small>{{ rowTime(record.at) }} · 请求 {{ record.requestId.slice(0, 8) }}</small>
            </li>
          </ul>
          <p v-else class="muted small">尚无撤回记录。撤回成功后在此留痕，旧单同步标出撤回的套。</p>
        </section>

        <details class="panel legacy-panel">
          <summary>旧版单板演算凭证（兼容流程）</summary>
          <div class="run-list">
            <button v-for="row in app.state.runs" :key="row.id" type="button" class="run-choice"
              :aria-pressed="legacyRun?.id === row.id" @click="chooseLegacy(row.id)">
              <strong>{{ row.scenario }}</strong><small>{{ rowTime(row.at) }} · {{ row.inputs.length }} 条输入</small>
            </button>
          </div>
          <div v-if="legacyRun" class="legacy-sign">
            <StatusPill :tone="legacySigned ? 'good' : 'neutral'">{{ legacySigned ? '已签发' : '待签发' }}</StatusPill>
            <p v-if="legacySigned" class="signed-note">{{ legacySigned.note }}<br /><small>{{ rowTime(legacySigned.at) }}</small></p>
            <label v-else class="field"><span>交接说明</span><textarea v-model="legacyNote" rows="2"
              :disabled="app.state.role !== 'reviewer'" /></label>
            <div class="actions action-row">
              <AppButton v-if="!legacySigned" primary :disabled="app.state.role !== 'reviewer'" @click="signLegacy">
                {{ meta.handoff }}
              </AppButton>
              <AppButton :disabled="!legacySigned || app.state.role === 'reader'"
                @click="legacyRun && exportHandoff(legacyRun, legacySigned)">导出凭证</AppButton>
            </div>
            <p v-if="legacyError" class="feedback" role="alert">{{ legacyError }}</p>
          </div>
          <p v-else class="muted small">暂无旧版演算记录。</p>
        </details>
      </div>

      <div class="orders-stack">
        <div class="orders-heading">
          <h2>锯房交接单</h2>
          <span class="muted small" data-testid="orders-count">{{ app.state.orders.length }} 张单 ·
            {{ app.state.orders.filter(o => o.status === 'issued').length }} 张待开锯</span>
        </div>
        <OrderCard v-for="order in app.state.orders" :key="order.id" :order="order" />
        <section v-if="!app.state.orders.length" class="panel empty" data-testid="orders-empty">
          还没有交接单。先到<RouterLink class="app-link" to="/workbench">{{ meta.modules[2] }}</RouterLink>按套试排，
          再由复核员签发。
        </section>
      </div>
    </div>
  </main>
</template>

<style scoped>
.handoff-grid { display: grid; gap: 20px; grid-template-columns: minmax(300px, .82fr) minmax(0, 1.18fr); align-items: start; }
.handoff-side { display: grid; gap: 19px; }
.issue-box { margin-top: 14px; border-top: 1px solid var(--line); padding-top: 14px; display: grid; gap: 10px; }
.issue-summary { font-size: 13.5px; margin: 0; }
.issue-set-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.issue-set-list li { display: flex; align-items: center; gap: 9px; font-size: 13.5px; }
.issue-set-list li.pending span { color: var(--warn); }
.notice-good { color: var(--good); font-size: 14px; margin: 0; }
.withdraw-log { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.withdraw-log li { border-left: 3px solid var(--warn); background: var(--bg); padding: 8px 11px; font-size: 13px; display: grid; gap: 2px; }
.withdraw-log small { color: var(--muted); font-family: var(--code); font-size: 11px; }
.legacy-panel summary { cursor: pointer; font-weight: 600; font-size: 15px; }
.legacy-sign { margin-top: 12px; display: grid; gap: 10px; }
.orders-stack { display: grid; gap: 16px; min-width: 0; }
.orders-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.orders-heading h2 { margin: 0; }
@media (max-width: 980px) {
  .handoff-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
