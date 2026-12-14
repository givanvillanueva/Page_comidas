# Reporte de pruebas de seguridad: Comidas del equipo

**Fecha:** 14 de diciembre de 2026
**Alcance:** servidor (`server.js`), frontend (`public/`) y despliegue (`Dockerfile`)
**Método:** revisión del código y pruebas con peticiones HTTP reales contra el servidor en ejecución (con `ADMIN_PIN` definido)

## Resumen

Se encontraron **7 problemas** y los 7 están **corregidos y verificados**. No se encontraron problemas de XSS ni de path traversal.

Queda una limitación conocida, propia del diseño sin inicio de sesión: cualquiera que tenga acceso al sitio puede actuar a nombre de otra persona. Ver [Limitaciones](#limitaciones).

## Problemas encontrados y corregidos

| # | Problema | Riesgo | Corrección | Resultado |
|---|---|---|---|---|
| 1 | El PIN de admin aceptaba intentos ilimitados | Un PIN corto se adivina por fuerza bruta en segundos | Tras 5 intentos fallidos, esa IP queda bloqueada 15 minutos. La comparación se hace en tiempo constante | ✅ Intentos 1 a 4: rechazados. Intento 5: bloqueo (429). Con el PIN correcto durante el bloqueo: sigue en 429 |
| 2 | Otros sitios podían enviar escrituras usando el navegador del usuario (CSRF) | Pedidos o votos falsos a nombre de alguien | Las escrituras (POST, PUT, PATCH) solo aceptan `Content-Type: application/json` | ✅ `text/plain` y `form-urlencoded`: rechazados (415) |
| 3 | Fórmulas dentro de los CSV exportados | Un nombre como `=HYPERLINK(...)` se ejecuta al abrir el CSV en Excel | Al exportar, las celdas que empiezan con `=`, `+`, `-`, `@`, tab o retorno se guardan como texto (con `'` al inicio) | ✅ Se exportan como `'=HYPERLINK(...)` y `'@SUM(A1)` |
| 4 | Faltaban cabeceras de seguridad | Inyección de scripts externos, página incrustada en otro sitio (clickjacking) | CSP estricta (`script-src 'self'`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy` | ✅ Las 4 cabeceras están presentes y la página funciona con la CSP activa |
| 5 | Tipos de precio arbitrarios en la tiendita (p. ej. `constructor`) | Se guardaban datos basura como precio | Solo se aceptan los tipos de precio configurados en Ajustes | ✅ Tipo desconocido: rechazado (400) |
| 6 | Se podían borrar tortas de cualquier día | Borrar historial ya cobrado | Borrar pedidos de días pasados requiere PIN de admin | ✅ Día pasado sin PIN: 403. Con PIN: 200. Día actual sin PIN: 200 |
| 7 | Una petición de más de 1 MB cortaba la conexión sin respuesta | El usuario no recibía un error claro | Se responde 413 con un mensaje | ✅ Petición de 1.1 MB: 413 |

Mejoras adicionales:
- El chequeo de path traversal ahora compara contra `public/` más el separador de ruta, para que no lo pase una carpeta hermana como `public2/`.
- El contenedor Docker corre con el usuario `node`, sin privilegios.
- El servidor avisa al arrancar si `ADMIN_PIN` está vacío o tiene menos de 6 caracteres.

## Pruebas de controles que ya funcionaban

| Prueba | Resultado |
|---|---|
| XSS: pedido con `<script>alert(1)</script>` como comida | ✅ Se guarda y se muestra como texto. Todo lo que se inserta en la página pasa por la función `esc()` |
| Path traversal: `/../server.js`, `/%2e%2e/server.js`, `/..%2Fpublic2/x` | ✅ No expone archivos: se devuelve la página principal o 403 |
| Export con ruta manipulada: `/api/export/..%2Fconfig.json` | ✅ 404 (solo existen las tablas pedidos, tiendita y tandas) |
| Editar ajustes sin PIN | ✅ 403 |
| Crear pedido en un día cerrado sin PIN / con PIN | ✅ 409 / 200 |
| Calificar tu propia tanda | ✅ Rechazado |
| Descargar logs o este reporte sin PIN | ✅ 403 |
| JSON inválido | ✅ 400 con mensaje claro |
| Errores internos (500) | ✅ No revelan detalles. El detalle completo queda solo en el log del servidor |

## Registro de actividad (logs)

El servidor escribe en `data/logs/app.log`, que se descarga desde **Ajustes → Administración** (requiere PIN):

- **Qué registra:** escrituras (pedidos, tortas, tandas, votos, ajustes, cierres), descargas, errores de la API, intentos de PIN fallidos y bloqueos, y arranque del servidor. Cada línea lleva fecha, nivel (INFO, WARN o ERROR), ruta, código de respuesta, duración, IP y si la petición venía de un admin.
- **Qué no registra:** el PIN, los cuerpos completos de las peticiones, ni las lecturas normales (GET exitosos) ni los archivos estáticos, para no llenar el log.
- **Rotación:** al pasar de 5 MB, el archivo se renombra a `app.log.1` y se empieza uno nuevo. La descarga incluye ambos.

Ejemplo:
```
2026-12-14T16:42:05.315Z INFO  POST /api/pedidos 200 7ms ip=::1 admin | pedido creado id=494cc63db7b6 2026-12-01 X · G · P
2026-12-14T16:42:06.117Z WARN  PIN de admin incorrecto ip=::1 intento=5
2026-12-14T16:42:06.118Z WARN  PIN bloqueado 15 min ip=::1
```

## Limitaciones

Estas limitaciones vienen de que el sitio no tiene inicio de sesión:

- Cualquiera con acceso puede crear, editar o borrar pedidos mientras el día está abierto, y marcar pagos.
- El selector «Soy» lo elige cada quien, así que alguien puede votar en una tanda a nombre de otra persona.
- Los CSV (`/api/export/...`) los puede descargar cualquiera con acceso.
- El log ayuda a detectar abusos, porque registra la IP de cada cambio, pero no los impide.

## Recomendaciones de despliegue

1. **No publicarlo abierto en internet.** Usarlo en la red interna o detrás del SSO o VPN de la empresa, siempre con HTTPS.
2. **Usar un `ADMIN_PIN` largo** (6 caracteres o más) y no compartirlo por chats abiertos.
3. **Detrás de un proxy** (Render, nginx), definir `TRUST_PROXY=1`. Si no, el bloqueo y el log verán la IP del proxy en lugar de la de cada persona.
4. **Respaldar `data/` periódicamente.** Ahí están los CSV y los logs.
5. **Si más adelante hace falta saber con certeza quién hizo cada cosa**, agregar inicio de sesión con el correo de la empresa.

## Cómo repetir las pruebas

Con el servidor corriendo (`ADMIN_PIN=pin-seguro-99 node server.js`), desde Git Bash o una terminal Linux/macOS:

```bash
B=http://localhost:3000; J='Content-Type: application/json'; P='X-Admin-Pin: pin-seguro-99'
c(){ curl -s -o /dev/null -w "%{http_code}\n" "$@"; }

c -XPOST $B/api/pedidos -H 'Content-Type: text/plain' -d '{}'                               # CSRF → 415
curl -sI $B/ | grep -i "content-security\|x-frame\|nosniff\|referrer"                     # cabeceras → 4 líneas
c -XPOST $B/api/tiendita -H "$J" -d '{"nombre":"a","tipo":"constructor","torta":"Pollo"}' # tipo inválido → 400
c --path-as-is $B/..%2Fpublic2/x                                                           # traversal → 403
c -XPUT $B/api/config -H "$J" -d '{}'                                                      # ajustes sin PIN → 403
c $B/api/admin/logs                                                                        # logs sin PIN → 403
for i in 1 2 3 4 5 6; do c -XPOST $B/api/admin/check -H "$J" -H "X-Admin-Pin: mal$i"; done  # 200 ×4, luego 429
```

> La prueba de fuerza bruta deja bloqueada tu IP 15 minutos. Hazla al final o reinicia el servidor.
