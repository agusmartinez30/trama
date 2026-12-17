<script setup lang="ts">
defineProps<{ index: number }>()
</script>
<template>
  <span class="mark" aria-hidden="true">
    <svg viewBox="0 0 32 32" fill="currentColor">
      <g
        v-if="index === 0"
        transform="rotate(-38 16 16)"
        fill="none"
        stroke-width="3.4"
        stroke="currentColor"
      >
        <ellipse cx="16" cy="16" rx="15" ry="7" />
        <ellipse cx="16" cy="16" rx="7" ry="14" />
      </g>
      <g v-else-if="index === 1">
        <rect
          v-for="i in 12"
          :key="i"
          x="14.1"
          y="1"
          width="3.8"
          height="12"
          rx=".75"
          :transform="'rotate(' + i * 30 + ' 16 16)'"
        />
      </g>
      <path
        v-else-if="index === 2"
        d="M3 5C15 5 19 13 16 25 7 25 2 17 3 5M17 25C17 12 21 6 30 3 31 15 26 23 17 25M15 23h3v6h-3z"
      />
      <path v-else-if="index === 3" d="M3 27V4h26l-5 7H10v4h12l-5 7h-7v5z" />
      <g v-else-if="index === 4" transform="skewX(-18)">
        <rect
          v-for="i in 3"
          :key="i"
          :x="2 + i * 8"
          :y="14 - i * 4"
          width="6.5"
          :height="10 + i * 4"
          rx="3"
        />
      </g>
      <g v-else>
        <ellipse
          v-for="i in 6"
          :key="i"
          cx="16"
          cy="9"
          rx="5"
          ry="8"
          :transform="'rotate(' + i * 60 + ' 16 16)'"
        />
      </g>
    </svg>
  </span>
</template>
