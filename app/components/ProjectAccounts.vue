<script setup lang="ts">
import {
  LockKeyhole,
  Plus,
  Pencil,
  Trash2,
  ExternalLink,
  Copy,
  Check,
  Eye,
  EyeOff,
  KeyRound,
  UserRound,
  Share2,
  RefreshCw,
} from 'lucide-vue-next'
import type { ServiceAccount } from '../../shared/model'
const props = defineProps<{ projectId: string; search: string; guest: boolean }>()
const store = useWorkspace()
const base = (props.guest ? store.base : '/api/projects/' + props.projectId) + '/accounts'
const providers = [
  'Google',
  'Apple',
  'Google Play Console',
  'Apple Developer',
  'App Store Connect',
  'Firebase',
  'GitHub',
  'Microsoft',
  'AWS',
  'Vercel',
  'Cloudflare',
]
const accounts = ref<ServiceAccount[]>([])
const visible = computed(() =>
  accounts.value.filter((a) =>
    [a.provider, a.username, a.owner, a.notes, a.url]
      .join(' ')
      .toLowerCase()
      .includes(props.search.toLowerCase().trim()),
  ),
)
const loading = ref(true)
const failed = ref(false)
const action = ref<'' | 'edit' | 'remove' | 'share'>('')
const notice = ref('')
const heading = computed(() => {
  if (action.value === 'share')
    return selected.value?.sharedWithClient ? 'Dejar de compartir' : 'Compartir con el cliente'
  if (action.value === 'remove') return 'Eliminar cuenta'
  if (props.guest) return 'Agregar cuenta'
  return selected.value ? 'Editar cuenta' : 'Nueva cuenta'
})
const selected = ref<ServiceAccount>()
const form = reactive({ provider: '', username: '', owner: '', url: '', notes: '', password: '' })
const clear = ref(false)
const revealed = ref('')
const copied = ref('')
const password = ref('')
const requesting = ref(false)
let generation = 0
let timer: ReturnType<typeof setTimeout>
function hide() {
  generation++
  revealed.value = ''
  password.value = ''
  clearTimeout(timer)
}
let refreshTimer: ReturnType<typeof setInterval>
let loadSeq = 0
async function load(quiet = false) {
  const seq = ++loadSeq
  if (!quiet) {
    hide()
    loading.value = true
  }
  try {
    const data = await $fetch<ServiceAccount[]>(base)
    if (seq !== loadSeq) return
    accounts.value = data
    failed.value = false
  } catch {
    if (seq !== loadSeq) return
    accounts.value = []
    failed.value = true
  } finally {
    if (seq === loadSeq) loading.value = false
  }
}
function refresh() {
  if (
    !document.hidden &&
    !action.value &&
    !loading.value &&
    !store.busy &&
    !revealed.value &&
    !requesting.value
  )
    load(true)
}
function onVisibility() {
  hide()
  refresh()
}
onMounted(() => {
  load()
  refreshTimer = setInterval(refresh, 15000)
  document.addEventListener('visibilitychange', onVisibility)
})
onUnmounted(() => {
  hide()
  loadSeq++
  clearInterval(refreshTimer)
  document.removeEventListener('visibilitychange', onVisibility)
})
watch(() => props.search, hide)
function open(mode: 'edit' | 'remove' | 'share', a?: ServiceAccount) {
  if (props.guest && (mode !== 'edit' || a)) return
  hide()
  notice.value = ''
  selected.value = a
  action.value = mode
  clear.value = false
  store.error = ''
  Object.assign(form, {
    provider: a?.provider || '',
    username: a?.username || '',
    url: a?.url || '',
    notes: a?.notes || '',
    owner: a?.owner || '',
    password: '',
  })
}
function close() {
  form.password = ''
  action.value = ''
}
async function save() {
  const a = selected.value
  const url = base + (a ? '/' + a.id : '')
  const remove = action.value === 'remove'
  const { password: secret, ...fields } = form
  let ok = false
  if (props.guest) {
    ok = await store.send(base, 'POST', fields)
    if (ok)
      notice.value = 'Cuenta enviada al administrador. Aparecerá en esta lista si decide compartirla.'
  } else if (action.value === 'share' && a) {
    const { provider, username, owner, url: link } = a
    ok = await store.send(
      url,
      'PATCH',
      a.sharedWithClient
        ? { sharedWithClient: false }
        : { sharedWithClient: true, preview: { provider, username, owner, url: link } },
    )
    if (ok)
      notice.value = a.sharedWithClient
        ? 'La cuenta ya no está disponible desde el enlace.'
        : 'Cuenta compartida en el portal del cliente.'
  } else {
    ok = await store.send(
      url,
      remove ? 'DELETE' : a ? 'PATCH' : 'POST',
      remove ? undefined : { ...fields, password: clear.value ? null : secret || undefined },
    )
    if (ok && a?.sharedWithClient && !remove)
      notice.value = 'La cuenta editada volvió a ser privada. Podés compartirla de nuevo.'
  }
  if (ok) {
    close()
    await load()
  }
}
async function reveal(a: ServiceAccount) {
  if (props.guest) return
  const already = revealed.value === a.id
  hide()
  if (already || requesting.value) return
  const seq = generation
  requesting.value = true
  try {
    const response = await $fetch<{ password: string }>(base + '/' + a.id, {
      method: 'POST',
      headers: { 'x-trama': '1' },
    })
    if (seq !== generation) return
    password.value = response.password
    revealed.value = a.id
    timer = setTimeout(hide, 20000)
  } catch {
    store.error = 'No se pudo mostrar la contraseña.'
  } finally {
    requesting.value = false
  }
}
async function copy(value: string, id: string) {
  try {
    await navigator.clipboard.writeText(value)
    copied.value = id
    setTimeout(() => {
      if (copied.value === id) copied.value = ''
    }, 1800)
  } catch {
    store.error = 'No se pudo copiar. Seleccioná el texto para copiarlo.'
  }
}
</script>
<template>
  <section class="space-y-5">
    <div class="section-head">
      <div>
        <h2>Cuentas del proyecto</h2>
        <p class="privacy mt-1">
          <LockKeyhole />{{
            guest
              ? 'Solo se muestran las cuentas compartidas con vos.'
              : 'Privadas por defecto. Elegí qué cuentas mostrar en el portal.'
          }}
        </p>
      </div>
      <div class="flex items-center gap-2">
        <button class="icon" title="Actualizar cuentas" :disabled="loading" @click="load()">
          <RefreshCw :size="16" />
        </button>
        <UButton @click="open('edit')"><Plus />{{ guest ? 'Agregar cuenta' : 'Nueva cuenta' }}</UButton>
      </div>
    </div>
    <p v-if="notice" role="status" class="account-notice"><Check :size="16" />{{ notice }}</p>
    <p v-if="loading" class="muted">Cargando cuentas…</p>
    <div v-else-if="failed" class="rows empty">
      No se pudieron consultar las cuentas.<UButton variant="outline" @click="load()"
        >Reintentar</UButton
      >
    </div>
    <div v-else-if="!visible.length" class="rows empty">
      <KeyRound :size="32" /><b>{{
        search
          ? 'No hay resultados.'
          : guest
            ? 'Todavía no hay cuentas compartidas.'
            : 'Todavía no hay cuentas.'
      }}</b>
      <p v-if="!search">
        {{
          guest
            ? 'Podés enviar al administrador los datos de una cuenta de Google, Apple u otro servicio.'
            : 'Registrá las cuentas de Google, Apple y otros servicios que usás para este proyecto.'
        }}
      </p>
    </div>
    <div v-else class="resource-grid">
      <article v-for="a in visible" :key="a.id" class="rows resource">
        <div class="flex gap-2 items-center">
          <span class="feedback-icon"><KeyRound /></span>
          <div class="grow min-w-0">
            <b>{{ a.provider }}</b>
            <p v-if="a.owner" class="muted text-xs">Titular · {{ a.owner }}</p>
          </div>
          <button v-if="!guest" class="icon" title="Editar cuenta" @click="open('edit', a)">
            <Pencil :size="16" />
          </button>
          <button v-if="!guest" class="icon" title="Eliminar cuenta" @click="open('remove', a)">
            <Trash2 :size="16" />
          </button>
        </div>
        <div v-if="!guest" class="flex items-center flex-wrap gap-2">
          <span class="status" :class="a.sharedWithClient ? 'DONE' : 'PLANNED'">{{
            a.sharedWithClient ? 'Compartida' : 'Privada'
          }}</span>
          <span v-if="a.submittedByClient" class="text-xs text-primary">Enviada desde el portal</span>
        </div>
        <div class="resource-field">
          <UserRound :size="15" /><span class="grow min-w-0">{{ a.username }}</span>
          <button class="icon" title="Copiar usuario" @click="copy(a.username, a.id)">
            <Check v-if="copied === a.id" /><Copy v-else :size="15" />
          </button>
        </div>
        <div v-if="!guest && a.hasSecret" class="resource-field">
          <LockKeyhole :size="15" />
          <span class="grow min-w-0 font-mono whitespace-pre-wrap">{{
            a.id === revealed ? password : '••••••••••'
          }}</span>
          <button
            v-if="a.id === revealed"
            class="icon"
            title="Copiar contraseña"
            @click="copy(password, 'secret' + a.id)"
          >
            <Check v-if="copied === 'secret' + a.id" /><Copy v-else :size="15" />
          </button>
          <button
            class="icon"
            :disabled="requesting"
            :title="a.id === revealed ? 'Ocultar contraseña' : 'Mostrar contraseña'"
            @click="reveal(a)"
          >
            <EyeOff v-if="a.id === revealed" /><Eye v-else />
          </button>
        </div>
        <p v-if="!guest && a.notes" class="muted whitespace-pre-wrap">{{ a.notes }}</p>
        <a
          v-if="a.url"
          :href="a.url"
          rel="noopener noreferrer"
          target="_blank"
          class="inline-flex items-center gap-2 text-primary text-sm"
          ><ExternalLink :size="15" />{{ a.url }}</a
        >
        <div v-if="!guest" class="mt-auto">
          <UButton
            variant="outline"
            :color="a.sharedWithClient ? 'neutral' : 'primary'"
            @click="open('share', a)"
          >
            <EyeOff v-if="a.sharedWithClient" :size="15" /><Share2 v-else :size="15" />
            {{ a.sharedWithClient ? 'Dejar de compartir' : 'Compartir con el cliente' }}
          </UButton>
        </div>
      </article>
    </div>
    <UModal
      v-if="action"
      :open="true"
      :title="heading"
      :dismissible="!store.busy"
      :close="false"
      @update:open="
        (v) => {
          if (!v) close()
        }
      "
    >
      <template #body>
        <form class="space-y-4" @submit.prevent="save">
          <p v-if="action === 'remove'">
            ¿Eliminar el registro de {{ selected?.username }} en {{ selected?.provider }}? Se borrará de
            Trama y la cuenta seguirá existiendo en el proveedor.
          </p>
          <template v-else-if="action === 'share' && selected">
            <p v-if="selected.sharedWithClient">
              El portal dejará de mostrar esta cuenta. La conservarás en tu panel.
            </p>
            <p v-else>Cualquier persona con el enlace vigente de este proyecto podrá ver estos datos.</p>
            <div class="share-preview">
              <strong>{{ selected.provider }}</strong>
              <p>{{ selected.username }}</p>
              <p v-if="selected.owner">Titular · {{ selected.owner }}</p>
              <p v-if="selected.url">{{ selected.url }}</p>
            </div>
            <p class="privacy"><LockKeyhole />La contraseña y las notas quedan privadas.</p>
          </template>
          <template v-else>
            <p v-if="guest" class="muted text-sm">
              Los datos se enviarán al administrador del proyecto. Solo aparecerán en el portal si el
              administrador los comparte.
            </p>
            <label
              >Servicio<input
                v-model.trim="form.provider"
                required
                maxlength="80"
                list="services"
                placeholder="Google, Apple, GitHub…"
            /></label>
            <datalist id="services">
              <option v-for="p in providers" :key="p">{{ p }}</option>
            </datalist>
            <label
              >Usuario o correo<input
                v-model.trim="form.username"
                required
                maxlength="180"
                autocomplete="off"
            /></label>
            <label
              >Titular o responsable<input
                v-model.trim="form.owner"
                maxlength="120"
                placeholder="Ej. Equipo del cliente"
            /></label>
            <label
              >Enlace de acceso<input
                v-model.trim="form.url"
                type="url"
                maxlength="2048"
                pattern="https://.+"
                placeholder="https://"
            /></label>
            <label v-if="!guest"
              >Contraseña (opcional)<input
                v-model="form.password"
                :disabled="clear"
                type="password"
                autocomplete="new-password"
                maxlength="512"
                :placeholder="
                  selected?.hasSecret ? 'Dejá en blanco para conservarla' : 'Se guarda cifrada'
                "
            /></label>
            <label v-if="selected?.hasSecret" class="only"
              ><input type="checkbox" v-model="clear" />Quitar contraseña guardada</label
            >
            <label
              >{{ guest ? 'Mensaje para el administrador' : 'Notas'
              }}<textarea
                v-model.trim="form.notes"
                rows="2"
                maxlength="1000"
                placeholder="Rol, permisos o responsable de la verificación en dos pasos"
              />
            </label>
            <p class="privacy">
              <LockKeyhole />{{
                guest
                  ? 'No incluyas contraseñas, códigos de verificación ni enlaces de inicio de sesión temporal.'
                  : selected?.sharedWithClient
                    ? 'Guardar cambios dejará la cuenta privada hasta que vuelvas a compartirla.'
                    : 'La cuenta se guarda como privada. Evitá poner claves en las notas.'
              }}
            </p>
          </template>
          <p v-if="store.error" role="alert" class="error">{{ store.error }}</p>
          <div class="actions">
            <UButton variant="outline" color="neutral" :disabled="store.busy" @click="close"
              >Cancelar</UButton
            >
            <UButton
              :loading="store.busy"
              type="submit"
              :color="action === 'remove' ? 'error' : 'primary'"
              >{{
                action === 'remove'
                  ? 'Eliminar'
                  : action === 'share'
                    ? selected?.sharedWithClient
                      ? 'Dejar de compartir'
                      : 'Compartir'
                    : guest
                      ? 'Enviar cuenta'
                      : selected
                        ? 'Guardar cambios'
                        : 'Guardar cuenta'
              }}</UButton
            >
          </div>
        </form>
      </template>
    </UModal>
  </section>
</template>
<style scoped>
.account-notice,
.share-preview {
  padding: 14px 16px;
  border-radius: 10px;
  background: var(--pale);
  overflow-wrap: anywhere;
}
.account-notice {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #e8f9f1;
  color: #12704d;
  font-size: 13px;
}
.share-preview {
  display: grid;
  gap: 5px;
}
.resource a {
  overflow-wrap: anywhere;
  word-break: break-word;
}
</style>
