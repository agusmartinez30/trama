<script setup lang="ts">
import { Square, SquareCheckBig, CalendarDays, Pencil, Bug } from 'lucide-vue-next'
import { stages, dateLabel, type Task, type Feedback } from '../../shared/model'
defineProps<{ task: Task; project?: string; readonly?: boolean; source?: Feedback }>()
defineEmits<{ toggle: []; edit: [] }>()
</script>
<template>
  <div class="row task-row" :class="{ isDone: task.status === 'DONE' }">
    <button
      class="icon"
      :disabled="readonly"
      :aria-label="task.status === 'DONE' ? 'Reabrir tarea' : 'Completar tarea'"
      @click="$emit('toggle')"
    >
      <SquareCheckBig v-if="task.status === 'DONE'" :size="19" /><Square v-else :size="19" />
    </button>
    <div class="grow min-w-0">
      <button :disabled="readonly" class="task-name" @click="$emit('edit')">{{ task.title }}</button>
      <p class="muted text-xs">
        {{ project ? project + ' · ' : '' }}{{ task.assignee || 'Sin asignar' }}
      </p>
      <details v-if="source" class="bug-source">
        <summary><Bug :size="14" />Bug reportado por {{ source.author }}</summary>
        <p class="whitespace-pre-wrap mt-2">{{ source.body }}</p>
        <FileLinks :files="source.files" :project-id="source.projectId" />
      </details>
    </div>
    <span class="muted date flex items-center gap-2"
      ><CalendarDays :size="15" />{{ dateLabel(task.deadline) }}</span
    >
    <span class="status" :class="task.status">{{ stages[task.status] }}</span>
    <button v-if="!readonly" class="icon" aria-label="Editar tarea" @click="$emit('edit')">
      <Pencil :size="16" />
    </button>
  </div>
</template>
