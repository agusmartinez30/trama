<script setup lang="ts">
import { Paperclip, X } from 'lucide-vue-next'
import { fileTypes, fileSize, maxBytes, maxFiles, type Attachment } from '../../shared/model'
const files = defineModel<File[]>({ required: true })
const props = defineProps<{ existing?: Attachment[] }>()
defineEmits<{ remove: [id: string] }>()
const error = ref('')
function add(e: Event) {
  const field = e.target as HTMLInputElement
  const selected = [...files.value, ...Array.from(field.files || [])]
  field.value = ''
  const all = [...selected, ...(props.existing || [])]
  if (all.length > maxFiles || all.reduce((sum, f) => sum + f.size, 0) > maxBytes) {
    error.value = 'Podés subir hasta 4 archivos que sumen 15 MB como máximo.'
    return
  }
  if (
    selected.some(
      (f) => !f.size || !fileTypes.split(',').some((ext) => f.name.toLowerCase().endsWith(ext)),
    )
  ) {
    error.value = 'Elegí un archivo válido de los formatos indicados.'
    return
  }
  error.value = ''
  files.value = selected
}
</script>
<template>
  <div class="space-y-2">
    <label class="upload"
      ><Paperclip /> Adjuntar archivos<input
        class="sr-only"
        type="file"
        multiple
        :accept="fileTypes"
        @change="add"
    /></label>
    <p class="muted text-xs">Hasta 4 archivos y 15 MB en total · JPG, PNG, WebP, PDF, MP4, TXT o LOG</p>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <div v-for="f in existing" :key="f.id" class="file-row">
      <span class="truncate">{{ f.filename }}</span><small>{{ fileSize(f.size) }}</small
      ><button type="button" class="icon" aria-label="Quitar adjunto" @click="$emit('remove', f.id)">
        <X />
      </button>
    </div>
    <div v-for="(f, i) in files" :key="i" class="file-row">
      <span class="truncate">{{ f.name }}</span><small>{{ fileSize(f.size) }}</small
      ><button
        type="button"
        class="icon"
        aria-label="Quitar adjunto"
        @click="files = files.filter((_, j) => j !== i)"
      >
        <X />
      </button>
    </div>
  </div>
</template>
