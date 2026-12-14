"""
Importa el Excel "DASHBOARD COMIDAS" a los archivos semilla del sitio (carpeta seed/).

Uso:
    python scripts/importar_excel.py "ruta/al/DASHBOARD COMIDAS.xlsx"

Genera:
    seed/config.json   catálogos (colaboradores, lugares, tamaños, pagos, menú tiendita, participantes de tanda)
    seed/pedidos.csv   histórico de pedidos (pestaña BaseDatos + pedidos del día en "Comidas")
    seed/tandas.csv    tandas registradas (pestaña Tandas)
    seed/tiendita.csv  vacío (solo encabezados)

Requiere: pip install openpyxl
"""
import csv
import datetime as dt
import json
import os
import re
import sys
import uuid
import warnings

import openpyxl

warnings.filterwarnings("ignore")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SEED = os.path.join(ROOT, "seed")

PEDIDOS_COLS = ["id", "fecha", "nombre", "orden", "comida", "complemento", "pago", "lugar", "pagado", "notas", "creado"]
TANDAS_COLS = ["id", "fecha", "nombre", "que_dio", "votos", "notas", "creado"]
TIENDITA_COLS = ["id", "fecha", "nombre", "tipo", "torta", "cantidad", "precio", "pagado", "notas", "creado"]


def clean(v):
    if v is None:
        return ""
    return re.sub(r"\s+", " ", str(v)).strip()


def nid():
    return uuid.uuid4().hex[:12]


def col_values(ws, col, start=2):
    out = []
    for r in range(start, ws.max_row + 1):
        v = clean(ws[f"{col}{r}"].value)
        if v and v not in out:
            out.append(v)
    return out


def split_menu(text):
    """Separa por comas que no estén dentro de paréntesis."""
    parts, buf, depth = [], "", 0
    for ch in text:
        if ch == "(":
            depth += 1
        elif ch == ")":
            depth -= 1
        if ch == "," and depth == 0:
            parts.append(buf)
            buf = ""
        else:
            buf += ch
    parts.append(buf)
    items = []
    for p in (clean(x).rstrip(".") for x in parts):
        if not p:
            continue
        # "Salami, jamón, queso y chorizo": un fragmento en minúscula continúa al anterior
        if items and p[0].islower():
            items[-1] += ", " + p
        else:
            items.append(p)
    return items


def write_csv(name, cols, rows):
    with open(os.path.join(SEED, name), "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for r in rows:
            w.writerow({c: r.get(c, "") for c in cols})


def main(path):
    os.makedirs(SEED, exist_ok=True)
    wb = openpyxl.load_workbook(path, data_only=True)
    now = dt.datetime.now().isoformat(timespec="seconds")

    # ---------- Catálogos ----------
    p = wb["Plantilla"]
    menu_tiendita = split_menu(clean(wb["Tiendita de Julio"]["L6"].value))
    participantes = []
    for r in range(2, wb["Tandas"].max_row + 1):
        n = clean(wb["Tandas"][f"B{r}"].value).upper()
        if n and n not in participantes:
            participantes.append(n)

    config = {
        "equipo": clean(wb["Comidas"]["C1"].value) or "Mi equipo",
        "horaCierre": "11:00",
        "zonaHoraria": "America/Merida",
        "colaboradores": col_values(p, "A"),
        "lugares": col_values(p, "C"),
        "tamanos": col_values(p, "E"),
        "pagos": col_values(p, "G"),
        "tiendita": {
            "nombre": "Tiendita de Julio",
            "menu": menu_tiendita,
            "precios": {"Interno": 20, "Externo": 10},
        },
        "tandaParticipantes": participantes,
    }
    with open(os.path.join(SEED, "config.json"), "w", encoding="utf-8") as f:
        json.dump(config, f, ensure_ascii=False, indent=2)

    # ---------- Histórico de pedidos ----------
    pedidos = []
    ws = wb["BaseDatos"]
    for row in ws.iter_rows(min_row=2, values_only=True):
        nombre, orden, comida, comp, pago, lugar, fecha = row[:7]
        if not clean(nombre) or not isinstance(fecha, dt.datetime):
            continue
        orden = clean(orden)
        if orden.lower() == "media orden":
            orden = "Media orden"
        pedidos.append({
            "id": nid(), "fecha": fecha.date().isoformat(), "nombre": clean(nombre).upper(),
            "orden": orden, "comida": clean(comida), "complemento": clean(comp),
            "pago": clean(pago), "lugar": clean(lugar).upper(), "pagado": "si",
            "notas": "", "creado": now,
        })
    pedidos.sort(key=lambda r: r["fecha"])
    write_csv("pedidos.csv", PEDIDOS_COLS, pedidos)

    # ---------- Tandas ----------
    def legacy_votes(score):
        # La calificación del Excel era libre (-500 a 1000). La convertimos a estrellas 1-5.
        if score is None or score == "":
            return ""
        s = float(score)
        stars = 5 if s >= 1000 else 4 if s >= 100 else 3 if s >= 50 else 2 if s >= 0 else 1
        return f"EXCEL:{stars}"

    tandas = []
    t = wb["Tandas"]
    for r in range(2, t.max_row + 1):
        nombre = clean(t[f"B{r}"].value).upper()
        fecha = t[f"C{r}"].value
        que = clean(t[f"E{r}"].value)
        if not nombre or not que or que.upper() == "DEUDOR DE TANDA":
            continue
        notas = ""
        if isinstance(fecha, dt.datetime):
            fecha = fecha.date().isoformat()
        else:
            notas = clean(fecha)
            fecha = ""
        tandas.append({
            "id": nid(), "fecha": fecha, "nombre": nombre, "que_dio": que,
            "votos": legacy_votes(t[f"F{r}"].value), "notas": notas, "creado": now,
        })
    write_csv("tandas.csv", TANDAS_COLS, tandas)
    write_csv("tiendita.csv", TIENDITA_COLS, [])

    print(f"OK -> {SEED}")
    print(f"  colaboradores: {len(config['colaboradores'])}, lugares: {len(config['lugares'])}")
    print(f"  pedidos históricos: {len(pedidos)}  tandas: {len(tandas)}  menú tiendita: {len(menu_tiendita)}")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
        sys.exit(1)
    main(sys.argv[1])
