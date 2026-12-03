<script setup lang="ts">
import type { BoardLayout } from '../core/types'

defineProps<{ boards: BoardLayout[]; grainIds?: string[] }>()
</script>

<template>
  <div class="table-scroll coords-table" data-testid="coords-table">
    <table aria-label="开料坐标与刀序">
      <thead><tr>
        <th scope="col">刀序</th><th scope="col">零件</th><th scope="col">余板</th>
        <th scope="col">起点 x</th><th scope="col">起点 y</th>
        <th scope="col">下料尺寸</th><th scope="col">朝向</th><th scope="col">对纹</th>
      </tr></thead>
      <tbody>
        <template v-for="board in boards" :key="board.boardId">
          <tr v-for="placement in board.placements" :key="board.boardId + '-' + placement.cutOrder">
            <td>{{ placement.cutOrder }}</td>
            <th scope="row">{{ placement.itemName }}</th>
            <td>{{ board.boardId }}</td>
            <td>{{ placement.x }}</td>
            <td>{{ placement.y }}</td>
            <td>{{ placement.width }} × {{ placement.height }}</td>
            <td>{{ placement.rotated ? '旋转 90°' : '保持朝向' }}</td>
            <td><span v-if="grainIds?.includes(placement.itemId)" class="grain-tag">同板对纹</span><span v-else>—</span></td>
          </tr>
        </template>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.coords-table { max-height: 320px; }
.grain-tag { color: var(--accent); font-weight: 600; font-size: 12px; }
</style>
