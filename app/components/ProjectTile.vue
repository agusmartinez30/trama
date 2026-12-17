<script setup lang="ts">
import { Ellipsis, CalendarDays, Link2, Star, Pencil, Trash2, ArrowUpRight } from 'lucide-vue-next'
import { states, dateLabel, initials, type Project } from '../../shared/model'
const props = defineProps<{ p: Project }>()
const emit = defineEmits<{ open: []; share: []; edit: []; favorite: []; remove: [] }>()
const people = computed(() => [...new Set(props.p.tasks.map((t) => t.assignee).filter(Boolean))])
const menu = computed(() => [
  [
    { label: 'Abrir proyecto', icon: ArrowUpRight, onSelect: () => emit('open') },
    { label: 'Editar proyecto', icon: Pencil, onSelect: () => emit('edit') },
    {
      label: props.p.favorite ? 'Quitar de favoritos' : 'Agregar a favoritos',
      icon: Star,
      onSelect: () => emit('favorite'),
    },
    { label: 'Compartir', icon: Link2, onSelect: () => emit('share') },
  ],
  [{ label: 'Eliminar', icon: Trash2, color: 'error' as const, onSelect: () => emit('remove') }],
])
</script>
<template>
  <article class="project-card" @click="emit('open')">
    <div class="cover" :style="{ backgroundImage: 'url(/cover-' + p.cover + '.png)' }">
      <ProjectMark :index="p.cover" />
    </div>
    <div class="options" @click.stop>
      <UDropdownMenu :items="menu" :content="{ align: 'end' }">
        <button class="icon" :aria-label="'Opciones de ' + p.name"><Ellipsis :size="19" /></button>
      </UDropdownMenu>
    </div>
    <div class="card-title">
      <button class="truncate" @click.stop="emit('open')">{{ p.name }}</button>
      <p class="muted truncate">{{ p.client }}</p>
    </div>
    <span class="status" :class="p.status">{{ states[p.status] }}</span>
    <ProjectProgress :project="p" compact />
    <div class="card-foot">
      <span class="flex items-center gap-2"><CalendarDays :size="15" />{{ dateLabel(p.deadline) }}</span>
      <div class="avatars ml-auto" :title="people.join(', ')">
        <span
          v-for="name in people.slice(0, 3)"
          :key="name"
          class="avatar"
          :class="'person' + (name.charCodeAt(0) % 5)"
          >{{ initials(name) }}</span
        >
        <span v-if="people.length > 3" class="avatar">+{{ people.length - 3 }}</span>
      </div>
      <button
        class="icon"
        :aria-label="'Compartir ' + p.name"
        title="Compartir proyecto"
        @click.stop="emit('share')"
      >
        <Link2 :size="17" />
      </button>
    </div>
  </article>
</template>
