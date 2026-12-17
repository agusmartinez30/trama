<script setup lang="ts">
import {
  Plus,
  UserRound,
  Globe,
  Smartphone,
  Store,
  Link2,
  LockKeyhole,
  Eye,
  EyeOff,
  Copy,
  Check,
  Pencil,
  Trash2,
  ExternalLink,
} from 'lucide-vue-next'
import { resourceKinds, type Resource, type Project } from '../../shared/model'
const props = defineProps<{ project: Project; guest: boolean; search: string }>()
const store = useWorkspace()
type Kind = Resource['kind']
const icons = {
  WEB: Globe,
  IOS: Smartphone,
  ANDROID: Smartphone,
  APP_STORE: Store,
  PLAY_STORE: Store,
  TESTFLIGHT: Smartphone,
  ACCOUNT: UserRound,
  OTHER: Link2,
}
const base = computed(() => (props.guest ? store.base : '/api/projects/' + props.project.id))
const items = computed(
  () =>
    props.project.resources?.filter((r) =>
      [r.title, r.url, r.username, r.notes, resourceKinds[r.kind]]
        .join(' ')
        .toLowerCase()
        .includes(props.search.trim().toLowerCase()),
    ) || [],
)
const action = ref<'edit' | 'remove' | ''>('')
const selected = ref<Resource>()
const form = reactive({
  title: '',
  kind: 'WEB' as Kind,
  url: '',
  username: '',
  password: '',
  visible: false,
  notes: '',
})
const clearPassword = ref(false)
const revealId = ref('')
const password = ref('')
const copied = ref('')
let timer: ReturnType<typeof setTimeout>
let seq = 0
function hide() {
  seq++
  clearTimeout(timer)
  revealId.value = ''
  password.value = ''
}
watch(() => props.project.resources, hide)
onUnmounted(hide)
function edit(kind: Kind, r?: Resource) {
  hide()
  store.error = ''
  selected.value = r
  clearPassword.value = false
  Object.assign(form, {
    kind,
    title: r?.title || '',
    url: r?.url || '',
    username: r?.username || '',
    password: '',
    visible: r?.visible || false,
    notes: r?.notes || '',
  })
  action.value = 'edit'
}
function close() {
  action.value = ''
  form.password = ''
}
async function save() {
  const url = base.value + '/resources' + (selected.value ? '/' + selected.value.id : '')
  if (action.value === 'remove') {
    if (await store.send(url, 'DELETE')) close()
    return
  }
  const payload = { ...form, password: clearPassword.value ? null : form.password || undefined }
  if (await store.send(url, selected.value ? 'PATCH' : 'POST', payload)) close()
}
async function reveal(id: string) {
  const had = revealId.value === id
  hide()
  if (had) return
  const request = seq
  try {
    const data = await $fetch<{ password: string }>(base.value + '/secrets/' + id)
    if (seq !== request) return
    password.value = data.password
    revealId.value = id
    timer = setTimeout(hide, 20000)
  } catch {
    store.error = 'No se pudo mostrar la contraseña.'
  }
}
async function copy(value: string, id: string) {
  try {
    await navigator.clipboard.writeText(value)
    copied.value = id
    setTimeout(() => {
      if (copied.value === id) copied.value = ''
    }, 2000)
  } catch {
    store.error = 'No se pudo acceder al portapapeles. Seleccioná el texto para copiarlo.'
  }
}
</script>
<template>
  <section class="space-y-5">
    <div class="section-head">
      <div>
        <h2>Enlaces y accesos</h2>
        <p class="muted text-sm mt-1">Aplicaciones, tiendas y usuarios de prueba</p>
      </div>
      <div v-if="!guest" class="flex gap-2 flex-wrap">
        <UButton color="neutral" variant="outline" @click="edit('ACCOUNT')"
          ><UserRound />Usuario de prueba</UButton
        >
        <UButton @click="edit('WEB')"><Plus />Agregar enlace</UButton>
      </div>
    </div>
    <div v-if="!items.length" class="rows empty">
      <Link2 :size="32" /><b>{{
        search ? 'No hay resultados.' : 'Todavía no hay enlaces ni accesos.'
      }}</b>
      <p v-if="!guest && !search">
        Agregá una versión web, una app de iOS o Android, o un usuario para probarla.
      </p>
    </div>
    <div v-else class="resource-grid">
      <article v-for="r in items" :key="r.id" class="rows resource">
        <div class="flex gap-3 items-center">
          <span class="feedback-icon"><component :is="icons[r.kind]" /></span>
          <div class="grow min-w-0">
            <b>{{ r.title }}</b>
            <p class="muted text-xs">{{ resourceKinds[r.kind] }}</p>
          </div>
          <template v-if="!guest">
            <button class="icon" title="Editar recurso" @click="edit(r.kind, r)">
              <Pencil :size="16" />
            </button>
            <button
              class="icon"
              title="Eliminar recurso"
              @click="
                () => {
                  selected = r
                  action = 'remove'
                }
              "
            >
              <Trash2 :size="16" />
            </button>
          </template>
        </div>
        <div v-if="r.url" class="resource-field">
          <a
            :href="r.url"
            target="_blank"
            rel="noreferrer noopener"
            class="flex items-center gap-2 text-primary min-w-0 grow"
            ><ExternalLink :size="15" /><span class="truncate">{{ r.url }}</span></a
          >
          <button class="icon" title="Copiar enlace" @click="copy(r.url, r.id)">
            <Check v-if="copied === r.id" /><Copy v-else :size="15" />
          </button>
        </div>
        <div v-if="r.username" class="resource-field">
          <span class="grow">{{ r.username }}</span>
          <button class="icon" title="Copiar usuario" @click="copy(r.username, r.id + 'user')">
            <Check v-if="copied === r.id + 'user'" /><Copy v-else :size="15" />
          </button>
        </div>
        <div v-if="r.hasSecret" class="resource-field">
          <span class="grow font-mono whitespace-pre-wrap">{{
            revealId === r.id ? password : '••••••••••'
          }}</span>
          <button
            v-if="revealId === r.id"
            class="icon"
            title="Copiar contraseña"
            @click="copy(password, r.id + 'pass')"
          >
            <Check v-if="copied === r.id + 'pass'" /><Copy v-else :size="15" />
          </button>
          <button
            class="icon"
            :title="revealId === r.id ? 'Ocultar contraseña' : 'Mostrar contraseña'"
            @click="reveal(r.id)"
          >
            <EyeOff v-if="revealId === r.id" /><Eye v-else />
          </button>
        </div>
        <p v-if="r.notes" class="muted whitespace-pre-wrap">{{ r.notes }}</p>
        <span v-if="!guest" class="privacy"
          ><Eye v-if="r.visible" /><LockKeyhole v-else />{{
            r.visible ? 'Visible para el cliente' : 'Solo vos'
          }}</span
        >
      </article>
    </div>
    <UModal
      v-if="action && !guest"
      :open="true"
      :title="
        action === 'remove'
          ? 'Eliminar recurso'
          : selected
            ? 'Editar recurso'
            : form.kind === 'ACCOUNT'
              ? 'Nuevo usuario de prueba'
              : 'Nuevo enlace'
      "
      :close="false"
      :dismissible="!store.busy"
      @update:open="
        (v) => {
          if (!v) close()
        }
      "
    >
      <template #body>
        <form @submit.prevent="save" class="space-y-4">
          <p v-if="action === 'remove'">¿Eliminar «{{ selected?.title }}» del proyecto?</p>
          <template v-else>
            <label v-if="form.kind !== 'ACCOUNT'"
              >Plataforma<select v-model="form.kind">
                <option
                  v-for="(_, k) in resourceKinds"
                  v-show="k !== 'ACCOUNT'"
                  :disabled="k === 'ACCOUNT'"
                  :key="k"
                  :value="k"
                >
                  {{ resourceKinds[k] }}
                </option>
              </select></label
            >
            <label
              >Nombre<input
                v-model.trim="form.title"
                maxlength="100"
                required
                :placeholder="
                  form.kind === 'ACCOUNT' ? 'Ej. Usuario con rol de vendedor' : 'Ej. Versión de pruebas'
                "
            /></label>
            <label
              >Enlace {{ form.kind === 'ACCOUNT' ? '(opcional)' : ''
              }}<input
                v-model.trim="form.url"
                type="url"
                pattern="https?://.+"
                maxlength="2048"
                :required="form.kind !== 'ACCOUNT'"
                placeholder="https://"
            /></label>
            <template v-if="form.kind === 'ACCOUNT'">
              <label
                >Usuario o correo<input
                  v-model.trim="form.username"
                  required
                  maxlength="150"
                  autocomplete="off"
              /></label>
              <label
                >Contraseña de prueba<input
                  v-model="form.password"
                  :disabled="clearPassword"
                  type="password"
                  autocomplete="new-password"
                  maxlength="250"
                  :placeholder="selected?.hasSecret ? 'Dejá en blanco para conservarla' : 'Opcional'"
              /></label>
              <label v-if="selected?.hasSecret" class="only"
                ><input v-model="clearPassword" type="checkbox" />Quitar contraseña guardada</label
              >
            </template>
            <label
              >Instrucciones<textarea
                v-model.trim="form.notes"
                rows="2"
                maxlength="1000"
                placeholder="Versión, entorno o pasos para ingresar"
              />
            </label>
            <label class="only"
              ><input v-model="form.visible" type="checkbox" />Mostrar en el portal del cliente</label
            >
            <p v-if="form.visible" class="muted text-xs">
              Cualquier persona con el enlace del proyecto podrá ver este recurso{{
                form.kind === 'ACCOUNT' ? ', incluida la contraseña. Usá solo cuentas de prueba.' : '.'
              }}
            </p>
          </template>
          <p v-if="store.error" role="alert" class="error">{{ store.error }}</p>
          <div class="actions">
            <UButton variant="outline" color="neutral" @click="close">Cancelar</UButton>
            <UButton
              type="submit"
              :loading="store.busy"
              :color="action === 'remove' ? 'error' : 'primary'"
              >{{ action === 'remove' ? 'Eliminar' : 'Guardar' }}</UButton
            >
          </div>
        </form>
      </template>
    </UModal>
  </section>
</template>
