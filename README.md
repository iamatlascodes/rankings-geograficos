# Rankings geográficos

Web estática en español: ciudades más pobladas del mundo y de cada continente, municipios de España por población y superficie, idiomas por ciudad y microestados.

https://iamatlascodes.github.io/rankings-geograficos/

## Actualización

`.github/workflows/actualizar.yml` se ejecuta el día 6 de cada mes. También se puede lanzar a mano en **Actions → Actualizar datos → Run workflow**. Ejecuta `scripts/actualizar.py`, que descarga, comprueba y escribe `datos/*.json`. Si una fuente falla, se conservan sus datos anteriores y la ejecución termina en rojo.

GitHub desactiva las tareas programadas de repositorios públicos tras 60 días sin actividad. La anotación mensual de `datos/estado.json` sirve de actividad. Si se desactivara, se reactiva en la pestaña Actions.

Los idiomas (`scripts/idiomas.py`, `datos/idiomas-fijos.json`) y la lista de microestados (`datos/microestados-base.json`) se revisan a mano.

## Fuentes y licencias de los datos

| Datos | Fuente | Licencia |
|---|---|---|
| Población municipal | INE, tabla 29005 | CC BY 4.0 |
| Superficies | Cálculo propio con límites de ign.es | CC BY 4.0 |
| Ciudades del mundo | ONU, World Urbanization Prospects 2025 | CC BY 3.0 IGO |
| Microestados | Banco Mundial; Wikidata | CC BY 4.0; CC0 |
| Idiomas, Reino Unido | ONS, censo de 2021, vía Nomis | Open Government Licence v3.0 |
| Idiomas, Canadá | Statistics Canada, censo de 2021 | Statistics Canada Open Licence |
| Idiomas, Estados Unidos | Oficina del Censo y ciudad de Nueva York | Datos públicos |

Para probarla en local: `python3 -m http.server 8767` y abrir http://localhost:8767.
