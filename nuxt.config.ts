export default defineNuxtConfig({
  compatibilityDate: '2025-11-01',
  modules: ['@nuxt/ui', '@pinia/nuxt'],
  ssr: false,
  devtools: { enabled: false },
  css: ['@fontsource-variable/inter', '~/assets/main.css'],
  ui: { fonts: false, colorMode: false },
  app: {
    head: {
      title: 'Trama · Proyectos',
      htmlAttrs: { lang: 'es-AR' },
      meta: [
        { name: 'referrer', content: 'no-referrer' },
        { name: 'robots', content: 'noindex,nofollow' },
      ],
      link: [{ rel: 'icon', href: '/trama.svg' }],
    },
  },
  routeRules: { '/api/**': { headers: { 'Cache-Control': 'private, no-store' } } },
})
