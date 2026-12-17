<script setup lang="ts">
import { Copy, ExternalLink, RefreshCw, Unlink, Check, Bug, MessageSquareText } from 'lucide-vue-next'
import { states, stages, type Project, type Task } from '../../shared/model'

const props = defineProps<{
  mode: string
  project?: Project
  task?: Task
  sprintId?: string | null
  path?: string
  subject?: string
}>()
const emit = defineEmits<{ close: []; deleted: []; submitted: [] }>()
const store = useWorkspace()
const p = props.project
const t = props.task
const project = reactive({
  name: p?.name || '',
  client: p?.client || '',
  clientEmail: p?.clientEmail || '',
  description: p?.description || '',
  deadline: p?.deadline || '',
  status: p?.status || 'ACTIVE',
  cover: p?.cover ?? store.projects.length % 6,
})
const task = reactive({
  sprintId: t?.sprintId ?? props.sprintId ?? null,
  title: t?.title || '',
  assignee: t?.assignee || '',
  status: t?.status || 'TODO',
  deadline: t?.deadline || '',
})
const note = reactive({ author: '', body: '', type: props.mode === 'bug' ? 'BUG' : 'NOTE' })
const files = ref<File[]>([])
const title = computed(
  () =>
    ({
      project: p ? 'Editar proyecto' : 'Nuevo proyecto',
      task: t ? 'Editar tarea' : 'Nueva tarea',
      bug: 'Reportar bug',
      note: 'Agregar nota',
      share: 'Compartir proyecto',
      remove: 'Confirmar eliminación',
    })[props.mode] || '',
)
const form = ref(props.mode)
const url = computed(() =>
  props.project?.token ? window.location.origin + '/c/' + props.project.token : '',
)
const copied = ref(false)
const linkAction = ref('')
const linkInput = ref<HTMLInputElement>()
const clients = computed(() => [...new Set(store.projects.map((x) => x.client))])
const people = computed(() => [
  ...new Set(store.projects.flatMap((x) => x.tasks.map((y) => y.assignee)).filter(Boolean)),
])
const base = '/api/projects/' + p?.id
async function save() {
  let ok = false
  if (form.value === 'remove') {
    const path = t ? base + '/tasks/' + t.id : props.path
    if (!path) return
    ok = await store.send(path, 'DELETE')
    if (ok) emit('deleted')
  } else if (form.value === 'project') {
    ok = await store.send(p ? base : '/api/projects', p ? 'PATCH' : 'POST', {
      ...project,
      clientEmail: project.clientEmail || null,
      deadline: project.deadline || null,
    })
  } else if (form.value === 'task') {
    ok = await store.send(base + '/tasks' + (t ? '/' + t.id : ''), t ? 'PATCH' : 'POST', {
      ...task,
      deadline: task.deadline || null,
    })
  } else {
    ok = await store.send(
      (store.token ? store.base : base) + '/feedback',
      'POST',
      withFiles(note, files.value),
    )
    if (ok) emit('submitted')
  }
  if (ok) emit('close')
}
async function changeLink() {
  await store.send(base + '/link', linkAction.value === 'revocar' ? 'DELETE' : 'POST')
  copied.value = false
  linkAction.value = ''
}
async function copy() {
  try {
    await navigator.clipboard.writeText(url.value)
    copied.value = true
  } catch {
    linkInput.value?.select()
    store.error = 'Copiá el enlace seleccionado con Ctrl+C.'
  }
}
</script>
<template>
  <UModal
    :open="true"
    :title="form === 'remove' ? 'Confirmar eliminación' : title"
    :close="false"
    :dismissible="!store.busy"
    @update:open="
      (v) => {
        if (!v) emit('close')
      }
    "
  >
    <template #body>
      <div v-if="mode === 'share'" class="space-y-5">
        <p>
          Cualquier persona con el enlace podrá ver las etapas, hitos, tareas, responsables y aportes de
          <b>{{ project.name }}</b>, descargar sus adjuntos, reportar bugs, convertir bugs abiertos en
          tareas y agregar notas. También verá los recursos que marques para compartir, incluidas las
          credenciales de prueba. Podrá agregar cuentas y consultar las que compartas en Cuentas. Las
          contraseñas y notas de esas cuentas quedan privadas.
        </p>
        <p v-if="p?.financesVisible" class="muted">
          Los presupuestos y pagos con sus archivos también están visibles. Quien tenga el enlace puede
          aprobar o rechazar presupuestos pendientes.
        </p>
        <template v-if="url">
          <div class="flex gap-2">
            <input
              ref="linkInput"
              aria-label="Enlace del cliente"
              :value="url"
              readonly
              @focus="linkInput?.select()"
            />
            <UButton @click="copy"
              ><Check v-if="copied" /><Copy v-else />{{ copied ? 'Copiado' : 'Copiar' }}</UButton
            >
          </div>
          <a
            class="text-primary inline-flex items-center gap-2"
            :href="url"
            target="_blank"
            rel="noreferrer"
            ><ExternalLink /> Ver como cliente</a
          >
          <p v-if="/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/)/.test(url)" class="muted text-xs">
            Este enlace funciona en este equipo. Para enviarlo a un cliente remoto, publicá la app en un
            dominio accesible.
          </p>
          <div v-if="!linkAction" class="flex flex-wrap gap-3">
            <UButton variant="outline" color="neutral" @click="linkAction = 'renovar'"
              ><RefreshCw /> Renovar enlace</UButton
            >
            <UButton variant="ghost" color="error" @click="linkAction = 'revocar'"
              ><Unlink /> Revocar</UButton
            >
          </div>
          <div v-else>
            <p class="mb-3">El enlace anterior dejará de funcionar.</p>
            <UButton :loading="store.busy" color="error" @click="changeLink"
              >Confirmar y {{ linkAction }}</UButton
            >
            <UButton color="neutral" variant="ghost" @click="linkAction = ''">Cancelar</UButton>
          </div>
        </template>
        <div class="actions">
          <UButton color="neutral" variant="outline" @click="emit('close')">Cerrar</UButton>
          <UButton v-if="!url" :loading="store.busy" @click="changeLink">Crear enlace</UButton>
        </div>
      </div>
      <form v-else class="space-y-4" @submit.prevent="save">
        <p v-if="form === 'remove'">
          ¿Querés eliminar {{ t ? 'la tarea «' + t.title + '»' : subject }}?
          {{
            !t && subject === 'este proyecto'
              ? 'También se borrarán etapas, tareas, aportes, archivos, movimientos, cuentas, accesos e hitos.'
              : ''
          }}
          Esta acción es permanente.
        </p>
        <template v-else-if="form === 'project'">
          <label
            >Nombre del proyecto<input
              v-model.trim="project.name"
              required
              maxlength="90"
              placeholder="Ej. Sitio institucional"
              autofocus
          /></label>
          <label
            >Cliente<input
              v-model.trim="project.client"
              required
              maxlength="80"
              list="clients"
              placeholder="Nombre del cliente"
          /></label>
          <datalist id="clients">
            <option v-for="c in clients" :key="c">{{ c }}</option>
          </datalist>
          <label
            >Correo del cliente (opcional)<input
              v-model.trim="project.clientEmail"
              type="email"
              maxlength="254"
              placeholder="Para avisos de hitos"
          /></label>
          <div class="pair">
            <label
              >Estado<select v-model="project.status">
                <option v-for="(name, key) in states" :key="key" :value="key">{{ name }}</option>
              </select></label
            >
            <label
              >Fecha de entrega<input v-model="project.deadline" type="date" max="9999-12-31"
            /></label>
          </div>
          <label
            >Descripción<textarea
              v-model="project.description"
              maxlength="2000"
              placeholder="Objetivos y alcance del proyecto"
              rows="3"
            />
          </label>
          <fieldset>
            <legend>Portada</legend>
            <div class="flex gap-2 mt-2">
              <button
                v-for="i in 6"
                :key="i"
                type="button"
                class="swatch"
                :class="{ picked: project.cover === i - 1 }"
                :aria-label="'Portada ' + i"
                :style="{ backgroundImage: 'url(/cover-' + (i - 1) + '.png)' }"
                @click="project.cover = i - 1"
              />
            </div>
          </fieldset>
        </template>
        <template v-else-if="form === 'task'">
          <label
            >Tarea<input
              v-model.trim="task.title"
              required
              maxlength="180"
              autofocus
              placeholder="¿Qué hay que hacer?"
          /></label>
          <label
            >Responsable<input
              v-model.trim="task.assignee"
              list="people"
              maxlength="70"
              placeholder="Nombre de la persona"
          /></label>
          <datalist id="people">
            <option v-for="name in people" :key="name">{{ name }}</option>
          </datalist>
          <label
            >Etapa<select v-model="task.sprintId">
              <option :value="null">Backlog · Sin etapa</option>
              <option v-for="s in p?.sprints" :key="s.id" :value="s.id" :disabled="s.state === 'DONE'">
                {{ s.name }}{{ s.state === 'DONE' ? ' · Finalizada' : '' }}
              </option>
            </select></label
          >
          <p
            v-if="
              task.status !== 'DONE' &&
              p?.sprints?.some((s) => s.id === task.sprintId && s.state === 'DONE')
            "
            class="muted text-xs"
          >
            Al reabrir esta tarea volverá al backlog.
          </p>
          <div class="pair">
            <label
              >Estado<select v-model="task.status">
                <option v-for="(name, key) in stages" :key="key" :value="key">{{ name }}</option>
              </select></label
            >
            <label>Plazo<input v-model="task.deadline" type="date" max="9999-12-31" /></label>
          </div>
        </template>
        <template v-else>
          <div class="flex gap-2">
            <UButton
              type="button"
              :variant="note.type === 'NOTE' ? 'soft' : 'outline'"
              @click="note.type = 'NOTE'"
              ><MessageSquareText /> Nota</UButton
            >
            <UButton
              type="button"
              :variant="note.type === 'BUG' ? 'soft' : 'outline'"
              @click="note.type = 'BUG'"
              ><Bug /> Bug</UButton
            >
          </div>
          <label
            >Tu nombre<input v-model.trim="note.author" required maxlength="70" placeholder="Nombre"
          /></label>
          <label
            >{{ note.type === 'BUG' ? '¿Qué problema encontraste?' : 'Tu nota'
            }}<textarea
              v-model.trim="note.body"
              required
              maxlength="2000"
              rows="5"
              :placeholder="
                note.type === 'BUG' ? 'Contanos qué pasó y cómo reproducirlo' : 'Escribí tu comentario'
              "
            />
          </label>
          <FilePicker v-model="files" />
          <p class="text-xs muted">
            Las notas, los bugs y sus adjuntos se comparten con quienes tengan el enlace del proyecto.
          </p>
        </template>
        <div class="actions">
          <UButton
            v-if="t && form === 'task'"
            class="mr-auto"
            color="error"
            variant="ghost"
            @click="form = 'remove'"
            >Eliminar</UButton
          >
          <UButton color="neutral" variant="outline" @click="emit('close')">Cancelar</UButton>
          <UButton type="submit" :color="form === 'remove' ? 'error' : 'primary'" :loading="store.busy">
            {{
              form === 'remove'
                ? 'Eliminar'
                : form === 'project' && !p
                  ? 'Crear proyecto'
                  : form === 'task' && !t
                    ? 'Crear tarea'
                    : ['note', 'bug'].includes(form)
                      ? 'Enviar'
                      : 'Guardar cambios'
            }}
          </UButton>
        </div>
      </form>
      <p v-if="store.error" role="alert" class="error">{{ store.error }}</p>
    </template>
  </UModal>
</template>
