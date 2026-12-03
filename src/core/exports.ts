import type { Handoff, HandoffOrder, Snapshot } from './types'
import { meta } from './workspace'

function downloadJson(filename: string, payload: unknown) {
  const text = JSON.stringify(payload, null, 2)
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json;charset=utf-8' }))
  const anchor = Object.assign(document.createElement('a'), {
    href: url,
    download: filename,
  })
  document.body.append(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function exportHandoff(run: Snapshot, handoff?: Handoff) {
  downloadJson(meta.slug + '-' + run.id.slice(0, 8) + '.json', { workspace: meta.title, run, handoff: handoff ?? null })
}

/** 导出整套交接凭证：包含每一套的板面坐标，以及旧单上的撤回标记。 */
export function exportOrder(order: HandoffOrder) {
  downloadJson(meta.slug + '-' + order.no + '.json', {
    workspace: meta.title,
    kind: 'handoff-order',
    order,
  })
}
