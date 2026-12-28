#!/usr/bin/env python3
"""Descarga los datos abiertos, los comprueba y regenera los JSON de datos/.

Solo usa la biblioteca estándar (Python 3.9 o posterior).

  python3 scripts/actualizar.py                 todas las fuentes que toquen
  python3 scripts/actualizar.py --solo ine,onu  solo esas fuentes
  python3 scripts/actualizar.py --superficies   fuerza el recálculo de superficies
  python3 scripts/actualizar.py --estado        sale con error si alguna fuente falló

Cada fuente es independiente: si una falla o no supera las comprobaciones,
se conserva su último archivo bueno y el fallo queda anotado en datos/estado.json.
"""
import argparse
import concurrent.futures
import datetime
import io
import json
import math
import os
import re
import sys
import time
import urllib.parse
import urllib.request
import zipfile
from xml.etree import ElementTree

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATOS = os.path.join(RAIZ, "datos")
HOY = datetime.date.today()
AGENTE = "rankings-geograficos/1.0"
DIAS_SUPERFICIES = 180

URL_INE = "https://servicios.ine.es/wstempus/js/ES/DATOS_TABLA/29005?nult=2&tip=AM"
URL_ONU = ("https://population.un.org/wup/assets/Download/Cities/"
           "WUP2025-F21-DEGURBA-Cities_Pop.xlsx")
URL_IGN = "https://api-features.ign.es/collections/administrativeunit/items"
URL_BM = "https://api.worldbank.org/v2/country/%s/indicator/%s?format=json&per_page=300&mrnev=1"
URL_WIKIDATA = "https://query.wikidata.org/sparql"


class DatosMalos(Exception):
    """Los datos descargados no superan las comprobaciones."""


def exigir(condicion, mensaje):
    if not condicion:
        raise DatosMalos(mensaje)


def bajar(url, intentos=4, espera=120):
    for n in range(intentos):
        try:
            peticion = urllib.request.Request(url, headers={"User-Agent": AGENTE})
            with urllib.request.urlopen(peticion, timeout=espera) as r:
                return r.read()
        except Exception as e:  # red, HTTP 5xx, tiempo agotado...
            if n == intentos - 1:
                raise RuntimeError("no se pudo descargar %s: %s" % (url.split("?")[0], e))
            time.sleep(5 * (n + 1))


def leer(nombre):
    try:
        with open(os.path.join(DATOS, nombre), encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        return None


def guardar(nombre, datos, filas=None):
    """Escribe JSON con una fila por línea, para que los cambios se lean bien en git."""
    if filas:
        cabecera = {k: v for k, v in datos.items() if k != filas}
        texto = json.dumps(cabecera, ensure_ascii=False, separators=(",", ":"))[:-1]
        texto += '%s"%s":[\n' % ("," if cabecera else "", filas)
        texto += ",\n".join(json.dumps(x, ensure_ascii=False, separators=(",", ":"))
                            for x in datos[filas])
        texto += "\n]}\n"
    else:
        texto = json.dumps(datos, ensure_ascii=False, indent=1) + "\n"
    json.loads(texto)
    ruta = os.path.join(DATOS, nombre)
    with open(ruta + ".tmp", "w", encoding="utf-8") as f:
        f.write(texto)
    os.replace(ruta + ".tmp", ruta)


# ---------------------------------------------------------------- INE

def nombre_natural(n):
    """«Coruña, A» -> «A Coruña»; «Vila Joiosa, la/Villajoyosa» -> «la Vila Joiosa/Villajoyosa»."""
    partes = []
    for parte in re.sub(r"\s+", " ", n).strip().split("/"):
        m = re.match(r"^(.*), ([^,]{1,4})$", parte)
        if m:
            art = m.group(2)
            parte = art + ("" if art[-1] in "'’" else " ") + m.group(1)
        partes.append(parte)
    return "/".join(partes)


def hacer_ine():
    series = json.loads(bajar(URL_INE).decode("utf-8"))
    lugares, anios = {}, set()
    for s in series:
        meta = {m["T3_Variable"]: m for m in s["MetaData"]}
        if meta["Sexo"]["Nombre"] != "Total" or not s["Data"]:
            continue
        cod = meta["Municipios"]["Codigo"]
        valores = {d["Anyo"]: d["Valor"] for d in s["Data"] if d.get("Valor") is not None}
        if not re.match(r"^\d{5}$", cod) or not valores:
            continue
        anios.update(valores)
        lugares[cod] = (nombre_natural(meta["Municipios"]["Nombre"]), valores)
    exigir(anios, "el INE no devolvió ningún año")
    anio = max(anios)
    filas = [[c, n, int(v[anio]), int(v[anio - 1]) if anio - 1 in v else None]
             for c, (n, v) in sorted(lugares.items()) if anio in v]

    total = sum(f[2] for f in filas)
    previa = sum(f[3] or 0 for f in filas)
    por_cod = {f[0]: f[2] for f in filas}
    exigir(HOY.year - 2 <= anio <= HOY.year, "año del INE inesperado: %s" % anio)
    exigir(8000 <= len(filas) <= 8300, "número de municipios absurdo: %d" % len(filas))
    exigir(len({f[0][:2] for f in filas}) == 52, "faltan provincias en el INE")
    exigir(45e6 <= total <= 56e6, "población total de España absurda: %d" % total)
    exigir(abs(total / previa - 1) < 0.03, "España cambia más de un 3 % en un año")
    exigir(all(f[2] >= 0 for f in filas), "hay poblaciones negativas")
    exigir(por_cod.get("28079", 0) > 3e6 and por_cod.get("08019", 0) > 1.4e6,
           "Madrid o Barcelona no tienen cifras creíbles")
    raros = [f for f in filas if f[3] and f[2] > 5000 and not 0.6 < f[2] / f[3] < 1.7]
    exigir(len(raros) < 5, "demasiados municipios con saltos bruscos: %s" % raros[:5])
    antes = leer("municipios.json")
    if antes:
        exigir(anio >= antes["anio"], "el INE devuelve un año anterior al publicado")
        exigir(len(filas) >= len(antes["filas"]) - 40, "desaparecen demasiados municipios")
    guardar("municipios.json", {"anio": anio, "fecha": "1 de enero de %d" % anio,
                                "total": total,
                                "campos": ["codigo", "nombre", "pob", "pob_anterior"],
                                "filas": filas}, "filas")
    return "%d municipios, %d habitantes, año %d" % (len(filas), total, anio)


# ---------------------------------------------------------------- ONU

CONTINENTES = {
    "AF": "DZA EGY LBY MAR SDN TUN ESH BDI COM DJI ERI ETH KEN MDG MWI MUS MYT MOZ REU RWA SYC "
          "SOM SSD UGA TZA ZMB ZWE AGO CMR CAF TCD COG COD GNQ GAB STP BWA SWZ LSO NAM ZAF BEN "
          "BFA CPV CIV GMB GHA GIN GNB LBR MLI MRT NER NGA SHN SEN SLE TGO",
    "AS": "AFG ARM AZE BHR BGD BTN BRN KHM CHN CYP PRK GEO HKG IND IDN IRN IRQ ISR JPN JOR KAZ "
          "KWT KGZ LAO LBN MAC MYS MDV MNG MMR NPL OMN PAK PHL QAT KOR SAU SGP LKA PSE SYR TWN "
          "TJK THA TLS TUR TKM ARE UZB VNM YEM",
    "EU": "ALB AND AUT BLR BEL BIH BGR HRV CZE DNK EST FRO FIN FRA DEU GIB GRC GGY JEY VAT HUN "
          "ISL IRL IMN ITA LVA LIE LTU LUX MLT MCO MNE NLD MKD NOR POL PRT MDA ROU RUS SMR SRB "
          "SVK SVN ESP SWE CHE UKR GBR XKX XKO",
    "NA": "BMU CAN GRL SPM USA AIA ATG ABW BHS BRB BES VGB CYM CUB CUW DMA DOM GRD GLP HTI JAM "
          "MTQ MSR PRI BLM KNA LCA MAF VCT SXM TTO TCA VIR BLZ CRI SLV GTM HND MEX NIC PAN",
    "SA": "ARG BOL BRA CHL COL ECU FLK GUF GUY PRY PER SUR URY VEN",
    "OC": "AUS NZL FJI NCL PNG SLB VUT GUM KIR MHL FSM NRU MNP PLW ASM COK PYF NIU WSM TKL TON "
          "TUV WLF",
}
CONTINENTE = {iso: c for c, isos in CONTINENTES.items() for iso in isos.split()}
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"


def leer_xlsx(crudo, hoja):
    """Lector mínimo de xlsx: devuelve filas como {columna: valor}."""
    z = zipfile.ZipFile(io.BytesIO(crudo))
    textos = ["".join(t.text or "" for t in si.iter(NS + "t"))
              for si in ElementTree.parse(z.open("xl/sharedStrings.xml")).getroot()]
    rels = {r.get("Id"): r.get("Target")
            for r in ElementTree.parse(z.open("xl/_rels/workbook.xml.rels")).getroot()}
    ruta = None
    for s in ElementTree.parse(z.open("xl/workbook.xml")).getroot().iter(NS + "sheet"):
        if s.get("name").lower() == hoja:
            ruta = rels[s.get("{http://schemas.openxmlformats.org/officeDocument/2006/"
                              "relationships}id")]
    exigir(ruta, "el Excel de la ONU ya no tiene la hoja «%s»" % hoja)
    ruta = ruta.lstrip("/")
    if not ruta.startswith("xl/"):
        ruta = "xl/" + ruta
    for _, el in ElementTree.iterparse(z.open(ruta)):
        if el.tag != NS + "row":
            continue
        fila = {}
        for c in el.iter(NS + "c"):
            v = c.find(NS + "v")
            if v is not None and v.text is not None:
                col = re.match("[A-Z]+", c.get("r")).group()
                fila[col] = textos[int(v.text)] if c.get("t") == "s" else v.text
        el.clear()
        if fila:
            yield fila


def hacer_onu():
    anio = min(HOY.year, 2050)
    columnas, filas, sin_continente = None, [], set()
    for fila in leer_xlsx(bajar(URL_ONU), "data"):
        if columnas is None:
            inversa = {v: k for k, v in fila.items()}
            if "City_Name" in inversa:
                columnas = inversa
                exigir(str(anio) in columnas, "la ONU no publica el año %d" % anio)
            continue
        dato = lambda campo: fila.get(columnas[campo])
        if not dato("City_Name") or not dato(str(anio)):
            continue
        iso3 = dato("ISO3_Code")
        if iso3 not in CONTINENTE:
            sin_continente.add("%s %s" % (iso3, dato("Location")))
            continue
        antes = dato(str(anio - 25))
        filas.append([int(float(dato("City_Code"))), dato("City_Name").strip(), dato("ISO2_Code"),
                      CONTINENTE[iso3], int(round(float(dato(str(anio))) * 1000)),
                      int(round(float(antes) * 1000)) if antes else None,
                      1 if dato("Capital") not in (None, "0") else 0])
    exigir(columnas, "no se encuentra la cabecera del Excel de la ONU")
    exigir(not sin_continente, "países sin continente asignado: %s" % sorted(sin_continente))
    filas.sort(key=lambda f: (-f[4], f[1]))
    exigir(9000 <= len(filas) <= 20000, "número de ciudades absurdo: %d" % len(filas))
    exigir(25e6 <= filas[0][4] <= 70e6, "la mayor ciudad no es creíble: %s" % filas[0])
    exigir(len({f[3] for f in filas}) == 6, "faltan continentes")
    exigir({"JP", "ID", "BD", "IN", "CN"} <= {f[2] for f in filas[:20]},
           "faltan países esperables entre las 20 mayores")
    exigir(sum(f[4] for f in filas) > 3e9, "la suma de ciudades es demasiado baja")
    guardar("ciudades.json", {"anio": anio, "edicion": "World Urbanization Prospects 2025",
                              "campos": ["id", "nombre", "iso2", "continente", "pob",
                                         "pob_hace_25", "capital"],
                              "filas": filas}, "filas")
    return "%d ciudades, año %d, primera: %s (%d)" % (len(filas), anio, filas[0][1], filas[0][4])


# ---------------------------------------------------------------- IGN

A, F = 6378137.0, 1 / 298.257222101          # elipsoide GRS80
E2 = F * (2 - F)
E = math.sqrt(E2)


def _q(s):
    return (1 - E2) * (s / (1 - E2 * s * s) - math.log((1 - E * s) / (1 + E * s)) / (2 * E))


def _anillo(r):
    """Área de un anillo en una proyección cilíndrica equivalente del elipsoide."""
    k = math.pi / 180
    p = [(A * x[0] * k, A * _q(math.sin(x[1] * k)) / 2) for x in r]
    x0, y0 = p[0]
    return abs(sum((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
                   for (x1, y1), (x2, y2) in zip(p, p[1:]))) / 2


def area_km2(g):
    partes = g["coordinates"] if g["type"] == "MultiPolygon" else [g["coordinates"]]
    return sum(_anillo(p[0]) - sum(_anillo(h) for h in p[1:]) for p in partes) / 1e6


def _pagina_ign(salto):
    q = urllib.parse.urlencode({"f": "json", "limit": 100, "offset": salto,
                                "nationallevelname": "Municipio"})
    d = json.loads(bajar(URL_IGN + "?" + q).decode("utf-8"))
    return [(f["id"], f["properties"]["nationalcode"][-5:], area_km2(f["geometry"]))
            for f in d["features"] if f.get("geometry")]


def hacer_ign(crudo=None):
    if crudo is None:
        q = urllib.parse.urlencode({"f": "json", "limit": 1, "skipGeometry": "true",
                                    "nationallevelname": "Municipio"})
        n = json.loads(bajar(URL_IGN + "?" + q).decode("utf-8"))["numberMatched"]
        exigir(8000 <= n <= 8600, "número de recintos del IGN absurdo: %d" % n)
        with concurrent.futures.ThreadPoolExecutor(3) as grupo:
            crudo = [x for p in grupo.map(_pagina_ign, range(0, n, 100)) for x in p]
    unicos = {i: (cod, a) for i, cod, a in crudo}
    areas = {}
    for cod, a in unicos.values():
        areas[cod] = areas.get(cod, 0) + a
    municipios = leer("municipios.json")
    codigos = [f[0] for f in municipios["filas"]]
    faltan = [c for c in codigos if c not in areas]
    total = sum(areas[c] for c in codigos if c in areas)
    exigir(len(faltan) <= 15, "faltan superficies de %d municipios: %s" % (len(faltan), faltan[:9]))
    exigir(495000 <= total <= 507500, "superficie total absurda: %.0f km²" % total)
    exigir(1740 < areas["10037"] < 1760, "la superficie de Cáceres no cuadra")
    exigir(600 < areas["28079"] < 610, "la superficie de Madrid no cuadra")
    exigir(min(areas[c] for c in codigos if c in areas) > 0.005, "hay superficies casi nulas")
    guardar("superficies.json", {"fecha": HOY.isoformat(), "total": round(total, 1),
                                 "faltan": faltan,
                                 "km2": {c: round(areas[c], 3 if areas[c] < 10 else 2)
                                         for c in codigos if c in areas}})
    return "%d superficies, %.0f km² en total, faltan %d" % (len(codigos) - len(faltan), total,
                                                            len(faltan))


# ---------------------------------------------------------------- Microestados

def banco_mundial(indicador, isos):
    r = json.loads(bajar(URL_BM % (";".join(isos), indicador)).decode("utf-8"))
    exigir(len(r) == 2 and r[1], "el Banco Mundial no devolvió %s" % indicador)
    return {x["countryiso3code"]: (x["value"], int(x["date"])) for x in r[1]}


def hacer_microestados():
    base = leer("microestados-base.json")["paises"]
    isos = [p["iso3"] for p in base if p["iso3"] != "VAT"]
    pob = banco_mundial("SP.POP.TOTL", isos)
    sup = banco_mundial("AG.SRF.TOTL.K2", isos)
    consulta = ("SELECT ?p ?t WHERE { wd:Q237 p:P1082 ?s . ?s ps:P1082 ?p ; pq:P585 ?t . "
                "MINUS { ?s wikibase:rank wikibase:DeprecatedRank } } ORDER BY DESC(?t) LIMIT 1")
    w = json.loads(bajar(URL_WIKIDATA + "?" + urllib.parse.urlencode(
        {"format": "json", "query": consulta})).decode("utf-8"))["results"]["bindings"]
    exigir(w, "Wikidata no devolvió la población del Vaticano")
    pob["VAT"] = (float(w[0]["p"]["value"]), int(w[0]["t"]["value"][:4]))

    antes = {p["iso3"]: p for p in (leer("microestados.json") or {"paises": []})["paises"]}
    salida = []
    for p in base:
        iso = p["iso3"]
        exigir(iso in pob, "falta la población de %s" % p["nombre"])
        habitantes, anio = int(pob[iso][0]), pob[iso][1]
        minimo, maximo = (300, 2000) if iso == "VAT" else (5000, 8e6)
        exigir(minimo <= habitantes <= maximo, "%s: población absurda (%d)" % (p["nombre"], habitantes))
        exigir(anio >= HOY.year - 6, "%s: dato demasiado antiguo (%d)" % (p["nombre"], anio))
        if iso in antes and iso != "VAT":
            exigir(abs(habitantes / antes[iso]["pob"] - 1) < 0.2,
                   "%s: la población cambia más de un 20 %%" % p["nombre"])
        # La superficie del Banco Mundial solo se usa si se parece a la de referencia:
        # la de Mónaco, por ejemplo, viene mal (74,9 km² en lugar de unos 2).
        km2, fuente = p["km2"], "Wikidata"
        if iso in sup and sup[iso][0] and abs(sup[iso][0] / km2 - 1) < 0.08 and km2 > 30:
            km2, fuente = sup[iso][0], "Banco Mundial"
        salida.append(dict(p, pob=habitantes, anio=anio, km2=km2, fuente_km2=fuente,
                           fuente_pob="Wikidata" if iso == "VAT" else "Banco Mundial"))
    exigir(len(salida) == len(base) and len(salida) >= 20, "faltan microestados")
    guardar("microestados.json", {"paises": salida}, "paises")
    return "%d microestados" % len(salida)


# ---------------------------------------------------------------- principal

FUENTES = [("ine", hacer_ine), ("onu", hacer_onu), ("ign", hacer_ign),
           ("microestados", hacer_microestados)]


def toca_ign():
    s = leer("superficies.json")
    if not s:
        return True
    edad = (HOY - datetime.date.fromisoformat(s["fecha"])).days
    nuevos = {f[0] for f in leer("municipios.json")["filas"]} - set(s["km2"]) - set(s["faltan"])
    return edad >= DIAS_SUPERFICIES or bool(nuevos)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--solo", default="")
    ap.add_argument("--superficies", action="store_true")
    ap.add_argument("--estado", action="store_true")
    op = ap.parse_args()
    estado = leer("estado.json") or {"fuentes": {}}
    if op.estado:
        malas = {k: v["error"] for k, v in estado["fuentes"].items() if v.get("error")}
        for k, v in malas.items():
            print("::error::Fuente «%s»: %s" % (k, v))
        sys.exit(1 if malas else 0)

    solo = [x for x in op.solo.split(",") if x]
    for nombre, funcion in FUENTES:
        if solo and nombre not in solo:
            continue
        if nombre == "ign" and not solo and not op.superficies and not toca_ign():
            print("ign: superficies recientes, no toca recalcular")
            continue
        ficha = estado["fuentes"].setdefault(nombre, {})
        try:
            print("%s: %s" % (nombre, funcion()), flush=True)
            ficha["ok"] = HOY.isoformat()
            ficha["error"] = None
        except Exception as e:
            ficha["error"] = "%s (%s)" % (e, HOY.isoformat())
            print("%s: ERROR, se conservan los datos anteriores: %s" % (nombre, e), flush=True)
    estado["comprobado"] = HOY.isoformat()
    guardar("estado.json", estado)


if __name__ == "__main__":
    main()
