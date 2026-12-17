<script setup lang="ts">
import { Bug, MessageSquareText, Check, Undo2, Trash2, ListPlus, SquareCheckBig } from 'lucide-vue-next'
import { dateLabel, stages, type Feedback } from '../../shared/model'
const props = defineProps<{ entry: Feedback; project?: string; readonly?: boolean }>()
defineEmits<{ toggle: []; remove: []; open: [] }>()
const store = useWorkspace()
const confirming = ref(false)
async function convert() {
  const base = props.readonly ? store.base : '/api/projects/' + props.entry.projectId
  if (await store.send(base + '/bug-tasks/' + props.entry.id, 'POST')) confirming.value = false
}
</script>
<template>
  <div class="row items-start">
    <span class="feedback-icon" :class="entry.type"
      ><Bug v-if="entry.type === 'BUG'" /><MessageSquareText v-else
    /></span>
    <div class="grow min-w-0">
      <b>{{ entry.author }}</b> · {{ entry.type === 'BUG' ? 'Bug' : 'Nota' }}
      <span v-if="entry.resolved" class="status DONE ml-2">Resuelto</span>
      <p class="muted text-xs mt-1">
        <button v-if="project" class="text-primary" @click="$emit('open')">{{ project }} ·</button
        >{{ dateLabel(entry.createdAt) }}
      </p>
      <p class="mt-2 whitespace-pre-wrap">{{ entry.body }}</p>
      <FileLinks :files="entry.files" :project-id="entry.projectId" />
      <div v-if="entry.task" class="linked-task">
        <div class="flex flex-wrap items-center gap-2">
          <SquareCheckBig :size="16" />Tarea vinculada
          <span class="status" :class="entry.task.status">{{ stages[entry.task.status] }}</span>
        </div>
        <p class="mt-1">{{ entry.task.title }}</p>
      </div>
      <template v-else-if="entry.type === 'BUG' && !entry.resolved">
        <div v-if="confirming" class="linked-task">
          <p>
            Se creará una tarea pendiente en este proyecto con el texto del bug y acceso a sus archivos.
          </p>
          <div class="flex flex-wrap gap-2 mt-3">
            <UButton variant="outline" color="neutral" @click="confirming = false">Cancelar</UButton>
            <UButton :loading="store.busy" @click="convert">Crear tarea</UButton>
          </div>
        </div>
        <UButton v-else class="mt-3" variant="soft" @click="confirming = true"
          ><ListPlus />Convertir en tarea</UButton
        >
      </template>
    </div>
    <template v-if="!readonly">
      <button
        class="icon"
        :title="
          entry.task
            ? entry.resolved
              ? 'Reabrir bug y tarea'
              : 'Resolver bug y completar tarea'
            : entry.resolved
              ? 'Reabrir'
              : 'Marcar como resuelto'
        "
        @click="$emit('toggle')"
      >
        <Undo2 v-if="entry.resolved" /><Check v-else />
      </button>
      <button class="icon" title="Eliminar aporte" @click="$emit('remove')">
        <Trash2 :size="16" />
      </button>
    </template>
  </div>
</template>
