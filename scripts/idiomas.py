#!/usr/bin/env python3
"""Regenera datos/idiomas.json a partir de los censos.

No forma parte de la actualización automática: los censos salen cada 5 o 10 años
y cada uno pregunta algo distinto, así que un cambio de edición pide revisión humana.
"""
import csv
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from actualizar import DATOS, HOY, exigir, guardar  # noqa: E402
import urllib.request  # noqa: E402

REINO_UNIDO = [("E12000007", "Londres"), ("E08000025", "Birmingham"), ("E08000003", "Mánchester"),
               ("E08000035", "Leeds"), ("E06000016", "Leicester")]
CANADA = [("2021A00053520005", "Toronto"), ("2021A00052466023", "Montreal"),
          ("2021A00054806016", "Calgary"), ("2021A00053506008", "Ottawa"),
          ("2021A00054811061", "Edmonton"), ("2021A00054611040", "Winnipeg"),
          ("2021A00055915022", "Vancouver")]
URL_NOMIS = ("https://www.nomisweb.co.uk/api/v01/dataset/NM_2043_1.data.csv?geography=%s"
             "&measures=20100&select=geography_code,c2021_mlang_94,c2021_mlang_94_name,obs_value")
URL_CA = "https://api.statcan.gc.ca/census-recensement/profile/sdmx/rest/"
AQUI = os.path.dirname(os.path.abspath(__file__))
sin_traducir = set()


def bajar(url, tipo=None):
    r = urllib.request.Request(url, headers={"Accept": tipo} if tipo else {})
    return urllib.request.urlopen(r, timeout=90).read().decode("utf-8-sig")


with open(os.path.join(AQUI, "idiomas-es.json"), encoding="utf-8") as f:
    ES = json.load(f)


def es(n):
    if n not in ES:
        sin_traducir.add(n)
    return ES.get(n, n)


def residual(n):
    """Categorías que agrupan varias lenguas o no concretan cuál es."""
    return bool(re.search(r"n\.i\.e|n\.o\.s|languages|^Any |^All other|language$|system$"
                          r"|\(non EU\)|Not otherwise", n)) and "Sign Language" not in n


def reino_unido():
    filas = list(csv.DictReader(bajar(URL_NOMIS % ",".join(c for c, _ in REINO_UNIDO)).splitlines()))
    for cod, nombre in REINO_UNIDO:
        lenguas, total, n = [], 0, 0
        for f in filas:
            if f["GEOGRAPHY_CODE"] != cod:
                continue
            clave, valor = int(f["C2021_MLANG_94"]), int(f["OBS_VALUE"])
            if clave == 0:
                total = valor
            if clave == 0 or clave > 1000 or valor == 0:   # total y subtotales
                continue
            crudo = f["C2021_MLANG_94_NAME"]
            corto = crudo if crudo.startswith("English") else crudo.split(": ")[-1]
            n += not residual(corto)
            lenguas.append([es(corto), valor])
        exigir(abs(sum(v for _, v in lenguas) / total - 1) < 0.001, nombre + ": no suma el total")
        yield {"id": cod, "ciudad": nombre, "pais": "GB", "grupo": "uk", "base": total,
               "categorias": n, "lenguas": sorted(lenguas, key=lambda x: -x[1])}


def canada():
    xml = bajar(URL_CA + "codelist/STC_CP/CL_CHARACTERISTIC")
    nombres, padres = {}, set()
    for k, b in re.findall(r'<structure:Code id="(\d+)">(.*?)</structure:Code>', xml, re.S):
        nombres[int(k)] = re.search(r'Name xml:lang="en">([^<]*)', b).group(1)
        p = re.search(r'<Ref id="(\d+)"', b)
        if p:
            padres.add(int(p.group(1)))
    exigir(nombres.get(1064, "").startswith("Total - Knowledge of languages"),
           "Canadá ha cambiado la numeración de su perfil censal")
    hojas = [k for k in nombres if 1064 < k < 1376 and k not in padres
             and nombres[k] != "Balto-Slavic languages"]
    for cod, nombre in CANADA:
        d = {int(f["CHARACTERISTIC"]): float(f["OBS_VALUE"] or 0) for f in csv.DictReader(
            bajar(URL_CA + "data/STC_CP,DF_CSD/A5.%s.1..1" % cod,
                  "application/vnd.sdmx.data+csv").splitlines())}
        con = [(nombres[k], int(d.get(k, 0))) for k in hojas if d.get(k, 0) > 0]
        yield {"id": cod, "ciudad": nombre, "pais": "CA", "grupo": "ca", "base": int(d[1064]),
               "categorias": sum(not residual(n) for n, _ in con),
               "maximo": sum(not residual(nombres[k]) for k in hojas),
               "lenguas": sorted(([es(n), v] for n, v in con), key=lambda x: -x[1])}


def main():
    with open(os.path.join(DATOS, "idiomas-fijos.json"), encoding="utf-8") as f:
        fijos = json.load(f)
    ciudades = fijos["ciudades"] + list(canada()) + list(reino_unido())
    exigir(len(ciudades) == 15, "faltan ciudades")
    if sin_traducir:
        print("Sin traducir:", sorted(sin_traducir))
    guardar("idiomas.json", {"fecha": HOY.isoformat(), "grupos": fijos["grupos"],
                             "estimaciones": fijos["estimaciones"], "eeuu": fijos["eeuu"],
                             "ciudades": ciudades}, "ciudades")
    for c in ciudades:
        print(c["ciudad"], c["categorias"], c.get("maximo"), c["base"], c["lenguas"][:3])


if __name__ == "__main__":
    main()
