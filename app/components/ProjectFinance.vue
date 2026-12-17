<script setup lang="ts">
import {
  ArrowDownLeft,
  ArrowUpRight,
  FileText,
  Eye,
  LockKeyhole,
  Plus,
  Pencil,
  Trash2,
  Wallet,
  Check,
  X,
} from 'lucide-vue-next'
import {
  currencies,
  movementKinds,
  dateLabel,
  summary,
  budgetState,
  type Project,
  type Movement,
  type Currency,
} from '../../shared/model'
const props = defineProps<{ project: Project; guest: boolean; search: string }>()
const store = useWorkspace()
type Kind = Movement['kind']
const icons = { BUDGET: FileText, PAYMENT: ArrowDownLeft, EXPENSE: ArrowUpRight }
const names = { BUDGET: 'Nuevo presupuesto', PAYMENT: 'Registrar pago', EXPENSE: 'Registrar gasto' }
const kinds: Kind[] = ['BUDGET', 'PAYMENT', 'EXPENSE']
const filter = ref<Kind | ''>('')
const url = computed(() => '/api/projects/' + props.project.id)
const movements = computed(() => props.project.movements || [])
const totals = computed(() =>
  currencies
    .filter((c) => movements.value.some((m) => m.currency === c))
    .map((currency) => ({ currency, ...summary(movements.value, currency) })),
)
const shown = computed(() =>
  movements.value.filter(
    (m) =>
      (!filter.value || m.kind === filter.value) &&
      [m.concept, m.notes, m.currency]
        .join(' ')
        .toLowerCase()
        .includes(props.search.toLowerCase().trim()),
  ),
)
const action = ref<'edit' | 'remove' | 'visibility' | ''>('')
const selected = ref<Movement>()
const files = ref<File[]>([])
const kept = computed(() => selected.value?.files.filter((f) => !form.removeFiles.includes(f.id)) || [])
const form = reactive({
  kind: 'BUDGET' as Kind,
  concept: '',
  amount: '',
  currency: 'ARS' as Currency,
  approved: false,
  date: '',
  notes: '',
  removeFiles: [] as string[],
})
const heading = computed(() =>
  action.value === 'visibility'
    ? props.project.financesVisible
      ? 'Ocultar importes'
      : 'Compartir presupuestos y pagos'
    : action.value === 'remove'
      ? 'Eliminar registro'
      : selected.value
        ? 'Editar registro'
        : names[form.kind],
)
function money(cents: bigint) {
  const abs = cents < BigInt(0) ? -cents : cents
  const whole = abs / BigInt(100)
  const fraction = abs % BigInt(100)
  return (
    (cents < BigInt(0) ? '−' : '') +
    whole.toLocaleString('es-AR') +
    (fraction ? ',' + String(fraction).padStart(2, '0') : '')
  )
}
function amount(value: string) {
  const [a, b = ''] = value.split('.')
  return money(BigInt(a!) * BigInt(100) + BigInt(b.padEnd(2, '0')))
}
function edit(kind: Kind, m?: Movement) {
  store.error = ''
  selected.value = m
  files.value = []
  const now = new Date()
  Object.assign(form, {
    kind,
    concept: m?.concept || '',
    amount: m?.amount || '',
    currency: m?.currency || movements.value[0]?.currency || 'ARS',
    approved: m?.approved ?? false,
    date:
      m?.date || new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10),
    notes: m?.notes || '',
    removeFiles: [],
  })
  action.value = 'edit'
}
const response = ref<{ budget: Movement; approve: boolean }>()
const author = ref('')
const comment = ref('')
function choose(budget: Movement, approve: boolean) {
  store.error = ''
  comment.value = ''
  response.value = { budget, approve }
}
async function confirmDecision() {
  if (!response.value) return
  const { budget, approve } = response.value
  const ok = await store.send(store.base + '/decisions/' + budget.id, 'POST', {
    decision: approve ? 'APPROVE' : 'REJECT',
    author: author.value,
    comment: comment.value,
    revision: budget.revision,
  })
  if (ok) response.value = undefined
}
async function save() {
  const base = url.value + '/movements' + (selected.value ? '/' + selected.value.id : '')
  let ok = false
  if (action.value === 'visibility')
    ok = await store.send(url.value, 'PATCH', { financesVisible: !props.project.financesVisible })
  if (action.value === 'remove') ok = await store.send(base, 'DELETE')
  if (action.value === 'edit') {
    const amount = form.amount.trim().replace(',', '.')
    if (!/^\d{1,12}(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
      store.error = 'Ingresá un importe positivo, sin separadores de miles y con hasta dos decimales.'
      return
    }
    ok = await store.send(
      base,
      selected.value ? 'PATCH' : 'POST',
      withFiles({ ...form, amount }, files.value),
    )
    if (ok) filter.value = ''
  }
  if (ok) action.value = ''
}
</script>
<template>
  <section class="space-y-5">
    <div class="section-head">
      <div>
        <h2>Presupuestos y pagos</h2>
        <button v-if="!guest" class="privacy mt-1" @click="action = 'visibility'">
          <Eye v-if="project.financesVisible" /><LockKeyhole v-else />
          {{
            project.financesVisible
              ? 'Visible para el cliente · Ocultar'
              : 'Solo vos · Compartir con el cliente'
          }}
        </button>
      </div>
      <div v-if="!guest" class="flex gap-2 flex-wrap">
        <UButton variant="outline" color="neutral" @click="edit('EXPENSE')"
          ><ArrowUpRight />Gasto</UButton
        >
        <UButton variant="outline" color="neutral" @click="edit('PAYMENT')"
          ><ArrowDownLeft />Registrar pago</UButton
        >
        <UButton @click="edit('BUDGET')"><Plus />Presupuesto</UButton>
      </div>
    </div>
    <div v-for="total in totals" :key="total.currency" class="finance-grid">
      <div>
        <span>Presupuesto aprobado</span><b>{{ total.currency }} {{ money(total.budget) }}</b>
      </div>
      <div>
        <span>Pagado por el cliente</span
        ><b class="positive">{{ total.currency }} {{ money(total.payments) }}</b>
      </div>
      <div>
        <span>{{ total.pending < 0 ? 'A favor del cliente' : 'Saldo pendiente' }}</span><b
          class="text-primary"
          >{{ total.currency }} {{ money(total.pending < 0 ? -total.pending : total.pending) }}</b
        >
      </div>
      <template v-if="!guest">
        <div>
          <span>Gastos internos</span><b>{{ total.currency }} {{ money(total.expenses) }}</b>
        </div>
        <div>
          <span>Cobrado menos gastos</span
          ><b :class="{ negative: total.net < 0 }">{{ total.currency }} {{ money(total.net) }}</b>
        </div>
      </template>
    </div>
    <div v-if="!movements.length" class="rows empty">
      <Wallet :size="32" /><b>Todavía no hay movimientos</b>
      <p v-if="!guest">Cargá un presupuesto y registrá los pagos para ver el saldo del proyecto.</p>
    </div>
    <template v-else>
      <div class="section-head">
        <h3>Historial</h3>
        <select v-model="filter" class="section-select" aria-label="Tipo de movimiento">
          <option value="">Todos los movimientos</option>
          <option v-for="k in kinds.filter((k) => !guest || k !== 'EXPENSE')" :key="k" :value="k">
            {{ movementKinds[k] }}
          </option>
        </select>
      </div>
      <div class="rows">
        <div v-for="m in shown" :key="m.id" class="row entry-row">
          <span class="feedback-icon self-start" :class="m.kind"><component :is="icons[m.kind]" /></span>
          <div class="grow min-w-0">
            <b>{{ m.concept }}</b>
            <p class="muted text-xs mt-1">
              {{ movementKinds[m.kind] }} · {{ dateLabel(m.date) }}
              <span
                v-if="m.kind === 'BUDGET'"
                class="status ml-1"
                :class="m.approved ? 'DONE' : m.decidedAt ? 'rejected' : 'REVIEW'"
                >{{ budgetState(m) }}</span
              >
            </p>
            <p v-if="m.notes" class="mt-2 whitespace-pre-wrap">{{ m.notes }}</p>
            <FileLinks :project-id="project.id" :files="m.files" />
            <div v-if="m.decidedAt" class="decision-record">
              <p class="muted text-xs">
                Respuesta de {{ m.decidedBy }} ·
                {{
                  new Date(m.decidedAt).toLocaleString('es-AR', {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })
                }}
              </p>
              <p v-if="m.decisionNote" class="mt-1 whitespace-pre-wrap">{{ m.decisionNote }}</p>
            </div>
          </div>
          <div class="entry-actions">
            <b class="tabular-nums" :class="{ positive: m.kind === 'PAYMENT' }"
              >{{ m.currency }} {{ amount(m.amount) }}</b
            >
            <template v-if="!guest">
              <button
                v-if="!m.decidedAt"
                class="icon"
                title="Editar movimiento"
                @click="edit(m.kind, m)"
              >
                <Pencil :size="16" />
              </button>
              <button
                class="icon"
                title="Eliminar movimiento"
                @click="
                  () => {
                    selected = m
                    action = 'remove'
                  }
                "
              >
                <Trash2 :size="16" />
              </button>
            </template>
          </div>
          <div v-if="guest && m.kind === 'BUDGET' && !m.approved && !m.decidedAt" class="budget-actions">
            <UButton color="error" variant="outline" @click="choose(m, false)"><X />Rechazar</UButton>
            <UButton @click="choose(m, true)"><Check />Aprobar</UButton>
          </div>
        </div>
        <p v-if="!shown.length" class="empty">No hay movimientos con esos filtros.</p>
      </div>
    </template>
    <UModal
      v-if="response && guest"
      :open="true"
      :title="response.approve ? 'Aprobar presupuesto' : 'Rechazar presupuesto'"
      :close="false"
      :dismissible="!store.busy"
      @update:open="
        (v) => {
          if (!v) response = undefined
        }
      "
    >
      <template #body>
        <form class="space-y-4" @submit.prevent="confirmDecision">
          <div class="decision-summary">
            <p>{{ response.budget.concept }}</p>
            <b>{{ response.budget.currency }} {{ amount(response.budget.amount) }}</b>
          </div>
          <label
            >Tu nombre<input
              v-model.trim="author"
              required
              maxlength="70"
              placeholder="Nombre y apellido"
          /></label>
          <label
            >Comentario (opcional)<textarea
              v-model.trim="comment"
              maxlength="1000"
              rows="3"
              :placeholder="
                response.approve ? 'Podés dejar una aclaración' : '¿Qué te gustaría modificar?'
              "
            />
          </label>
          <p class="muted text-sm">
            Tu respuesta quedará registrada con tu nombre y la fecha. Una vez confirmada, no se puede
            cambiar desde este enlace.
          </p>
          <p v-if="store.error" role="alert" class="error">{{ store.error }}</p>
          <div class="actions">
            <UButton variant="outline" color="neutral" @click="response = undefined">Cancelar</UButton>
            <UButton
              type="submit"
              :loading="store.busy"
              :color="response.approve ? 'primary' : 'error'"
              >{{ response.approve ? 'Confirmar aprobación' : 'Confirmar rechazo' }}</UButton
            >
          </div>
        </form>
      </template>
    </UModal>
    <UModal
      v-if="action && !guest"
      :open="true"
      :title="heading"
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
          <p v-if="action === 'remove'">
            ¿Eliminar «{{ selected?.concept }}» y sus adjuntos?
            {{ selected?.decidedAt ? 'También se borrará la respuesta del cliente.' : '' }} El saldo se
            actualizará.
          </p>
          <p v-else-if="action === 'visibility'">
            {{
              project.financesVisible
                ? 'Los presupuestos, pagos y sus archivos dejarán de estar disponibles desde el enlace.'
                : 'Quien tenga el enlace verá los presupuestos y pagos actuales y futuros con sus notas y archivos. Podrá aprobar o rechazar presupuestos pendientes. Los gastos internos quedan privados.'
            }}
          </p>
          <template v-else>
            <label
              >Concepto<input
                v-model.trim="form.concept"
                required
                maxlength="120"
                :placeholder="
                  form.kind === 'BUDGET'
                    ? 'Ej. Desarrollo inicial'
                    : form.kind === 'PAYMENT'
                      ? 'Ej. Anticipo'
                      : 'Ej. Hosting'
                "
            /></label>
            <div class="pair">
              <label
                >Importe<input
                  v-model="form.amount"
                  inputmode="decimal"
                  required
                  maxlength="15"
                  placeholder="0,00"
              /></label>
              <label
                >Moneda<select v-model="form.currency">
                  <option v-for="c in currencies" :key="c">{{ c }}</option>
                </select></label
              >
            </div>
            <label>Fecha<input v-model="form.date" required type="date" max="9999-12-31" /></label>
            <div v-if="form.kind === 'BUDGET'" class="space-y-1">
              <label class="only"
                ><input v-model="form.approved" type="checkbox" />Ya fue aprobado por otro medio</label
              >
              <p class="muted text-xs">
                {{
                  form.approved
                    ? 'Se sumará al presupuesto aprobado.'
                    : 'Quedará pendiente para que el cliente pueda aprobarlo o rechazarlo al compartir Finanzas.'
                }}
              </p>
            </div>
            <label
              >Detalle<textarea
                v-model.trim="form.notes"
                rows="2"
                maxlength="1500"
                placeholder="Alcance, medio de pago u observaciones"
              />
            </label>
            <FilePicker v-model="files" :existing="kept" @remove="(id) => form.removeFiles.push(id)" />
            <p class="muted text-xs">
              {{
                form.kind === 'EXPENSE'
                  ? 'Este gasto es privado.'
                  : project.financesVisible
                    ? 'Este registro y sus archivos serán visibles para el cliente.'
                    : 'Este registro queda privado mientras no compartas la sección.'
              }}
            </p>
          </template>
          <p v-if="store.error" class="error" role="alert">{{ store.error }}</p>
          <div class="actions">
            <UButton variant="outline" color="neutral" @click="action = ''">Cancelar</UButton>
            <UButton
              :loading="store.busy"
              type="submit"
              :color="action === 'remove' ? 'error' : 'primary'"
              ><Check v-if="action === 'edit'" />{{
                action === 'remove' ? 'Eliminar' : action === 'visibility' ? 'Confirmar' : 'Guardar'
              }}</UButton
            >
          </div>
        </form>
      </template>
    </UModal>
  </section>
</template>
