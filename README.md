# Trama

Panel privado para gestionar proyectos y portal por enlace para el cliente. Nuxt 4, TypeScript, Nuxt UI, Tailwind CSS, Pinia, Nitro y Prisma con PostgreSQL.

## Instalación con Node 24.15 o posterior de la rama 24

Desde la carpeta del repositorio, ejecutá estos comandos.

```sh
npm ci
npm run setup
npm run db:start
```

El comando de configuración solo genera credenciales cuando no existe `.env`. Esperá a que la base indique que está lista. En otra terminal ejecutá lo siguiente.

```sh
npm run db:deploy
npm run dev
```

Abrí [Trama](http://127.0.0.1:3210) e ingresá con el valor de `ADMIN_PASSWORD` del archivo local `.env`, sin las comillas.

Para cargar ejemplos, ejecutá `npm run db:seed` en una base vacía. Como alternativa a `db:start`, podés usar `docker compose up -d` y el valor de `DATABASE_URL` de `.env.example` para la base de Docker. Conservá los demás secretos generados. Ambas opciones locales usan el puerto 55432 y almacenan sus datos por separado.

## Volver a iniciar Trama

Ejecutá `npm run db:start` y `npm run dev` en terminales separadas. Si ya tenés Node instalado dentro de `.runtime` en Windows, también podés usar los siguientes comandos de PowerShell. La carpeta `.runtime` es local y queda fuera del repositorio.

```powershell
.\.runtime\node_modules\node\bin\node.exe scripts/postgres.mjs
```

```powershell
.\.runtime\node_modules\node\bin\node.exe node_modules/nuxt/bin/nuxt.mjs dev --host 127.0.0.1 --port 3210
```

Los datos persisten en `.data/pg`. Conservá esa carpeta y el archivo `.env`. Detené cada proceso con Ctrl+C.

## Flujo de trabajo

1. Seleccioná **Nuevo proyecto**, indicá el cliente, el estado y la entrega. Podés reutilizar el nombre de un cliente existente.
2. Abrí el proyecto y elegí **Nueva tarea**. Escribí el nombre del responsable y el plazo. La barra de avance refleja la proporción de tareas hechas. El estado general del proyecto se edita por separado.
3. En **Compartir**, elegí **Crear enlace** y luego **Ver como cliente** o **Copiar**. El enlace muestra la descripción completa, tareas, responsables, plazos y aportes de ese proyecto. Evitá cargar información privada en esos campos.
4. El cliente puede usar **Reportar bug** o **Agregar nota**. Desde **Notas y bugs**, tanto vos como el cliente pueden elegir **Convertir en tarea** en cualquier bug abierto. También podés hacerlo desde la bandeja. La tarea queda pendiente y sin asignar. Desplegá el reporte desde **Tareas** para consultar el texto completo y los adjuntos. Completar o reabrir la tarea actualiza el bug y viceversa. La app consulta cambios cada 30 segundos mientras la pestaña está visible.
5. Usá **Renovar enlace** para reemplazar el anterior o **Revocar** para cortar el acceso. Cualquiera con el enlace puede usarlo. Los nombres de autores son declarados por ellos mismos.

Hay una sola cuenta de administrador. Las asignaciones son nombres, sin cuentas ni correos automáticos. Los clientes se agrupan por nombre exacto. Para quitar un ejemplo, abrí el menú de tres puntos de su tarjeta y elegí **Eliminar**. La eliminación incluye tareas y aportes.

## Etapas y tareas

En **Tareas → Nueva etapa** definí un sprint con nombre, objetivo y fechas opcionales. Podés ordenar las etapas con las flechas e iniciar una por proyecto. El cliente ve las etapas, sus objetivos, las tareas y el avance desde el portal.

**Etapa actual** muestra el porcentaje de tareas hechas dentro de la etapa en curso. Cuando hay varias, **Total de etapas** promedia los porcentajes de todas, con el mismo peso para cada etapa. Una etapa finalizada cuenta como 100 % y una etapa abierta sin tareas como 0 %. Las tareas del backlog solo cuentan para el avance de proyectos sin etapas.

El botón **+** de cada etapa crea una tarea dentro de esa etapa. **Nueva tarea** selecciona por defecto la etapa en curso o el backlog si no hay una activa. Las tareas que ya existían y los bugs que se convierten en tareas entran al backlog. Para mover una tarea, arrastrala desde los puntos de la izquierda o elegí **Editar tarea → Etapa**, también disponible en el celular.

Al finalizar una etapa, las tareas hechas quedan en ella y las demás vuelven al backlog. Una tarea reabierta en una etapa cerrada también vuelve al backlog. Reabrir la etapa la deja planificada. Si eliminás una etapa, sus tareas se conservan sin etapa asignada.

## Cuentas de servicios

Desde el portal, el cliente puede usar **Cuentas → Agregar cuenta** para enviar el servicio, usuario o correo, titular, enlace HTTPS y un mensaje para el administrador. Este formulario no pide contraseñas. La cuenta queda en el panel privado con la etiqueta **Enviada desde el portal**. Cuando la pestaña está abierta, la lista se actualiza cada 15 segundos. También podés usar el botón de actualización.

Desde el panel, podés crear cuentas en **Cuentas → Nueva cuenta** y registrar una contraseña opcional. Todas las cuentas empiezan privadas, incluidas las enviadas por el cliente. En cada tarjeta elegí **Compartir con el cliente**, revisá la vista previa y confirmá. Cualquiera con el enlace vigente podrá consultar el servicio, usuario o correo, titular y enlace de acceso que compartiste. Revisá que la URL no contenga tokens privados. Las contraseñas, notas y mensajes para el administrador quedan fuera del portal.

Usá **Dejar de compartir** para ocultar la cuenta sin eliminarla. Al editar una cuenta compartida vuelve a quedar privada para que revises los cambios antes de publicarlos. Solo el administrador puede editar, eliminar y cambiar la visibilidad. Para los usuarios de prueba compartidos usá **Enlaces y accesos**.

La contraseña se cifra con una clave para el proyecto derivada de `SESSION_SECRET`, separada de la de los usuarios de prueba. Se consulta bajo pedido y se vuelve a ocultar tras 20 segundos o al salir de la pestaña. Evitá poner contraseñas en las notas. Conservá el secreto al migrar el servidor o restaurar los datos. Eliminar un registro en Trama no elimina la cuenta en el proveedor.

## Hitos y avisos por correo

En el panel del proyecto, entrá a **Hitos → Registrar hito**. Elegí iOS, Android, ambas plataformas u otro hito. Completá la fecha, la versión opcional, el detalle y el correo del cliente. El registro es manual. Trama no se conecta a las tiendas para detectar aprobaciones.

Los hitos aparecen en el portal del cliente. Solo el administrador puede registrarlos, eliminarlos o enviar avisos. La dirección y el estado del correo quedan en el panel privado. Si completás el correo al registrar un hito, se guarda como contacto del proyecto. También podés cambiarlo en **Editar proyecto**.

### Configurar el remitente

Completá las variables en `.env` con los datos de tu proveedor SMTP y reiniciá Nuxt. Para una instalación publicada, configurá las mismas variables en el entorno del servidor.

| Variable | Valor |
| --- | --- |
| `SMTP_HOST` | Servidor SMTP de tu proveedor |
| `SMTP_PORT` | 587 para STARTTLS o 465 para TLS directo |
| `SMTP_USER` | Usuario SMTP |
| `SMTP_PASS` | Clave SMTP o contraseña de aplicación del proveedor |
| `SMTP_FROM` | Dirección autorizada del remitente, sin nombre ni corchetes |

Con SMTP configurado, revisá la vista previa y elegí **Guardar y enviar**. Para guardar sin avisar, desmarcá **Enviar aviso por correo al registrar**. El correo incluye el nombre del proyecto, el hito, la fecha, la versión y el detalle. Podés incluir un enlace a la tienda en el detalle. No se adjuntan automáticamente el enlace privado, las credenciales ni los datos financieros.

Si falta SMTP, podés usar **Guardar hito → Preparar correo → Abrir en mi correo**. Completá el envío en tu aplicación de correo. El historial registra únicamente los envíos por SMTP de Trama. Configurar SMTP más tarde no envía avisos anteriores automáticamente.

**Correo enviado** indica que el servidor SMTP aceptó el aviso. Si falla, el hito permanece guardado. Revisá el destinatario, corregí la configuración si hace falta y usá **Reintentar**. Ante un envío sin confirmar, verificá primero si llegó para evitar duplicados.

## Finanzas, adjuntos y accesos

En **Finanzas** podés cargar presupuestos, registrar cobros y anotar gastos internos. Adjuntá el PDF de la propuesta o un comprobante en el mismo formulario. El saldo se calcula por moneda (ARS, USD o EUR) restando los pagos de la suma de los presupuestos aprobados. Si el cliente pagó de más, el saldo aparece a su favor. El registro de pagos es manual.

Los presupuestos nuevos quedan pendientes salvo que marques **Ya fue aprobado por otro medio**. Con Finanzas visible, cualquier persona con el enlace vigente puede elegir **Aprobar** o **Rechazar**, ingresar su nombre y dejar un comentario opcional. El nombre es declarado por quien responde. Se registra la fecha y se admite una sola decisión por presupuesto. Si editás una propuesta pendiente, el cliente deberá revisar la versión actual antes de responder. Los presupuestos respondidos quedan bloqueados para edición. Podés crear una nueva propuesta después de un rechazo.

La sección es privada inicialmente. Si elegís **Compartir con el cliente**, cualquiera con el enlace verá los presupuestos, incluidos los pendientes de aprobación, los pagos, los detalles y sus archivos. Los gastos internos y el cálculo de cobrado menos gastos quedan reservados al administrador.

En **Notas y bugs** tanto el cliente como el administrador pueden adjuntar capturas, videos o documentos al crear un aporte. Cada aporte o registro financiero admite hasta 4 archivos y 15 MB en total (PNG, JPG, WebP, PDF, MP4, TXT y LOG). Se guardan en PostgreSQL, se descargan con los permisos del proyecto y se eliminan junto con el registro. Los archivos de notas y bugs siempre se comparten con el proyecto. La validación de formato no incluye un antivirus.

En **Enlaces y accesos** agregá enlaces para Web, iOS, Android, App Store, Google Play o TestFlight. También podés crear usuarios de prueba con instrucciones y contraseña opcional. Cada recurso es privado hasta marcar **Mostrar en el portal del cliente**. Activar esa opción en una cuenta permite a cualquiera con el enlace revelar la contraseña. Usá cuentas de prueba de permisos limitados. La app cifra las contraseñas con AES-256-GCM y una clave derivada de `SESSION_SECRET` para cada proyecto. Conservá el secreto fuera del repositorio y junto con tus respaldos protegidos. Cambiarlo sin volver a cifrar las contraseñas impide recuperarlas.

## Verificación

- `npm test` prueba el manejador de la API con almacenamiento simulado, sin conexiones.
- Después de `npm run build`, ejecutá `npm run test:details` para verificar hitos, avisos por correo, finanzas, archivos y accesos en Chrome con una base de prueba temporal independiente. Usa los puertos locales 33219 y 55439. Los correos de prueba se capturan en memoria mediante un receptor local sin reenvío externo.
- `npm run typecheck` y `npm run build` comprueban el tipado y la compilación.
- `npm run test:integration` requiere el servidor de desarrollo y su base local. Crea dos proyectos temporales, prueba las operaciones y elimina esos dos proyectos al finalizar.
- `node scripts/preview.mjs` usa Chrome local y guarda capturas en `.test`.
- `node scripts/covers.mjs` regenera las seis portadas originales.

## Publicar para clientes remotos

El enlace se genera con el dominio desde el que abrís el panel. Solo funciona en el equipo actual mientras uses 127.0.0.1. Para acceso remoto, usá un servidor Node con HTTPS, una base PostgreSQL persistente y las variables de entorno `DATABASE_URL`, `ADMIN_PASSWORD` y `SESSION_SECRET` propias del despliegue. Usá contraseñas únicas y un secreto aleatorio de al menos 32 caracteres. El servidor compilado recibe las variables desde el entorno del proceso.

Ejecutá `npm ci`, `npm run db:deploy`, `npm run build` y `npm start` en el entorno de destino. Si hay un proxy inverso, mantené el host original y el protocolo HTTPS en los encabezados reenviados. Evitá registrar las URLs completas del portal porque contienen el token. La limitación de solicitudes de esta versión reside en memoria por proceso. Configurá límites en el proxy si hay varias instancias. Si cambiás de base, los proyectos y enlaces existentes permanecen en la base original.
