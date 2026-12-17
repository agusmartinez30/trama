<script setup lang="ts">
import { Download } from 'lucide-vue-next'
import { fileSize, type Attachment } from '../../shared/model'
defineProps<{ files?: Attachment[]; projectId: string }>()
const store = useWorkspace()
</script>
<template>
  <div v-if="files?.length" class="flex flex-wrap gap-2 mt-3">
    <a
      v-for="f in files"
      :key="f.id"
      class="file-link"
      :href="(store.token ? store.base : '/api/projects/' + projectId) + '/files/' + f.id"
      :download="f.filename"
    >
      <Download :size="15" /><span class="truncate">{{ f.filename }}</span
      ><small>{{ fileSize(f.size) }}</small>
    </a>
  </div>
</template>
