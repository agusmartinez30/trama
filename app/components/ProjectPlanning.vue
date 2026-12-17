<script setup lang="ts">
import {
  Plus,
  Layers,
  ChevronDown,
  CalendarDays,
  ArrowUp,
  ArrowDown,
  Pencil,
  Trash2,
  Play,
  Check,
  RotateCcw,
  GripVertical,
  Inbox,
} from 'lucide-vue-next'
import {
  sprintStates,
  dateLabel,
  taskGroups,
  type Project,
  type Sprint,
  type Task,
} from '../../shared/model'

const props = defineProps<{ project: Project; guest: boolean; search: string }>()
defineEmits<{ toggle: [task: Task] }>()
const store = useWorkspace()
const base = computed(() => '/api/projects/' + props.project.id)
const phases = computed(() => props.project.sprints || [])
const active = computed(() => phases.value.find((s) => s.state === 'ACTIVE'))
const groups = computed(() => {
  const q = props.search.trim().toLowerCase()
  return taskGroups(props.project)
    .map((group) => {
      const { name, phase, tasks: all } = group
      const matches = [name, phase?.goal].join(' ').toLowerCase().includes(q)
      const tasks = matches
        ? all
        : all.filter((t) => [t.title, t.assignee].join(' ').toLowerCase().includes(q))
      return { ...group, tasks, matches }
    })
    .filter(
      (g) =>
        (g.matches || g.tasks.length) && (!props.guest || g.phase || g.total || !phases.value.length),
    )
})
const collapsed = ref<Record<string, boolean>>({})
const action = ref<'' | 'edit' | 'delete' | 'finish'>('')
const selected = ref<Sprint>()
const form = reactive({ name: '', goal: '', startDate: '', endDate: '' })
const taskDialog = ref(false)
const target = ref<Task>()
const sprintId = ref<string | null>(null)
const moving = ref<Task>()
const over = ref('')
function openTask(id: string | null, t?: Task) {
  target.value = t
  sprintId.value = id
  collapsed.value[id ?? 'backlog'] = false
  store.error = ''
  taskDialog.value = true
}
function open(kind: 'edit' | 'delete' | 'finish', s?: Sprint) {
  selected.value = s
  Object.assign(form, {
    name: s?.name || '',
    goal: s?.goal || '',
    startDate: s?.startDate || '',
    endDate: s?.endDate || '',
  })
  store.error = ''
  action.value = kind
}
async function change(s: Sprint, command: 'up' | 'down' | 'start' | 'reopen' | 'finish') {
  return store.send(base.value + '/sprints/' + s.id, 'PATCH', { action: command })
}
async function save() {
  const s = selected.value
  const path = base.value + '/sprints' + (s ? '/' + s.id : '')
  let ok = false
  if (action.value === 'delete' && s) ok = await store.send(path, 'DELETE')
  else if (action.value === 'finish' && s) ok = await change(s, 'finish')
  else if (action.value === 'edit') {
    if (form.startDate && form.endDate && form.startDate > form.endDate) {
      store.error = 'El cierre debe ser igual o posterior al inicio.'
      return
    }
    ok = await store.send(path, s ? 'PATCH' : 'POST', {
      ...form,
      startDate: form.startDate || null,
      endDate: form.endDate || null,
    })
  }
  if (ok) {
    if (action.value !== 'edit') collapsed.value.backlog = false
    action.value = ''
  }
}
function startDrag(e: DragEvent, t: Task) {
  if (!e.dataTransfer || props.guest) return
  moving.value = t
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('text/plain', t.id)
}
function endDrag() {
  moving.value = undefined
  over.value = ''
}
function allowDrop(e: DragEvent, s: Sprint | null) {
  if (!moving.value || props.guest || s?.state === 'DONE' || moving.value.sprintId === (s?.id ?? null))
    return
  e.preventDefault()
  over.value = s?.id ?? 'backlog'
}
async function drop(s: Sprint | null) {
  const t = moving.value
  endDrag()
  const id = s?.id ?? null
  if (!t || t.sprintId === id || s?.state === 'DONE' || props.guest) return
  if (await store.send(base.value + '/tasks/' + t.id, 'PATCH', { sprintId: id }))
    collapsed.value[id ?? 'backlog'] = false
}
</script>
<template>
  <section class="space-y-4">
    <div class="section-head">
      <div>
        <h2>Etapas y tareas</h2>
        <p class="muted mt-1 text-sm">
          {{
            active
              ? 'En curso · ' + active.name
              : phases.length
                ? 'Avance por etapa'
                : 'Las tareas sin etapa se agrupan en el backlog.'
          }}
        </p>
      </div>
      <div v-if="!guest" class="flex gap-2 flex-wrap">
        <UButton color="neutral" variant="outline" @click="open('edit')"><Layers />Nueva etapa</UButton>
        <UButton @click="openTask(active?.id ?? null)"><Plus />Nueva tarea</UButton>
      </div>
    </div>
    <article
      v-for="g in groups"
      :key="g.id ?? 'backlog'"
      class="rows sprint"
      :class="{ running: g.phase?.state === 'ACTIVE', dropzone: over === (g.id ?? 'backlog') }"
      @dragover="allowDrop($event, g.phase)"
      @dragleave="
        (e) => {
          if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node | null)) over = ''
        }
      "
      @drop.prevent="drop(g.phase)"
    >
      <div class="sprint-top">
        <div class="sprint-title">
          <button
            class="group-name"
            :aria-expanded="!collapsed[g.id ?? 'backlog']"
            @click="collapsed[g.id ?? 'backlog'] = !collapsed[g.id ?? 'backlog']"
          >
            <ChevronDown :class="{ closed: collapsed[g.id ?? 'backlog'] }" :size="16" />
            <span v-if="g.phase" class="number">{{ String(g.index + 1).padStart(2, '0') }}</span><Inbox
              v-else
            />
            <strong>{{ g.name }}</strong>
          </button>
          <span v-if="g.phase" class="status" :class="g.phase.state">{{
            sprintStates[g.phase.state]
          }}</span>
        </div>
        <div v-if="!guest" class="phase-actions">
          <template v-if="g.phase">
            <button class="command" v-if="g.phase.state === 'ACTIVE'" @click="open('finish', g.phase)">
              <Check :size="14" /> Finalizar
            </button>
            <button
              class="command"
              v-else-if="g.phase.state === 'DONE'"
              @click="change(g.phase, 'reopen')"
            >
              <RotateCcw :size="14" /> Reabrir
            </button>
            <button
              class="command"
              v-else
              :disabled="!!active || store.busy"
              :title="active ? 'Finalizá primero la etapa activa' : 'Iniciar etapa'"
              @click="change(g.phase, 'start')"
            >
              <Play :size="14" /> Iniciar
            </button>
            <template v-if="phases.length > 1">
              <button
                class="icon"
                :disabled="!g.index || store.busy"
                title="Subir etapa"
                @click="change(g.phase, 'up')"
              >
                <ArrowUp :size="16" />
              </button>
              <button
                class="icon"
                :disabled="g.index === phases.length - 1 || store.busy"
                title="Bajar etapa"
                @click="change(g.phase, 'down')"
              >
                <ArrowDown :size="16" />
              </button>
            </template>
            <button class="icon" title="Editar etapa" @click="open('edit', g.phase)">
              <Pencil :size="15" />
            </button>
            <button class="icon" title="Eliminar etapa" @click="open('delete', g.phase)">
              <Trash2 :size="15" />
            </button>
          </template>
          <button
            class="icon add"
            v-if="g.phase?.state !== 'DONE'"
            :aria-label="'Agregar tarea a ' + g.name"
            title="Agregar tarea"
            @click="openTask(g.id)"
          >
            <Plus />
          </button>
        </div>
        <div class="sprint-meta">
          <span
            v-if="g.phase && (g.phase.startDate || g.phase.endDate)"
            class="flex items-center gap-1.5"
          >
            <CalendarDays :size="14" />{{
              g.phase.startDate ? dateLabel(g.phase.startDate) : 'Sin inicio'
            }}
            — {{ g.phase.endDate ? dateLabel(g.phase.endDate) : 'Sin cierre' }}
          </span>
          <span v-else-if="!g.phase" class="muted">Sin etapa asignada</span>
          <div class="mini-progress">
            <div class="track">
              <div :style="{ width: g.percent + '%' }" />
            </div>
            <span v-if="g.phase">{{ g.percent }}%</span>
            <span>{{ g.done }} de {{ g.total }} hechas</span>
          </div>
        </div>
        <p v-if="g.phase?.goal" class="goal">{{ g.phase.goal }}</p>
      </div>
      <template v-if="!collapsed[g.id ?? 'backlog']">
        <div class="planning-row" v-for="t in g.tasks" :key="t.id">
          <span
            v-if="!guest && phases.length"
            class="grip"
            draggable="true"
            title="Arrastrar a otra etapa"
            @dragstart="startDrag($event, t)"
            @dragend="endDrag"
            ><GripVertical :size="16"
          /></span>
          <TaskRow
            :task="t"
            :source="t.feedbackId ? project.feedback.find((f) => f.id === t.feedbackId) : undefined"
            :readonly="guest"
            @toggle="$emit('toggle', t)"
            @edit="openTask(g.id, t)"
          />
        </div>
        <div v-if="!g.tasks.length" class="no-tasks">
          <button v-if="!guest && g.phase?.state !== 'DONE'" @click="openTask(g.id)">
            <Plus :size="16" /> Agregar tarea
          </button>
          <span v-else>Sin tareas</span>
        </div>
      </template>
    </article>
    <p v-if="!groups.length" class="empty">No hay etapas ni tareas que coincidan con la búsqueda.</p>
    <WorkspaceDialog
      v-if="taskDialog && !guest"
      mode="task"
      :project="project"
      :task="target"
      :sprint-id="sprintId"
      @close="taskDialog = false"
    />
    <UModal
      v-if="action && !guest"
      :open="true"
      :title="
        action === 'delete'
          ? 'Eliminar etapa'
          : action === 'finish'
            ? 'Finalizar etapa'
            : selected
              ? 'Editar etapa'
              : 'Nueva etapa'
      "
      :close="false"
      :dismissible="!store.busy"
      @update:open="
        (v) => {
          if (!v) action = ''
        }
      "
    >
      <template #body>
        <form class="space-y-4" @submit.prevent="save">
          <p v-if="action === 'delete'">
            ¿Eliminar «{{ selected?.name }}»? Todas sus tareas pasarán al backlog y conservarán su
            estado.
          </p>
          <p v-else-if="action === 'finish'">
            ¿Finalizar «{{ selected?.name }}»? Las tareas completadas quedarán en esta etapa. Las demás
            volverán al backlog.
          </p>
          <template v-else>
            <label
              >Nombre de la etapa<input
                v-model.trim="form.name"
                required
                maxlength="90"
                placeholder="Ej. Sprint 1 · Diseño y prototipo"
            /></label>
            <label
              >Objetivo<textarea
                v-model.trim="form.goal"
                maxlength="1000"
                rows="3"
                placeholder="¿Qué se espera entregar?"
              />
            </label>
            <div class="pair">
              <label>Inicio<input v-model="form.startDate" type="date" max="9999-12-31" /></label>
              <label
                >Cierre<input v-model="form.endDate" type="date" :min="form.startDate" max="9999-12-31"
              /></label>
            </div>
            <p class="muted text-xs">
              El cliente podrá consultar la etapa, su objetivo y sus tareas desde el portal.
            </p>
          </template>
          <p v-if="store.error" role="alert" class="error">{{ store.error }}</p>
          <div class="actions">
            <UButton color="neutral" variant="outline" @click="action = ''">Cancelar</UButton>
            <UButton
              type="submit"
              :loading="store.busy"
              :color="action === 'delete' ? 'error' : 'primary'"
              >{{
                action === 'delete'
                  ? 'Eliminar'
                  : action === 'finish'
                    ? 'Finalizar etapa'
                    : selected
                      ? 'Guardar cambios'
                      : 'Crear etapa'
              }}</UButton
            >
          </div>
        </form>
      </template>
    </UModal>
  </section>
</template>
<style scoped>
.sprint {
  overflow: hidden;
  transition:
    box-shadow 0.15s,
    border-color 0.15s;
}
.running {
  border-color: #c5d0ff;
}
.dropzone {
  box-shadow: 0 0 0 3px #c0caff;
  border-color: var(--blue);
}
.sprint-top {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 17px 20px;
  background: #fafbfe;
}
.running .sprint-top {
  background: #f5f7ff;
}
.sprint-title,
.group-name,
.phase-actions,
.sprint-meta,
.mini-progress,
.command,
.no-tasks button {
  display: flex;
  align-items: center;
  gap: 9px;
}
.sprint-title,
.sprint-meta {
  flex-wrap: wrap;
}
.group-name {
  min-width: 0;
  text-align: left;
  overflow-wrap: anywhere;
  font-size: 16px;
}
.group-name strong {
  font-weight: 640;
  letter-spacing: -0.025em;
}
.closed {
  transform: rotate(-90deg);
}
.number {
  color: #4054d7;
  background: #e7ebff;
  border-radius: 7px;
  padding: 4px 6px;
  font-size: 12px;
  font-weight: 650;
}
.sprint-meta,
.goal {
  font-size: 12px;
  color: var(--muted);
  grid-column: 1/-1;
  padding-left: 25px;
}
.goal {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font-size: 13px;
}
.mini-progress {
  margin-left: auto;
  font-weight: 500;
  white-space: nowrap;
}
.mini-progress .track {
  width: 90px;
  margin: 0;
  background: #e5e9f3;
}
.phase-actions {
  gap: 2px;
}
.phase-actions button:disabled {
  opacity: 0.35;
}
.command,
.add {
  color: var(--blue);
  background: white;
  border: 1px solid #dbe1f5;
  min-height: 30px;
}
.command {
  font-size: 12px;
  font-weight: 550;
  gap: 5px;
  border-radius: 8px;
  padding: 0 9px;
  margin-right: 6px;
}
.add {
  margin-left: 5px;
}
.planning-row,
.no-tasks {
  border-top: 1px solid var(--line);
  display: flex;
  align-items: center;
}
.planning-row :deep(.task-row) {
  flex: 1;
  min-width: 0;
  padding-block: 13px;
}
.grip {
  cursor: grab;
  color: #95a0b4;
  padding: 10px 0 10px 15px;
}
.grip + :deep(.task-row) {
  padding-left: 5px;
}
.no-tasks {
  color: var(--muted);
  font-size: 13px;
  padding: 18px 24px;
}
.no-tasks button:hover {
  color: var(--blue);
}
@media (max-width: 820px) {
  .sprint-top {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    padding: 14px;
  }
  .sprint-meta,
  .goal {
    padding-left: 0;
  }
  .phase-actions {
    order: 4;
    justify-content: flex-end;
  }
  .grip {
    display: none;
  }
  .mini-progress {
    margin-left: 0;
  }
  .sprint-meta {
    justify-content: space-between;
  }
  .sprint-title {
    gap: 7px;
  }
}
</style>
