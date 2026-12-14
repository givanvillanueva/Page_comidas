# 🍽️ Comidas del equipo

Sitio web que reemplaza el Excel **DASHBOARD COMIDAS**. Tiene cinco secciones:

| Sección | Qué hace | Qué reemplaza del Excel |
|---|---|---|
| **Pedido de hoy** | Formulario de pedido, cierre automático a la hora configurada (11:00), resumen por lugar listo para copiar a WhatsApp, control de pagado | Pestaña *Comidas* |
| **Histórico** | KPIs, órdenes por mes, por lugar, platillos top, quién pide más, día de la semana, tabla con búsqueda y exportación a CSV | *BaseDatos*, *Dy* y *Dashboard Histórico* |
| **Tiendita** | Pedidos de tortas por fecha, precio interno o externo, total, cobrado y pendiente, resumen para copiar | *Tiendita de Julio* |
| **Tandas** | A quién le toca (primero quien nunca ha dado y luego quien lleva más días), historial, calificación con estrellas por votos y top y bottom 3 | *Tandas* |
| **Ajustes** | Colaboradores, lugares, tamaños, formas de pago, menú y precios de la tiendita, participantes de tandas y hora de cierre | *Plantilla* |

### Qué cambia respecto al Excel
- **Cierre automático** del pedido a la hora configurada, con cuenta regresiva. Un admin puede cerrarlo o reabrirlo a mano.
- **Resumen agrupado por lugar** (por ejemplo «3× Pechuga a la plancha con arroz y frijol») y un botón que copia el mensaje para WhatsApp.
- **«Repetir mi último pedido»** con un clic, y autocompletado de comidas y complementos según lo que más se pide en cada lugar.
- **«Suelen pedir y aún no»**: avisa quién pide seguido y todavía no ha pedido hoy.
- **Histórico automático**: cada pedido queda guardado y ya no hay que copiar y pegar a *BaseDatos*. Al agrupar platillos se ignoran mayúsculas, acentos y espacios de más.
- **Tandas justas**: el turno se calcula solo, y la calificación es el promedio de los votos (nadie puede votar su propia tanda).
- **Marcar pagado** en comidas y tortas.
- Funciona en el celular y tiene modo oscuro.

## Versión y registro de cambios
- **Versión actual:** beta 1.0. Se muestra al pie de cada página y se define en `package.json` (`versionNombre`).
- **Registro de cambios:** [docs/CAMBIOS.md](docs/CAMBIOS.md). Se abre desde el enlace «Ver cambios» al pie de la página. **Cada cambio al sitio se anota ahí**, del más reciente al más antiguo.

## Ejecutar en tu computadora

Necesitas **Node.js 18 o superior**. El proyecto no instala ninguna dependencia.

```bash
cd comidas-web
ADMIN_PIN=1234 node server.js       # en PowerShell: $env:ADMIN_PIN="1234"; node server.js
```

Abre http://localhost:3000

Variables de entorno:

| Variable | Default | Descripción |
|---|---|---|
| `PORT` | `3000` | Puerto |
| `ADMIN_PIN` | *(vacío)* | PIN para cerrar o reabrir pedidos, editar ajustes, borrar tandas y editar días cerrados. **Si está vacío, cualquiera es admin.** |
| `DATA_DIR` | `./data` | Carpeta donde se guardan los CSV |
| `TRUST_PROXY` | *(vacío)* | Ponlo en `1` si el sitio está detrás de un proxy (Render, nginx), para registrar la IP real de cada persona |

La zona horaria del cierre se configura en **Ajustes** (por defecto `America/Merida`).

## Dónde se guardan los datos

Todo vive en `DATA_DIR`, sin base de datos:

```
data/
  config.json    catálogos y ajustes
  pedidos.csv    histórico de comidas (id, fecha, nombre, orden, comida, complemento, pago, lugar, pagado, notas, creado)
  tiendita.csv   pedidos de tortas
  tandas.csv     tandas y votos
  estado.json    días cerrados o reabiertos a mano
  logs/app.log   registro de actividad (rota a app.log.1 al pasar de 5 MB)
```

En el primer arranque, si `data/` está vacío, se copia el contenido de `seed/`. Esa carpeta ya trae importado el Excel actual: 671 pedidos históricos, 12 tandas y todos los catálogos.

Los CSV se abren directo en Excel. También puedes descargarlos con los botones **Exportar** o en `/api/export/pedidos.csv`, `/api/export/tiendita.csv` y `/api/export/tandas.csv`.

**Respaldo:** basta con copiar la carpeta `data/`.

### Volver a importar desde el Excel
```bash
pip install openpyxl
python scripts/importar_excel.py "DASHBOARD COMIDAS.xlsx"   # regenera seed/
```
Después borra `data/` (o solo el archivo que quieras regenerar) y reinicia el servidor.

## Desplegar

> ⚠️ El servidor necesita un **disco persistente** para `DATA_DIR`. En plataformas con sistema de archivos efímero (Heroku, Vercel, Netlify) los datos se pierden en cada reinicio, así que no funciona ahí.

**Opción A: servidor interno o VM con Docker (recomendado para uso en la oficina)**
```bash
docker compose up -d --build      # edita ADMIN_PIN en docker-compose.yml
```
Los datos quedan en `./data` en el host.

**Opción B: Render.com**
Sube esta carpeta a un repo y crea un *Blueprint* con `render.yaml`. Incluye un disco de 1 GB montado en `/var/data`. Define `ADMIN_PIN` en el panel.

**Opción C: Railway o Fly.io**
Usa el `Dockerfile`, monta un volumen en `/data` y define `ADMIN_PIN`.

**Opción D: Windows o Linux sin Docker**
`node server.js` con `pm2` o como servicio de Windows (por ejemplo con NSSM).

## Estructura
```
server.js              API + archivos estáticos (Node puro)
public/                index.html, styles.css, app.js (frontend sin frameworks)
seed/                  datos iniciales importados del Excel
scripts/importar_excel.py
Dockerfile, docker-compose.yml, render.yaml
```

## Seguridad
Protecciones incluidas:
- **PIN de admin:** se compara en tiempo constante y se bloquea 15 minutos por IP después de 5 intentos fallidos. Si el sitio está detrás de un proxy (Render, nginx), define `TRUST_PROXY=1` para que se use la IP real del visitante.
- **Anti-CSRF:** las escrituras solo aceptan `Content-Type: application/json`, así que otros sitios no pueden mandar pedidos en tu nombre.
- **Cabeceras de seguridad:** CSP estricta (solo scripts propios), `X-Frame-Options: DENY`, `nosniff` y `Referrer-Policy`.
- **Contra XSS:** todo el texto se escapa antes de mostrarse.
- **CSV exportados:** se neutralizan las fórmulas (celdas que empiezan con `=`, `+`, `-` o `@`) para que no se ejecuten al abrirlos en Excel.
- **Archivos:** no se puede leer nada fuera de `public/` (protección contra path traversal), y el cuerpo de las peticiones está limitado a 1 MB.
- **Docker:** el contenedor corre con un usuario sin privilegios.

El **log de actividad** y el **reporte de pruebas de seguridad** ([docs/pruebas.md](docs/pruebas.md)) se descargan desde **Ajustes → Administración** y requieren el PIN.

Limitaciones (por diseño, no hay inicio de sesión):
- Cualquiera que abra el sitio puede crear, editar o borrar pedidos mientras el día está abierto, votar en nombre de otro y descargar los CSV.
- **No lo publiques abierto en internet.** Úsalo en la red interna o detrás del SSO o VPN de la empresa, con HTTPS y un `ADMIN_PIN` largo (6 caracteres o más).

## Notas
- El selector **«Soy»** (arriba a la derecha) recuerda quién eres en ese navegador. Sirve para resaltar tus pedidos, prellenar formularios y votar tandas.
- Las calificaciones del Excel (−500 a 1000) se convirtieron a estrellas (1 a 5) y aparecen como un voto llamado «EXCEL».
