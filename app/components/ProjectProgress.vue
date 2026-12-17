<script setup lang="ts">
import { Layers, ListChecks } from 'lucide-vue-next'
import { projectProgress, type Project } from '../../shared/model'

const props = defineProps<{ project: Project; compact?: boolean }>()
const labels = { ACTIVE: 'Etapa actual', PLANNED: 'Etapa planificada', DONE: 'Etapa finalizada' }
const progress = computed(() => projectProgress(props.project))
const rows = computed(() => {
  const { current, overall, count, backlog } = progress.value
  const items = []
  if (!count) {
    items.push({
      label: `${backlog.done} de ${backlog.total} tareas`,
      detail: '',
      value: backlog.percent,
      icon: ListChecks,
    })
  } else if (current?.phase) {
    items.push({
      label: labels[current.phase.state],
      detail: `${current.name} · ${current.done} de ${current.total} tareas`,
      value: current.percent,
      icon: ListChecks,
    })
  }
  if (overall !== null) {
    items.push({
      label: 'Total de etapas',
      detail: `Promedio de ${count} etapas`,
      value: overall,
      icon: Layers,
    })
  }
  return items
})
</script>

<template>
  <div class="progress">
    <span v-if="progress.count > 1 && !progress.current" class="muted self-center"
      >Sin etapa en curso</span
    >
    <div v-for="row in rows" :key="row.label" class="min-w-0" :title="row.detail">
      <div class="flex items-center gap-1.5">
        <component :is="row.icon" :size="16" class="shrink-0" />
        <span>{{ row.label }}</span>
        <span v-if="!compact && row.detail" class="muted truncate flex-1">· {{ row.detail }}</span>
        <strong class="ml-auto">{{ row.value }}%</strong>
      </div>
      <div class="track" role="progressbar" :aria-label="row.label" :aria-valuenow="row.value">
        <div :style="{ width: row.value + '%' }" />
      </div>
    </div>
  </div>
</template>
