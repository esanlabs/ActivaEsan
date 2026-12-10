# Activaciones ESAN — base clásica, actualización 1

Esta entrega parte del ZIP ActivaEsan-main original: conserva la página de acceso, el calendario, el formulario general y el dashboard. Añade Servicios y recursos para administradores, horarios ordenados en dos grupos (Inicio / Fin), impresión opcional, avisos de ocupación y carga al iniciar sesión.

## Instalar

1. Reemplaza los archivos web de tu alojamiento con los archivos de la raíz de este paquete. No publiques las carpetas GoogleAppsScript ni tests.
2. En `config.js`, coloca la URL de TU implementación actual terminada en `/exec`. El paquete conserva como referencia la URL del ZIP original: si ya publicaste otra, debes cambiarla aquí. Ambas páginas utilizan esta única configuración.
3. En el mismo proyecto de Apps Script, utiliza `Code.gs`, `Reservas.gs` y `JwtVendor.gs` de la carpeta GoogleAppsScript; reemplaza los archivos homónimos, sin duplicar funciones. Se mantiene el backend de v3 que valida reservas y credenciales de Google.
4. Revisa el manifiesto `appsscript.json` con los permisos de hojas, conexiones externas y correo incluidos. Ejecuta `inicializarActivaciones` desde el editor con la cuenta que publica. Si ya instalaste v3, esta función conserva la configuración existente. No altera A:Q ni las primeras seis filas de FOTO BOOTH. Añade las columnas R:AA para horarios y recursos, y pestañas auxiliares si aún no existen.
5. Si falta autorizar conexiones externas, ejecuta `autorizarConexionGoogle` y concede permisos.
6. Implementar → Gestionar implementaciones → lápiz → Nueva versión → Implementar. Ejecutar como: Yo; acceso: Cualquier persona. La credencial institucional y los permisos se comprueban dentro del servidor.
7. Recarga con Ctrl + Shift + R e inicia sesión con Google. En Servicios y recursos, verifica las cantidades y guarda. El valor inicial es 6 tablets, 2 impresoras y 1 tablet por servicio; revisa el consumo real de cada activación. Solo entonces se habilitan nuevas reservas.

## Horarios y disponibilidad

- Inicio y Fin tienen cada uno su fecha y hora. Si completas una hora, debes completar la otra.
- Ambas horas vacías equivalen a 10:00–14:00. El horario efectivo aparece en la confirmación y queda guardado.
- Una reserva de varias fechas ocupa el intervalo continuo entre el inicio y el fin; los equipos permanecen bloqueados durante las noches intermedias.
- FotoGift con impresión bloquea las tablets del servicio y una impresora durante el evento, más el margen antes y después (inicialmente dos horas por lado; editable).
- La página comprueba el lote completo mientras editas. Apps Script vuelve a comprobarlo con bloqueo al guardar para evitar sobreocupación por solicitudes simultáneas.
- Se preservan los consumos y márgenes de las reservas con horario cuando se edita únicamente su información general.
- Las reservas antiguas sin horario conservan el bloqueo conservador por días de v3, incluido un día antes y después para impresión, hasta que se editen con horas. No se convierten silenciosamente a 10:00–14:00. Esto puede mostrar menos disponibilidad hasta actualizar esos registros.
- Los servicios se agregan, editan o desactivan desde Servicios y recursos; sus nombres y colores se reflejan en el calendario.
- La pantalla de carga termina al preparar el calendario o al devolver un error. Hay un límite de 45 segundos para las solicitudes. Si se pierde la respuesta al guardar, Reintentar reutiliza el identificador y evita duplicar la reserva.

## Alcance

Esta entrega todavía no conecta Google Calendar ni añade tickets: corresponde a los ajustes solicitados sobre la página original. No se realizaron cambios en tu hoja, implementación o alojamiento ni se enviaron correos reales desde este entorno.

## Comprobación

Se aprobaron 69 pruebas locales (32 del servidor simulado, 23 del motor y 14 de interfaz DOM).

`node --test tests/backend.test.cjs tests/reservas.test.cjs` ejecuta las pruebas del servidor simulado y del motor de disponibilidad. Las pruebas de interfaz requieren `npm install` y se ejecutan con `npm test`.

Antes de usar en producción, prueba una reserva, su edición y su cancelación con tu implementación real. La apariencia debe revisarse en tu navegador: en este entorno no estuvo disponible un navegador ejecutable para la verificación visual.
