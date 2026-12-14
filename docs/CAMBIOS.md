# Registro de cambios

Aquí se anota cada cambio del sitio, del más reciente al más antiguo.
La versión actual se muestra al pie de cada página.

## Versión beta 1.0 · 14 de diciembre de 2026

### Diseño renovado
- **Un color por sección:** naranja en Pedido de hoy, azul en Histórico, verde en la Tiendita, morado en Tandas y gris en Ajustes. El color tiñe el encabezado, las pestañas, los botones y el fondo.
- **Encabezados grandes con saludo** («¡Buenos días, Gustavo! 👋»), emojis animados y la cuenta regresiva del cierre con barra de progreso.
- **Avatares de colores** con las iniciales de cada persona en tablas, resúmenes y tandas.
- **Un color fijo por lugar** (Gourmet, Grupo Lapa…) que se repite en los botones de selección, el resumen, las tablas y la gráfica «Por lugar».
- **Lugar con un clic:** botones de colores debajo del selector de lugar.
- **Menú de la tiendita en tarjetas** con emoji y descripción; se elige la torta con un clic.
- **Podio 🥇🥈🥉** para las mejores tandas, y el turno de «Le toca» en grande con la fila de quién sigue.
- **Animaciones:** confeti de comida al agregar un pedido, torta o tanda; aparición suave de las secciones. Se desactivan si el sistema pide reducir el movimiento.
- Ajustes para celular (barra superior, pestañas deslizables, podio compacto).
- Leyenda al pie con la versión y el enlace a este registro de cambios.

### Administración
- **Log de actividad** en `data/logs/app.log`: pedidos, tortas, tandas, votos, ajustes, cierres, intentos de PIN, bloqueos y errores, con fecha, IP y si fue un admin. Rota al pasar de 5 MB.
- **Descargas en Ajustes → Administración** (requieren PIN): el log y el reporte de pruebas de seguridad (`docs/pruebas.md`).

### Seguridad
- El PIN de admin se bloquea 15 minutos por IP después de 5 intentos fallidos.
- Protección CSRF: las escrituras solo aceptan JSON.
- Cabeceras de seguridad: CSP estricta, `X-Frame-Options: DENY`, `nosniff` y `Referrer-Policy`.
- Los CSV exportados neutralizan fórmulas (`=`, `+`, `-`, `@`) para que no se ejecuten en Excel.
- Solo se aceptan los tipos de precio configurados en la tiendita.
- Borrar tortas de días pasados requiere PIN de admin.
- Las peticiones de más de 1 MB reciben un error 413 claro.
- Protección contra path traversal más estricta y contenedor Docker sin privilegios de root.
- Variable `TRUST_PROXY` para registrar la IP real detrás de un proxy.

### Pedido de hoy
- **Copiar para WhatsApp por lugar:** un menú con «Todos los lugares» o cada lugar por separado, y un botón «Copiar» en cada lugar del resumen. El mensaje junta las órdenes iguales, trae el detalle por persona y el conteo de formas de pago.

### Lanzamiento
- Sitio web que reemplaza el Excel «DASHBOARD COMIDAS»: Pedido de hoy, Histórico, Tiendita, Tandas y Ajustes.
- Cierre automático del pedido a la hora configurada; un admin puede cerrarlo o reabrirlo.
- Resumen agrupado por lugar, «Repetir mi último pedido», autocompletado de comidas y aviso de quién suele pedir y aún no lo hace.
- Histórico con indicadores, gráficas (por mes, lugar, platillo, persona y día de la semana), búsqueda y exportación a CSV.
- Tiendita con precios interno y externo, cobrado y pendiente.
- Tandas con turno automático, calificación por estrellas y mejores y peores.
- Datos en CSV, sin base de datos; se importaron del Excel 671 pedidos, 12 tandas y todos los catálogos.
- Despliegue con Docker, docker-compose o Render.
- Leyenda «Diseñado por Tavo Villanueva · © 2027».
