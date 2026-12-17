<script setup lang="ts">
import {
  Milestone as Flag,
  Plus,
  Send,
  Trash2,
  Mail,
  MailCheck,
  CircleAlert,
  BadgeCheck,
  CalendarDays,
  ExternalLink,
} from 'lucide-vue-next'
import {
  milestoneKinds,
  milestoneMessage,
  dateLabel,
  type Milestone,
  type MilestoneKind,
  type Project,
} from '../../shared/model'

const props = defineProps<{ project: Project; guest: boolean; search: string }>()
const store = useWorkspace()
const base = computed(() => '/api/projects/' + props.project.id + '/milestones')
const items = computed(() =>
  (props.project.milestones || []).filter((m) =>
    [m.title, m.notes, m.version].join(' ').toLowerCase().includes(props.search.trim().toLowerCase()),
  ),
)
const mode = ref<'create' | 'send' | 'delete' | ''>('')
const selected = ref<Milestone>()
const form = reactive({ kind: 'IOS' as MilestoneKind, title: '', version: '', date: '', notes: '' })
const email = ref('')
const notify = ref(false)
const confirmUncertain = ref(false)
const preview = computed(() =>
  milestoneMessage(
    props.project,
    selected.value || {
      ...form,
      title: form.kind === 'CUSTOM' ? form.title : milestoneKinds[form.kind],
    },
  ),
)
const mailto = computed(
  () =>
    'mailto:' +
    encodeURIComponent(email.value) +
    '?subject=' +
    encodeURIComponent(preview.value.subject) +
    '&body=' +
    encodeURIComponent(preview.value.body),
)
const statusLabels = {
  UNSENT: 'Sin enviar',
  SENDING: 'Enviando…',
  SENT: 'Correo enviado',
  FAILED: 'Falló el envío',
  UNCERTAIN: 'Envío sin confirmar',
}
function status(m: Milestone) {
  if (m.mailStatus === 'SENDING' && m.attemptedAt && Date.now() - Date.parse(m.attemptedAt) > 300000)
    return 'UNCERTAIN'
  return m.mailStatus || 'UNSENT'
}
const uncertain = computed(() => selected.value && status(selected.value) === 'UNCERTAIN')
function open(action: 'create' | 'send' | 'delete', m?: Milestone) {
  store.error = ''
  selected.value = m
  email.value = props.project.clientEmail || m?.recipient || ''
  confirmUncertain.value = false
  notify.value = !!props.project.mailReady
  const now = new Date()
  Object.assign(form, {
    kind: 'IOS',
    title: '',
    notes: '',
    version: '',
    date: new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
  })
  mode.value = action
}
async function save() {
  const url = base.value + (selected.value ? '/' + selected.value.id : '')
  const data =
    mode.value === 'create'
      ? { ...form, clientEmail: email.value || null, notify: notify.value && props.project.mailReady }
      : mode.value === 'send'
        ? { clientEmail: email.value, confirmUncertain: confirmUncertain.value }
        : undefined
  if (await store.send(url, mode.value === 'delete' ? 'DELETE' : 'POST', data)) mode.value = ''
}
</script>
<template>
  <section class="space-y-5">
    <div class="section-head">
      <div>
        <h2>Hitos del proyecto</h2>
        <p class="muted mt-1">Aprobaciones de tiendas, lanzamientos y entregas</p>
      </div>
      <UButton v-if="!guest" @click="open('create')"><Plus />Registrar hito</UButton>
    </div>
    <div v-if="!guest" class="milestone-contact">
      <Mail :size="19" />
      <div class="min-w-0 grow">
        <strong>{{ project.clientEmail || 'Sin correo de contacto' }}</strong>
        <p class="muted text-xs">
          {{
            project.mailReady
              ? 'Revisá el destinatario antes de enviar cada aviso.'
              : 'Configurá SMTP en .env para enviar avisos desde Trama. Mientras tanto podés abrirlos en tu correo.'
          }}
        </p>
      </div>
    </div>
    <div v-if="!items.length" class="rows empty">
      <Flag :size="32" />
      <b>{{ search ? 'Sin resultados' : 'Todavía no hay hitos registrados.' }}</b>
      <span v-if="!guest && !search"
        >Registrá la aprobación de tu app en iOS, Android o ambas plataformas.</span
      >
    </div>
    <div v-else class="rows">
      <article v-for="item in items" :key="item.id" class="row milestone">
        <div class="feedback-icon self-start" :class="{ PAYMENT: item.kind !== 'CUSTOM' }">
          <Flag v-if="item.kind === 'CUSTOM'" /><BadgeCheck v-else />
        </div>
        <div class="min-w-0 grow">
          <div class="flex flex-wrap gap-2 items-center">
            <b class="text-base">{{ item.title }}</b>
            <span v-if="item.version" class="release-version">Versión {{ item.version }}</span>
          </div>
          <p class="muted mt-1 text-xs flex gap-1.5 items-center">
            <CalendarDays :size="14" />{{ dateLabel(item.date) }}
          </p>
          <p v-if="item.notes" class="mt-3 whitespace-pre-wrap">{{ item.notes }}</p>
          <div v-if="!guest" class="mail-status">
            <MailCheck v-if="item.mailStatus === 'SENT'" class="positive" />
            <CircleAlert v-else-if="['FAILED', 'UNCERTAIN'].includes(status(item))" class="negative" />
            <Mail v-else />
            <span>
              {{ statusLabels[status(item)] }}
              <template v-if="item.recipient"> · {{ item.recipient }}</template>
              <template v-if="item.sentAt">
                ·
                {{
                  new Date(item.sentAt).toLocaleString('es-AR', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })
                }}</template
              >
            </span>
          </div>
          <p v-if="!guest && status(item) === 'FAILED'" class="negative text-xs mt-2">
            El hito quedó guardado. Revisá el destinatario y la configuración SMTP antes de reintentar.
          </p>
        </div>
        <div v-if="!guest && status(item) !== 'SENDING'" class="milestone-buttons">
          <UButton
            v-if="status(item) !== 'SENT'"
            variant="outline"
            color="neutral"
            @click="open('send', item)"
          >
            <Send :size="15" />{{
              !project.mailReady
                ? 'Preparar correo'
                : status(item) === 'UNSENT'
                  ? 'Enviar aviso'
                  : 'Reintentar'
            }}
          </UButton>
          <button class="icon" aria-label="Eliminar hito" @click="open('delete', item)">
            <Trash2 :size="16" />
          </button>
        </div>
      </article>
    </div>
    <UModal
      v-if="mode && !guest"
      :open="true"
      :title="
        mode === 'create' ? 'Registrar hito' : mode === 'send' ? 'Avisar al cliente' : 'Eliminar hito'
      "
      :dismissible="!store.busy"
      :close="false"
      @update:open="
        (v) => {
          if (!v) mode = ''
        }
      "
    >
      <template #body>
        <form class="space-y-4" @submit.prevent="save">
          <p v-if="mode === 'delete'">
            ¿Eliminar «{{ selected?.title }}» del historial y del portal del cliente? Los correos
            enviados no se pueden retirar.
          </p>
          <template v-else>
            <template v-if="mode === 'create'">
              <label
                >Tipo de hito<select v-model="form.kind">
                  <option v-for="(name, key) in milestoneKinds" :key="key" :value="key">
                    {{ name }}
                  </option>
                </select></label
              >
              <label v-if="form.kind === 'CUSTOM'"
                >Título<input
                  v-model.trim="form.title"
                  required
                  maxlength="120"
                  placeholder="Ej. Primera entrega del sitio"
              /></label>
              <div class="pair">
                <label>Fecha<input v-model="form.date" type="date" required max="9999-12-31" /></label>
                <label
                  >Versión (opcional)<input
                    v-model.trim="form.version"
                    maxlength="40"
                    placeholder="Ej. 1.0.2"
                /></label>
              </div>
              <label
                >Detalle para el cliente<textarea
                  v-model.trim="form.notes"
                  maxlength="2000"
                  rows="3"
                  placeholder="Próximos pasos, novedades o enlaces"
                />
              </label>
              <p class="muted text-xs">El hito y su detalle aparecerán en el portal del proyecto.</p>
            </template>
            <label
              >Correo del cliente<input
                v-model.trim="email"
                type="email"
                maxlength="254"
                :required="mode === 'send' || notify"
                placeholder="nombre@empresa.com"
            /></label>
            <p v-if="mode === 'create' && email" class="muted text-xs">
              Se guardará como correo de contacto del proyecto.
            </p>
            <label v-if="mode === 'create' && project.mailReady" class="only"
              ><input v-model="notify" type="checkbox" /> Enviar aviso por correo al registrar</label
            >
            <p v-if="!project.mailReady" class="muted text-sm">
              {{
                mode === 'create'
                  ? 'SMTP sin configurar. Podés guardar el hito y preparar el aviso desde el historial.'
                  : 'El envío manual se completa en tu aplicación de correo. Trama no puede confirmar su entrega.'
              }}
            </p>
            <div v-if="notify || mode === 'send'" class="milestone-preview">
              <p class="muted text-xs mb-2">Vista previa del correo</p>
              <b>{{ preview.subject }}</b>
              <p class="mt-2 whitespace-pre-wrap">{{ preview.body }}</p>
            </div>
            <label v-if="uncertain" class="only"
              ><input v-model="confirmUncertain" type="checkbox" required /> El servidor no confirmó el
              envío. Verifiqué que el cliente no lo recibió y quiero reintentar.</label
            >
          </template>
          <p v-if="store.error" class="error" role="alert">{{ store.error }}</p>
          <div class="actions flex-wrap">
            <UButton color="neutral" variant="outline" :disabled="store.busy" @click="mode = ''">{{
              mode === 'send' && !project.mailReady ? 'Cerrar' : 'Cancelar'
            }}</UButton>
            <a
              v-if="mode === 'send' && !project.mailReady"
              class="text-primary inline-flex gap-2 items-center"
              :href="email && (!uncertain || confirmUncertain) ? mailto : undefined"
              ><ExternalLink :size="16" />Abrir en mi correo</a
            >
            <UButton
              v-else
              :color="mode === 'delete' ? 'error' : 'primary'"
              :loading="store.busy"
              type="submit"
            >
              {{
                mode === 'create'
                  ? notify
                    ? 'Guardar y enviar'
                    : 'Guardar hito'
                  : mode === 'send'
                    ? 'Enviar aviso'
                    : 'Eliminar'
              }}
            </UButton>
          </div>
        </form>
      </template>
    </UModal>
  </section>
</template>
<style scoped>
.milestone-contact,
.mail-status,
.milestone-buttons,
.release-version {
  display: flex;
  align-items: center;
  gap: 10px;
}
.milestone-contact,
.milestone-preview {
  background: #f6f8ff;
  border: 1px solid #e4e9fa;
  padding: 15px 16px;
  border-radius: 12px;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.milestone-contact > svg {
  color: var(--blue);
}
.milestone-contact strong,
.milestone b {
  font-weight: 610;
}
.milestone-contact p {
  margin-top: 3px;
}
.mail-status {
  color: var(--muted);
  font-size: 12px;
  gap: 7px;
  margin-top: 15px;
}
.release-version {
  border-radius: 6px;
  font-size: 12px;
  background: #eef1ff;
  color: #384dbd;
  padding: 3px 8px;
  font-weight: 550;
}
.milestone-buttons {
  align-self: flex-start;
}
.milestone-preview {
  max-height: 225px;
  overflow: auto;
}
@media (max-width: 730px) {
  .milestone {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 12px;
    padding: 17px 12px;
  }
  .milestone-buttons {
    grid-column: 2;
  }
  .milestone-contact {
    align-items: flex-start;
  }
}
</style>
