<script setup lang="ts">
import {
  FolderKanban,
  SquareCheckBig,
  Users,
  Inbox,
  Bell,
  Search,
  PanelLeft,
  Plus,
  LayoutGrid,
  List,
  SlidersHorizontal,
  ChevronRight,
  LogOut,
  Menu,
  X,
  CalendarDays,
  Link2,
  Pencil,
  Star,
  ArrowLeft,
  Bug,
  MessageSquareText,
  Check,
  ArrowUpRight,
  Folders,
} from 'lucide-vue-next'
import { states, dateLabel, taskGroup, type Project, type Task, type Feedback } from '../../shared/model'

const route = useRoute()
const store = useWorkspace()
const nav = [
  { name: 'Proyectos', icon: FolderKanban, path: '/' },
  { name: 'Tareas', icon: SquareCheckBig, path: '/tareas' },
  { name: 'Clientes', icon: Users, path: '/clientes' },
  { name: 'Bandeja', icon: Inbox, path: '/bandeja' },
]
const isGuest = route.path.startsWith('/c/')
const id = route.path.split('/')[2]
const section = nav.find((n) => n.path === route.path)?.name || 'Proyectos'
const password = ref('')
const mobile = ref(false)
const folded = ref(false)
const layout = ref('grid')
const filter = ref('Todos')
const client = ref(String(route.query.cliente || ''))
const order = ref('recent')
const search = ref('')
const searchInput = ref<HTMLInputElement>()
const filtersOpen = ref(false)
const detailTab = ref('Tareas')
const onlyOpen = ref(true)
const dialog = ref('')
const selected = ref('')
const targetTask = ref<Task>()
const deletePath = ref('')
const subject = ref('')
const current = computed(() => (isGuest ? store.shared : store.projects.find((p) => p.id === id)))
const detailTabs = computed(() => [
  'Tareas',
  'Notas y bugs',
  'Hitos',
  'Enlaces y accesos',
  'Cuentas',
  ...(!isGuest || current.value?.financesVisible ? ['Finanzas'] : []),
])
watch(detailTabs, (tabs) => {
  if (!tabs.includes(detailTab.value)) detailTab.value = 'Tareas'
})
const editing = computed(() =>
  isGuest ? store.shared || undefined : store.projects.find((p) => p.id === selected.value),
)
const favorites = computed(() => store.projects.filter((p) => p.favorite))
const clients = computed(() => [...new Set(store.projects.map((p) => p.client))].sort())
const inbox = computed(() =>
  store.projects
    .flatMap((p) => p.feedback.map((f) => ({ f, p })))
    .sort((a, b) => b.f.createdAt.localeCompare(a.f.createdAt)),
)
const unread = computed(() => inbox.value.filter((x) => !x.f.resolved).length)
const byDeadline = (a: { deadline: string | null }, b: { deadline: string | null }) =>
  (a.deadline || 'z').localeCompare(b.deadline || 'z')
const allTasks = computed(() =>
  store.projects.flatMap((p) => p.tasks.map((t) => ({ t, p }))).sort((a, b) => byDeadline(a.t, b.t)),
)
const tabs = ['Todos', 'En curso', 'En revisión', 'Finalizados']
const matches = (...values: string[]) =>
  values.join(' ').toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())
const filtered = computed(() => {
  const list = store.projects.filter(
    (p) =>
      (!client.value || p.client === client.value) &&
      (filter.value === 'Todos' ||
        states[p.status] === (filter.value === 'Finalizados' ? 'Finalizado' : filter.value)) &&
      matches(p.name, p.client),
  )
  if (order.value === 'deadline') list.sort(byDeadline)
  if (order.value === 'name') list.sort((a, b) => a.name.localeCompare(b.name))
  return list
})
const shownTasks = computed(() =>
  allTasks.value.filter(
    ({ t, p }) =>
      (!onlyOpen.value || t.status !== 'DONE') && matches(t.title, t.assignee, p.name, taskGroup(p, t)),
  ),
)
const shownInbox = computed(() =>
  inbox.value.filter(
    ({ f, p }) => (!onlyOpen.value || !f.resolved) && matches(f.body, f.author, p.name),
  ),
)
const detailFeedback = computed(
  () => current.value?.feedback.filter((f) => matches(f.body, f.author)) || [],
)
const visibleClients = computed(() => clients.value.filter((c) => matches(c)))
const projectPath = (p: Project) => '/api/projects/' + p.id
const go = (p: Project) => navigateTo('/proyecto/' + p.id)
function open(mode: string, p?: Project, task?: Task) {
  store.error = ''
  selected.value = p?.id || ''
  targetTask.value = task
  dialog.value = mode
}
function remove(p: Project, f?: Feedback) {
  subject.value = f
    ? f.task
      ? 'este bug y sus archivos (la tarea se conservará)'
      : 'este aporte'
    : 'este proyecto'
  deletePath.value = projectPath(p) + (f ? '/feedback/' + f.id : '')
  open('remove', p)
}
function resetFilters() {
  search.value = ''
  client.value = ''
  filter.value = 'Todos'
  order.value = 'recent'
  filtersOpen.value = false
  if (route.query.cliente) navigateTo('/')
}
const star = (p: Project) => store.send(projectPath(p), 'PATCH', { favorite: !p.favorite })
const toggleTask = (p: Project, t: Task) =>
  store.send(projectPath(p) + '/tasks/' + t.id, 'PATCH', {
    status: t.status === 'DONE' ? 'TODO' : 'DONE',
  })
const resolve = (p: Project, f: Feedback) =>
  store.send(projectPath(p) + '/feedback/' + f.id, 'PATCH', { resolved: !f.resolved })
function showFeedback() {
  detailTab.value = 'Notas y bugs'
  search.value = ''
}
async function login() {
  if (await store.send('/api/session', 'POST', { password: password.value })) password.value = ''
}
async function logout() {
  if (await store.send('/api/session', 'DELETE')) {
    dialog.value = ''
    await navigateTo('/')
  }
}
function shortcut(e: KeyboardEvent) {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && searchInput.value) {
    e.preventDefault()
    searchInput.value.focus()
  }
  if (e.key === 'Escape') mobile.value = false
}
let timer: ReturnType<typeof setInterval>
onMounted(() => {
  store.token = isGuest ? id || 'invalid' : ''
  store.shared = null
  store.error = ''
  if (isGuest) store.ready = false
  store.refresh()
  layout.value = localStorage.getItem('layout') === 'list' ? 'list' : 'grid'
  window.addEventListener('keydown', shortcut)
  timer = setInterval(() => {
    if (!document.hidden && !store.busy && (store.logged || isGuest)) store.refresh(true)
  }, 30000)
})
watch(layout, (v) => localStorage.setItem('layout', v))
watch(
  () => route.query.cliente,
  (v) => (client.value = String(v || '')),
)
onUnmounted(() => {
  clearInterval(timer)
  window.removeEventListener('keydown', shortcut)
})
</script>
<template>
  <div v-if="!store.ready" class="center">
    <div class="brand"><img src="/trama.svg" />Trama</div>
  </div>
  <div v-else-if="!isGuest && !store.logged" class="center">
    <form class="login" @submit.prevent="login">
      <div class="brand"><img src="/trama.svg" />Trama</div>
      <h1>Tu espacio de trabajo</h1>
      <label
        >Contraseña<input
          v-model="password"
          type="password"
          required
          autocomplete="current-password"
          placeholder="Ingresá tu contraseña"
      /></label>
      <UButton block type="submit" size="xl" :loading="store.busy">Ingresar</UButton>
      <p v-if="store.error" class="error" role="alert">{{ store.error }}</p>
    </form>
  </div>
  <div v-else class="shell" :class="{ folded, mobile, guest: isGuest }">
    <div v-if="mobile" class="veil" @click="mobile = false" />
    <aside v-if="!isGuest">
      <NuxtLink class="brand" to="/"><img src="/trama.svg" />Trama</NuxtLink>
      <div class="side-scroll">
        <h3>Espacio de trabajo</h3>
        <nav>
          <NuxtLink
            v-for="n in nav"
            :key="n.path"
            :to="n.path"
            :class="{ active: section === n.name }"
            @click="mobile = false"
          >
            <component :is="n.icon" :size="19" />{{ n.name }}
            <span v-if="n.name === 'Bandeja' && unread" class="count ml-auto">{{ unread }}</span>
          </NuxtLink>
        </nav>
        <div class="side-rule" />
        <h3>Favoritos <Star :size="14" /></h3>
        <nav>
          <NuxtLink v-for="p in favorites" :key="p.id" :to="'/proyecto/' + p.id" @click="mobile = false">
            <i :style="{ backgroundImage: 'url(/cover-' + p.cover + '.png)' }" /><span
              class="truncate"
              >{{ p.name }}</span
            >
          </NuxtLink>
        </nav>
        <p v-if="!favorites.length" class="muted text-xs px-3">
          Marcá un proyecto con una estrella para verlo acá.
        </p>
      </div>
      <div class="account">
        <span class="avatar person0">A</span>
        <div>
          <b>Agustín</b>
          <p>Administrador</p>
        </div>
        <button class="icon ml-auto" title="Cerrar sesión" @click="logout"><LogOut :size="17" /></button>
      </div>
    </aside>
    <div class="main">
      <header v-if="!isGuest">
        <button class="icon desktop" aria-label="Mostrar u ocultar menú" @click="folded = !folded">
          <PanelLeft />
        </button>
        <button class="icon phone" aria-label="Menú" @click="mobile = true"><Menu /></button>
        <div class="divider" />
        <div class="crumb">
          <span>Mi espacio</span><ChevronRight :size="15" /><NuxtLink
            :to="nav.find((x) => x.name === section)?.path"
            >{{ section }}</NuxtLink
          >
        </div>
        <div class="search ml-auto">
          <Search :size="17" /><input
            ref="searchInput"
            v-model="search"
            placeholder="Buscar..."
            aria-label="Buscar"
          />
          <button v-if="search" @click="search = ''"><X :size="15" /></button><kbd v-else>Ctrl K</kbd>
        </div>
        <NuxtLink class="icon bell" to="/bandeja" title="Aportes pendientes"
          ><Bell /><i v-if="unread"
        /></NuxtLink>
      </header>
      <header v-else>
        <div class="brand"><img src="/trama.svg" />Trama</div>
        <span class="muted ml-auto">Portal del cliente</span>
      </header>
      <main>
        <p v-if="store.error && !dialog" role="alert" class="error">{{ store.error }}</p>
        <template v-if="current">
          <NuxtLink v-if="!isGuest" to="/" class="back"
            ><ArrowLeft :size="16" /> Todos los proyectos</NuxtLink
          >
          <div class="summary">
            <div class="cover" :style="{ backgroundImage: 'url(/cover-' + current.cover + '.png)' }">
              <ProjectMark :index="current.cover" />
            </div>
            <div class="detail">
              <div class="heading">
                <div>
                  <h1>{{ current.name }}</h1>
                  <p class="muted mt-1">{{ current.client }}</p>
                </div>
                <div v-if="!isGuest" class="flex gap-2 items-center">
                  <button class="icon" title="Favorito" @click="star(current)">
                    <Star :fill="current.favorite ? '#ffbe26' : 'none'" />
                  </button>
                  <UButton variant="outline" color="neutral" @click="open('project', current)"
                    ><Pencil /> Editar</UButton
                  >
                  <UButton @click="open('share', current)"><Link2 /> Compartir</UButton>
                </div>
              </div>
              <p v-if="current.description" class="mt-4 whitespace-pre-wrap">
                {{ current.description }}
              </p>
              <div class="flex flex-wrap gap-4 items-center my-5">
                <span class="status" :class="current.status">{{ states[current.status] }}</span>
                <span class="flex items-center gap-2 muted"
                  ><CalendarDays :size="16" />Entrega · {{ dateLabel(current.deadline) }}</span
                >
              </div>
              <ProjectProgress :project="current" />
            </div>
          </div>
          <div class="toolbar detail-tools">
            <div class="tabs">
              <button
                v-for="tab in detailTabs"
                :key="tab"
                :class="{ chosen: detailTab === tab }"
                @click="detailTab = tab"
              >
                {{ tab }}
                <span v-if="tab === 'Tareas' || tab === 'Notas y bugs'">{{
                  tab === 'Tareas' ? current.tasks.length : current.feedback.length
                }}</span>
              </button>
            </div>
            <div
              v-if="detailTab === 'Notas y bugs' || (isGuest && detailTab === 'Tareas')"
              class="flex gap-2"
            >
              <UButton variant="outline" color="neutral" @click="open('bug', current)"
                ><Bug /> Reportar bug</UButton
              >
              <UButton @click="open('note', current)"><MessageSquareText /> Agregar nota</UButton>
            </div>
          </div>
          <ProjectPlanning
            v-if="detailTab === 'Tareas'"
            :project="current"
            :guest="isGuest"
            :search="search"
            @toggle="(t) => toggleTask(current!, t)"
          />
          <ProjectAccounts
            v-else-if="detailTab === 'Cuentas'"
            :guest="isGuest"
            :project-id="current.id"
            :search="search"
          />
          <div v-else-if="detailTab === 'Notas y bugs'" class="rows">
            <FeedbackRow
              v-for="f in detailFeedback"
              :key="f.id"
              :entry="f"
              :readonly="isGuest"
              @toggle="resolve(current, f)"
              @remove="remove(current, f)"
            />
            <p v-if="!detailFeedback.length" class="empty">Todavía no hay notas ni bugs para mostrar.</p>
          </div>
          <ProjectMilestones
            v-else-if="detailTab === 'Hitos'"
            :project="current"
            :guest="isGuest"
            :search="search"
          />
          <ProjectResources
            v-else-if="detailTab === 'Enlaces y accesos'"
            :project="current"
            :guest="isGuest"
            :search="search"
          />
          <ProjectFinance
            v-else-if="detailTab === 'Finanzas' && (!isGuest || current.financesVisible)"
            :project="current"
            :guest="isGuest"
            :search="search"
          />
        </template>
        <p v-else-if="isGuest || id" class="empty">
          {{
            isGuest ? 'Pedí un enlace vigente al responsable del proyecto.' : 'Proyecto no encontrado'
          }}
        </p>
        <template v-else-if="section === 'Proyectos'">
          <div class="heading">
            <h1>
              Proyectos <span class="total">{{ store.projects.length }}</span>
            </h1>
            <UButton size="lg" @click="open('project')"><Plus /> Nuevo proyecto</UButton>
          </div>
          <div class="toolbar">
            <div class="tabs">
              <button
                v-for="tab in tabs"
                :key="tab"
                :class="{ chosen: filter === tab }"
                @click="filter = tab"
              >
                {{ tab }}
              </button>
            </div>
            <div class="tools">
              <UPopover v-model:open="filtersOpen" :content="{ align: 'end' }">
                <button
                  class="tool"
                  :class="{ on: client || order !== 'recent' || !tabs.includes(filter) }"
                >
                  <SlidersHorizontal :size="16" /> Filtros
                </button>
                <template #content>
                  <div class="space-y-3 p-4 w-64">
                    <label
                      >Cliente<select v-model="client">
                        <option value="">Todos</option>
                        <option v-for="c in clients" :key="c">{{ c }}</option>
                      </select></label
                    >
                    <label
                      >Estado<select v-model="filter">
                        <option>Todos</option>
                        <option v-for="s in states" :key="s">
                          {{ s === 'Finalizado' ? 'Finalizados' : s }}
                        </option>
                      </select></label
                    >
                    <label
                      >Ordenar por<select v-model="order">
                        <option value="recent">Más recientes</option>
                        <option value="deadline">Próxima entrega</option>
                        <option value="name">Nombre</option>
                      </select></label
                    >
                    <div class="flex justify-between">
                      <UButton variant="ghost" @click="resetFilters">Limpiar</UButton
                      ><UButton @click="filtersOpen = false">Listo</UButton>
                    </div>
                  </div>
                </template>
              </UPopover>
              <div class="switch">
                <button
                  aria-label="Vista de tarjetas"
                  :class="{ on: layout === 'grid' }"
                  @click="layout = 'grid'"
                >
                  <LayoutGrid :size="17" />
                </button>
                <button
                  aria-label="Vista de lista"
                  :class="{ on: layout === 'list' }"
                  @click="layout = 'list'"
                >
                  <List :size="18" />
                </button>
              </div>
            </div>
          </div>
          <button v-if="client || !tabs.includes(filter)" class="chip" @click="resetFilters">
            {{ [client, !tabs.includes(filter) ? filter : ''].filter(Boolean).join(' · ') }}
            <X :size="15" />
          </button>
          <div class="projects" :class="{ listing: layout === 'list' }">
            <ProjectTile
              v-for="p in filtered"
              :key="p.id"
              :p="p"
              @open="go(p)"
              @share="open('share', p)"
              @edit="open('project', p)"
              @favorite="star(p)"
              @remove="remove(p)"
            />
          </div>
          <div v-if="!filtered.length" class="empty">
            <Folders :size="36" />{{
              store.projects.length
                ? 'No hay proyectos con esos filtros.'
                : 'Creá tu primer proyecto para empezar.'
            }}
            <UButton v-if="store.projects.length" variant="outline" @click="resetFilters"
              >Limpiar filtros</UButton
            >
          </div>
        </template>
        <template v-else>
          <div class="heading mb-7">
            <h1>{{ section }}</h1>
            <label v-if="section !== 'Clientes'" class="only"
              ><input v-model="onlyOpen" type="checkbox" />Solo pendientes</label
            >
          </div>
          <div v-if="section === 'Tareas'" class="rows">
            <TaskRow
              v-for="{ p, t } in shownTasks"
              :key="t.id"
              :task="t"
              :source="t.feedbackId ? p.feedback.find((f) => f.id === t.feedbackId) : undefined"
              :project="p.name + ' · ' + taskGroup(p, t)"
              @toggle="toggleTask(p, t)"
              @edit="open('task', p, t)"
            />
            <p v-if="!shownTasks.length" class="empty">No hay tareas para mostrar.</p>
          </div>
          <div v-else-if="section === 'Bandeja'" class="rows">
            <FeedbackRow
              v-for="{ p, f } in shownInbox"
              :key="f.id"
              :entry="f"
              :project="p.name"
              @open="go(p)"
              @toggle="resolve(p, f)"
              @remove="remove(p, f)"
            />
            <p v-if="!shownInbox.length" class="empty">
              <Check />Estás al día. No hay aportes para mostrar.
            </p>
          </div>
          <div v-else class="rows">
            <NuxtLink
              v-for="c in visibleClients"
              :key="c"
              class="row items-center"
              :to="{ path: '/', query: { cliente: c } }"
            >
              <Users />
              <div class="grow">
                <b>{{ c }}</b>
                <p class="muted">
                  {{
                    store.projects
                      .filter((p) => p.client === c)
                      .map((p) => p.name)
                      .join(' · ')
                  }}
                </p>
              </div>
              <ArrowUpRight />
            </NuxtLink>
            <p v-if="!visibleClients.length" class="empty">No hay clientes para mostrar.</p>
          </div>
        </template>
      </main>
    </div>
    <WorkspaceDialog
      v-if="dialog"
      :mode="dialog"
      :project="editing"
      :task="targetTask"
      :subject="subject"
      :path="deletePath"
      @close="dialog = ''"
      @submitted="showFeedback"
    />
  </div>
</template>
