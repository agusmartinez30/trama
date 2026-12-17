import { PrismaClient } from '@prisma/client'
const db = new PrismaClient()
const date = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10)
const samples = [
  [
    'Plataforma SaaS',
    'Orbit Studio',
    'ACTIVE',
    18,
    9,
    12,
    'Panel de métricas, gestión de usuarios y suscripciones.',
  ],
  [
    'Tienda online',
    'Naranja Lab',
    'REVIEW',
    8,
    9,
    10,
    'Catálogo de productos, carrito y proceso de compra.',
  ],
  [
    'App de bienestar',
    'Natura Health',
    'ACTIVE',
    31,
    5,
    12,
    'Seguimiento de hábitos y rutinas de bienestar.',
  ],
  [
    'Rediseño web',
    'Forma Estudio',
    'ACTIVE',
    24,
    5,
    8,
    'Nueva identidad visual y portfolio del estudio.',
  ],
  [
    'Portal de clientes',
    'Cloudbase',
    'PAUSED',
    46,
    3,
    10,
    'Espacio para consultar facturas y gestionar servicios.',
  ],
  [
    'Landing de campaña',
    'Bloom Agency',
    'DONE',
    -3,
    8,
    8,
    'Presentación de la campaña y formulario de contacto.',
  ],
]
const names = ['Agustín', 'Martina Paz', 'Tomás Gil', 'Sofía Díaz', 'Leo Ríos']
const tasks = [
  'Definir alcance y objetivos',
  'Relevar referencias',
  'Diseñar la navegación',
  'Preparar prototipo',
  'Validar el diseño con el cliente',
  'Implementar las pantallas',
  'Ajustar la versión móvil',
  'Probar el recorrido principal',
  'Revisar textos e imágenes',
  'Verificar accesibilidad',
  'Resolver observaciones',
  'Publicar la entrega',
]
try {
  if ((await db.project.count()) === 0) {
    await db.$transaction(
      samples.map(([name, client, status, days, done, total, description], i) =>
        db.project.create({
          data: {
            name,
            client,
            status,
            description,
            deadline: date(days),
            cover: i,
            favorite: [0, 1, 3].includes(i),
            createdAt: new Date(Date.now() - i * 86400000),
            tasks: {
              create: tasks.slice(0, total).map((title, j) => ({
                title,
                assignee: names[(i + (j % (i % 2 === 0 ? 3 : 2))) % names.length],
                status: j < done ? 'DONE' : j === done ? 'DOING' : 'TODO',
                deadline: date(days - (total - j - 1) * 2),
                createdAt: new Date(Date.now() - (total - j) * 60000),
              })),
            },
            feedback: {
              create:
                i === 0
                  ? [
                      {
                        author: 'Mateo',
                        type: 'NOTE',
                        body: '¿Podemos incluir una vista mensual en el panel de métricas?',
                      },
                    ]
                  : i === 1
                    ? [
                        {
                          author: 'Ana',
                          type: 'BUG',
                          body: 'En el celular el botón de compra queda debajo de la foto.',
                        },
                      ]
                    : i === 3
                      ? [
                          {
                            author: 'Julieta',
                            type: 'NOTE',
                            body: 'Ya tenemos las fotos del equipo para la sección del estudio.',
                          },
                        ]
                      : [],
            },
          },
        }),
      ),
    )
    console.log('Se crearon seis proyectos de ejemplo.')
  } else console.log('Ya hay proyectos. No se cargaron ejemplos.')
} finally {
  await db.$disconnect()
}
