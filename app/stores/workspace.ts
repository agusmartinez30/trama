import type { Project } from '../../shared/model'

export const useWorkspace = defineStore('workspace', () => {
  const projects = ref<Project[]>([])
  const shared = ref<Project | null>(null)
  const ready = ref(false)
  const logged = ref(false)
  const error = ref('')
  const busy = ref(false)
  const token = ref('')
  const base = computed(() => (token.value ? '/api/shared/' + token.value : '/api/projects'))
  let version = 0
  async function refresh(silent = false) {
    const seq = ++version
    try {
      if (token.value) {
        const data = await $fetch<Project>(base.value)
        if (seq === version) shared.value = data
      } else {
        const data = await $fetch<Project[]>(base.value)
        if (seq === version) {
          projects.value = data
          logged.value = true
        }
      }
      if (seq === version && !silent) error.value = ''
    } catch (e: any) {
      if (seq !== version) return
      if (e.statusCode === 401) {
        logged.value = false
        projects.value = []
      } else {
        if (e.statusCode === 404) shared.value = null
        error.value =
          e.statusCode === 404
            ? 'Este enlace ya no está disponible.'
            : 'No pudimos actualizar los datos. Intentá nuevamente.'
      }
    } finally {
      ready.value = true
    }
  }
  async function send(
    path: string,
    method: 'POST' | 'DELETE' | 'PATCH',
    body?: Record<string, unknown> | FormData,
  ) {
    if (busy.value) return false
    busy.value = true
    error.value = ''
    try {
      await $fetch(path, { method, body, headers: { 'x-trama': '1' } })
      await refresh()
      return true
    } catch (e: any) {
      if ((e.statusCode === 401 && logged.value) || [404, 409].includes(e.statusCode)) await refresh()
      error.value = e.data?.message || 'No se pudo guardar el cambio.'
      return false
    } finally {
      busy.value = false
    }
  }
  return { projects, shared, ready, logged, error, busy, token, base, refresh, send }
})
