"use strict";
(function () {
  const PROV = ("01|Araba/Álava|16;02|Albacete|08;03|Alicante/Alacant|10;04|Almería|01;05|Ávila|07;06|Badajoz|11;" +
    "07|Illes Balears|04;08|Barcelona|09;09|Burgos|07;10|Cáceres|11;11|Cádiz|01;12|Castellón/Castelló|10;13|Ciudad Real|08;" +
    "14|Córdoba|01;15|A Coruña|12;16|Cuenca|08;17|Girona|09;18|Granada|01;19|Guadalajara|08;20|Gipuzkoa|16;21|Huelva|01;" +
    "22|Huesca|02;23|Jaén|01;24|León|07;25|Lleida|09;26|La Rioja|17;27|Lugo|12;28|Madrid|13;29|Málaga|01;30|Murcia|14;" +
    "31|Navarra|15;32|Ourense|12;33|Asturias|03;34|Palencia|07;35|Las Palmas|05;36|Pontevedra|12;37|Salamanca|07;" +
    "38|Santa Cruz de Tenerife|05;39|Cantabria|06;40|Segovia|07;41|Sevilla|01;42|Soria|07;43|Tarragona|09;44|Teruel|02;" +
    "45|Toledo|08;46|Valencia/València|10;47|Valladolid|07;48|Bizkaia|16;49|Zamora|07;50|Zaragoza|02;51|Ceuta|18;52|Melilla|19")
    .split(";").reduce((o, x) => { const [c, n, a] = x.split("|"); o[c] = { n, a }; return o; }, {});
  const CCAA = { "01": "Andalucía", "02": "Aragón", "03": "Principado de Asturias", "04": "Illes Balears", "05": "Canarias",
    "06": "Cantabria", "07": "Castilla y León", "08": "Castilla-La Mancha", "09": "Cataluña", "10": "Comunitat Valenciana",
    "11": "Extremadura", "12": "Galicia", "13": "Comunidad de Madrid", "14": "Región de Murcia", "15": "Comunidad Foral de Navarra",
    "16": "País Vasco", "17": "La Rioja", "18": "Ceuta", "19": "Melilla" };
  const CONT = { EU: "Europa", AS: "Asia", AF: "África", NA: "América del Norte, Central y Caribe", SA: "América del Sur", OC: "Oceanía" };
  const PASO = 100;

  const $ = (s, r = document) => r.querySelector(s);
  const main = $("main");
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const llano = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const num = (v, d = 0) => v == null ? "–" : v.toLocaleString("es-ES", { maximumFractionDigits: d, useGrouping: "always" });
  const km = v => v == null ? "–" : num(v, v < 1 ? 3 : v < 100 ? 1 : 0);
  const dens = v => v == null ? "–" : num(v, v < 10 ? 1 : 0);
  const pct = v => v == null || !isFinite(v) ? "–" : (v > 0 ? "+" : v < 0 ? "−" : "") + num(Math.abs(v), 1) + " %";
  const clasePct = v => v > 0 ? "sube" : v < 0 ? "baja" : "";
  const fecha = s => { const [a, m, d] = s.split("-").map(Number); return new Date(a, m - 1, d).toLocaleDateString("es-ES", { day: "numeric", month: "long", year: "numeric" }); };
  const paises = new Intl.DisplayNames(["es"], { type: "region" });
  const pais = c => { if (c === "CI") return "Costa de Marfil"; try { return paises.of(c); } catch (e) { return c; } };
  const enlace = (u, t) => `<a href="${esc(u)}" rel="noopener">${esc(t)}</a>`;

  const cache = {};
  const cargar = n => cache[n] || (cache[n] = fetch("datos/" + n + ".json", { cache: "no-cache" }).then(r => {
    if (!r.ok) throw new Error(n + ": " + r.status);
    return r.json();
  }).catch(e => { delete cache[n]; throw e; }));

  /* ---------- estado en la dirección: #seccion?clave=valor ---------- */
  function leerRuta() {
    const [s, q] = location.hash.slice(1).split("?");
    return { sec: VISTAS[s] ? s : "mundo", par: Object.fromEntries(new URLSearchParams(q || "")) };
  }
  function anotar(sec, par, defecto) {
    const q = new URLSearchParams();
    for (const k in par) if (par[k] && par[k] !== defecto[k]) q.set(k, par[k]);
    history.replaceState(null, "", "#" + sec + (q.toString() ? "?" + q : ""));
  }

  /* ---------- piezas ---------- */
  const opcion = (v, t, sel) => `<option value="${esc(v)}"${v === sel ? " selected" : ""}>${esc(t)}</option>`;
  const campo = (id, rotulo, ops) => `<label class="campo">${rotulo}<select id="${id}">${ops}</select></label>`;
  const buscador = (id, rotulo, v) => `<label class="campo ancha">${rotulo}<input type="search" id="${id}" value="${esc(v || "")}" autocomplete="off" spellcheck="false"></label>`;
  const botones = (id, rotulo, ops, sel) => `<fieldset class="opciones" id="${id}"><legend>${rotulo}</legend>` +
    ops.map(([v, t]) => `<button type="button" data-v="${v}" aria-pressed="${v === sel}">${t}</button>`).join("") + "</fieldset>";
  function alPulsar(id, f) {
    $("#" + id).addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      for (const x of $("#" + id).querySelectorAll("button")) x.setAttribute("aria-pressed", x === b);
      f(b.dataset.v);
    });
  }
  const barra = (v, max) => `<span class="b" style="width:${max ? Math.max(0.5, 100 * v / max).toFixed(1) : 0}%"></span>`;

  /* Tabla larga: pinta de 100 en 100 */
  function lista(caja, cabecera, filas, pintar) {
    if (!filas.length) { caja.innerHTML = '<div class="tabla"><p class="vacio">Nada coincide con esos filtros. Prueba a quitar alguno o a escribir solo una parte del nombre.</p></div>'; return; }
    let n = PASO;
    caja.innerHTML = `<div class="tabla"><table><thead>${cabecera}</thead><tbody></tbody></table></div>`;
    const cuerpo = $("tbody", caja);
    const poner = (a, b) => cuerpo.insertAdjacentHTML("beforeend", filas.slice(a, b).map(pintar).join(""));
    poner(0, n);
    if (filas.length > n) {
      const mas = document.createElement("button");
      mas.type = "button"; mas.className = "mas";
      const texto = () => { mas.textContent = `Ver ${Math.min(PASO, filas.length - n)} más (quedan ${num(filas.length - n)})`; };
      texto();
      mas.onclick = () => { poner(n, n + PASO); n += PASO; if (n >= filas.length) mas.remove(); else texto(); };
      caja.append(mas);
    }
  }

  /* ---------- Mundo ---------- */
  async function mundo(par) {
    const [d, es] = await Promise.all([cargar("ciudades"), cargar("nombres-es")]);
    const C = d.filas.map(([id, o, iso, cont, pob, antes, cap]) => {
      const nombre = es[o] || o;
      return { nombre, original: nombre === o ? "" : o, iso, cont, pob, antes, cap, busca: llano(nombre + " " + o + " " + pais(iso)) };
    });
    const defecto = { cont: "", pais: "", cap: "", q: "" };
    const st = { ...defecto, ...par };
    return {
      html: `<h1>Las ciudades más pobladas del mundo</h1>
        <p class="entrada">${num(C.length)} ciudades de 50.000 habitantes o más, medidas todas con el mismo criterio: la mancha urbana continua, sin mirar los límites municipales. Estimación de la ONU para ${d.anio}.</p>
        <div class="filtros">
          ${campo("f-cont", "Continente", opcion("", "Todo el mundo", st.cont) + Object.entries(CONT).map(([k, v]) => opcion(k, v, st.cont)).join(""))}
          ${campo("f-pais", "País", "")}
          ${buscador("f-q", "Buscar ciudad", st.q)}
          <label class="marcar"><input type="checkbox" id="f-cap"${st.cap ? " checked" : ""}> Solo capitales</label>
        </div>
        <p class="resumen" id="res" aria-live="polite"></p><div id="lista"></div>
        <p class="fuente">Fuente: ${enlace("https://population.un.org/wup/", "ONU, " + d.edicion)}, licencia CC BY 3.0 IGO. Año ${d.anio}: es una proyección, no un recuento. Continentes y capitales según la ONU (Rusia cuenta en Europa; Turquía, con Estambul, en Asia).</p>
        <div class="ojo"><p><strong>¿No te cuadra alguna cifra?</strong> Depende de qué se llame «ciudad». Aquí Madrid pasa de 5 millones porque incluye los municipios pegados; en ${enlace("#espana", "España")} verás su término municipal, 3,5 millones. Y Tokio tenía 37 millones en la edición de 2018 de la propia ONU, que la medía como área metropolitana.</p></div>`,
      activar() {
        const paisesDe = () => {
          const s = [...new Set(C.filter(c => !st.cont || c.cont === st.cont).map(c => c.iso))].sort((a, b) => pais(a).localeCompare(pais(b), "es"));
          if (st.pais && !s.includes(st.pais)) st.pais = "";
          $("#f-pais").innerHTML = opcion("", "Todos los países", st.pais) + s.map(i => opcion(i, pais(i), st.pais)).join("");
        };
        const pintar = () => {
          let L = C.filter(c => (!st.cont || c.cont === st.cont) && (!st.pais || c.iso === st.pais) && (!st.cap || c.cap));
          L.forEach((c, i) => { c.pos = i + 1; });
          const max = L.length ? L[0].pob : 0, donde = st.pais ? pais(st.pais) : st.cont ? CONT[st.cont] : "todo el mundo";
          const q = llano(st.q.trim());
          if (q) L = L.filter(c => c.busca.includes(q));
          $("#res").textContent = `${num(L.length)} ${L.length === 1 ? "ciudad" : "ciudades"} · ${donde}` + (q ? " · conservan su puesto en la lista completa" : "");
          lista($("#lista"), `<tr><th class="pos">N.º</th><th>Ciudad</th><th class="n">Población ${d.anio}</th><th class="n solo-ancho">Desde ${d.anio - 25}</th></tr>`, L, c => {
            const v = c.antes ? 100 * (c.pob / c.antes - 1) : null;
            return `<tr><td class="pos">${num(c.pos)}</td><td class="nom">${esc(c.nombre)}<span class="sub">${esc(pais(c.iso))}${c.original ? " · " + esc(c.original) : ""}</span>${barra(c.pob, max)}</td><td class="n fuerte">${num(c.pob)}</td><td class="n solo-ancho ${clasePct(v)}">${pct(v)}</td></tr>`;
          });
          anotar("mundo", st, defecto);
        };
        $("#f-cont").onchange = e => { st.cont = e.target.value; paisesDe(); pintar(); };
        $("#f-pais").onchange = e => { st.pais = e.target.value; pintar(); };
        $("#f-cap").onchange = e => { st.cap = e.target.checked ? "1" : ""; pintar(); };
        $("#f-q").oninput = e => { st.q = e.target.value; pintar(); };
        paisesDe(); pintar();
      }
    };
  }

  /* ---------- España ---------- */
  const ORDEN = {
    pobmas: ["Más habitantes", "pob", -1], pobmenos: ["Menos habitantes", "pob", 1],
    supmas: ["Más superficie", "km2", -1], supmenos: ["Menos superficie", "km2", 1],
    denmas: ["Más densidad", "den", -1], denmenos: ["Menos densidad", "den", 1]
  };
  async function espana(par) {
    const [d, s] = await Promise.all([cargar("municipios"), cargar("superficies")]);
    const hacer = (nombre, sub, prov, ca, pob, antes, km2) => ({ nombre, sub, prov, ca, pob, antes, km2, den: km2 ? pob / km2 : null, busca: llano(nombre) });
    const M = d.filas.map(([c, n, p, a]) => { const pr = PROV[c.slice(0, 2)]; return hacer(n, pr.n, c.slice(0, 2), pr.a, p, a, s.km2[c] ?? null); });
    const juntar = (clave, f) => {
      const g = {};
      for (const m of M) {
        const x = g[m[clave]] || (g[m[clave]] = { pob: 0, antes: 0, km2: 0, n: 0 });
        x.pob += m.pob; x.antes += m.antes || 0; x.km2 += m.km2 || 0; x.n++;
      }
      return Object.entries(g).map(([k, x]) => f(k, x));
    };
    const muns = n => n === 1 ? "1 municipio" : num(n) + " municipios";
    const P = juntar("prov", (k, x) => hacer(PROV[k].n, CCAA[PROV[k].a] + " · " + muns(x.n), k, PROV[k].a, x.pob, x.antes, x.km2));
    const A = juntar("ca", (k, x) => hacer(CCAA[k], muns(x.n), "", k, x.pob, x.antes, x.km2));
    const defecto = { nivel: "mun", orden: "pobmas", ca: "", prov: "", q: "" };
    const st = { ...defecto, ...par };
    if (!ORDEN[st.orden]) st.orden = "pobmas";
    if (!["mun", "prov", "ca"].includes(st.nivel)) st.nivel = "mun";
    const NOM = { mun: ["municipio", "municipios"], prov: ["provincia", "provincias"], ca: ["comunidad o ciudad autónoma", "comunidades y ciudades autónomas"] };
    return {
      html: `<h1>Los municipios de España, del mayor al menor</h1>
        <p class="entrada">Los ${num(M.length)} municipios, por habitantes o por superficie. «Grande» puede querer decir dos cosas distintas: Madrid es el más poblado, pero Cáceres es el más extenso.</p>
        ${botones("f-orden", "Ordenar por", Object.entries(ORDEN).map(([k, v]) => [k, v[0]]), st.orden)}
        ${botones("f-nivel", "Comparar", [["mun", "Municipios"], ["prov", "Provincias"], ["ca", "Comunidades"]], st.nivel)}
        <div class="filtros">
          ${campo("f-ca", "Comunidad autónoma", opcion("", "Toda España", st.ca) + Object.entries(CCAA).sort((a, b) => a[1].localeCompare(b[1], "es")).map(([k, v]) => opcion(k, v, st.ca)).join(""))}
          ${campo("f-prov", "Provincia", "")}
          ${buscador("f-q", "Buscar por nombre", st.q)}
        </div>
        <p class="resumen" id="res" aria-live="polite"></p><div id="lista"></div>
        <p class="fuente">Población: ${enlace("https://www.ine.es/jaxiT3/Tabla.htm?t=29005", "INE, cifras oficiales de población de los municipios")}, ${d.fecha}, licencia CC BY 4.0. Variación respecto a un año antes. Superficie: cálculo propio a partir de los límites municipales de «Unidades administrativas», CC BY 4.0 ${enlace("https://www.ign.es", "ign.es")}, ${fecha(s.fecha)}; puede diferir algo de la publicada en otras listas.</p>
        <div class="ojo"><p><strong>Municipio no es lo mismo que ciudad.</strong> La cifra es la del término municipal completo, con sus pueblos y su campo. Las áreas urbanas que juntan varios municipios, como Madrid o Barcelona con su entorno, están en ${enlace("#mundo?pais=ES", "Mundo, filtrado por España")}.</p></div>`,
      activar() {
        const provDe = () => {
          const l = Object.entries(PROV).filter(([, p]) => !st.ca || p.a === st.ca).sort((a, b) => a[1].n.localeCompare(b[1].n, "es"));
          if (st.prov && !l.some(([k]) => k === st.prov)) st.prov = "";
          $("#f-prov").innerHTML = opcion("", "Todas las provincias", st.prov) + l.map(([k, p]) => opcion(k, p.n, st.prov)).join("");
        };
        const pintar = () => {
          $("#f-ca").disabled = st.nivel === "ca";
          $("#f-prov").disabled = st.nivel !== "mun";
          const [, clave, signo] = ORDEN[st.orden];
          const conCA = st.nivel !== "ca" && st.ca, conProv = st.nivel === "mun" && st.prov;
          let L = { mun: M, prov: P, ca: A }[st.nivel].filter(m => (!conCA || m.ca === st.ca) && (!conProv || m.prov === st.prov) && m[clave] != null);
          L.sort((a, b) => signo * (a[clave] - b[clave]) || a.nombre.localeCompare(b.nombre, "es"));
          L.forEach((m, i) => { m.pos = i && L[i - 1][clave] === m[clave] ? L[i - 1].pos : i + 1; });
          const max = L.reduce((a, m) => Math.max(a, m[clave]), 0), total = L.reduce((a, m) => a + m.pob, 0);
          const donde = conProv ? PROV[st.prov].n : conCA ? CCAA[st.ca] : "España";
          const q = llano(st.q.trim());
          if (q) L = L.filter(m => m.busca.includes(q));
          $("#res").textContent = `${ORDEN[st.orden][0]} · ${donde} · ${num(L.length)} ${NOM[st.nivel][L.length === 1 ? 0 : 1]}` + (q ? " · conservan su puesto en la lista completa" : ` · ${num(total)} habitantes`);
          const col = [["pob", "Habitantes", m => num(m.pob)], ["km2", "km²", m => km(m.km2)], ["den", "Hab. por km²", m => dens(m.den)]];
          const otras = col.filter(c => c[0] !== clave), esta = col.find(c => c[0] === clave);
          const unidad = { pob: " hab.", km2: " km²", den: " hab./km²" };
          lista($("#lista"), `<tr><th class="pos">N.º</th><th>${NOM[st.nivel][0][0].toUpperCase() + NOM[st.nivel][0].slice(1)}</th><th class="n">${esta[1]}</th>${otras.map(c => `<th class="n solo-ancho">${c[1]}</th>`).join("")}<th class="n solo-ancho">En un año</th></tr>`, L, m => {
            const v = m.antes ? 100 * (m.pob / m.antes - 1) : null;
            return `<tr><td class="pos">${num(m.pos)}</td><td class="nom">${esc(m.nombre)}<span class="sub">${esc(m.sub)}</span><span class="sub solo-movil">${otras.map(c => c[2](m) + unidad[c[0]]).join(" · ")}</span>${barra(m[clave], max)}</td><td class="n fuerte">${esta[2](m)}</td>${otras.map(c => `<td class="n solo-ancho">${c[2](m)}</td>`).join("")}<td class="n solo-ancho ${clasePct(v)}">${pct(v)}</td></tr>`;
          });
          anotar("espana", st, defecto);
        };
        alPulsar("f-orden", v => { st.orden = v; pintar(); });
        alPulsar("f-nivel", v => { st.nivel = v; pintar(); });
        $("#f-ca").onchange = e => { st.ca = e.target.value; provDe(); pintar(); };
        $("#f-prov").onchange = e => { st.prov = e.target.value; pintar(); };
        $("#f-q").oninput = e => { st.q = e.target.value; pintar(); };
        provDe(); pintar();
      }
    };
  }

  /* ---------- Idiomas ---------- */
  async function idiomas(par) {
    const d = await cargar("idiomas");
    const defecto = { ciudad: "nyc", q: "" }, st = { ...defecto, ...par };
    if (!d.ciudades.some(c => c.id === st.ciudad)) st.ciudad = "nyc";
    const ca = d.ciudades.filter(c => c.grupo === "ca").sort((a, b) => b.categorias - a.categorias || b.base - a.base);
    const us = d.eeuu;
    let pos = 0;
    const puesto = (L, i, f) => (pos = i && f(L[i - 1]) === f(L[i]) ? pos : i + 1);
    return {
      html: `<h1>Las ciudades donde se hablan más idiomas</h1>
        <p class="entrada">Nueva York suele encabezar la lista, con más de 700 lenguas documentadas. Pero no existe un ranking mundial fiable: cada recuento usa su propio método, y de muchas ciudades muy multilingües no hay datos.</p>
        <div class="ojo"><p><strong>No compares cifras de tablas distintas.</strong> Un equipo de lingüistas que busca lenguas barrio a barrio encuentra muchas más que un censo con una lista cerrada. Nueva York sale con más de 700 en un recuento y con 192 en otro, y los dos son serios.</p></div>

        <h2>Qué idiomas y cuántos hablantes</h2>
        <div class="filtros">
          ${campo("f-ciudad", "Ciudad", d.ciudades.map(c => opcion(c.id, c.ciudad + ", " + pais(c.pais), st.ciudad)).join(""))}
          ${buscador("f-q", "Buscar idioma", st.q)}
        </div>
        <p class="resumen" id="res" aria-live="polite"></p><p id="mide"></p><div id="lista"></div><p class="fuente" id="fte"></p>

        <h2>Recuentos de investigadores</h2>
        <p>Cuentan todas las lenguas que logran documentar, aunque tengan pocos hablantes. Son aproximaciones y no se ordenan entre sí.</p>
        <ul class="estim">${d.estimaciones.map(e => `<li><b>${esc(e.ciudad)}</b><b>${esc(e.cifra)}</b><div>${esc(e.cuenta)}<span class="sub">${enlace(e.url, e.fuente)}, ${e.anio}</span></div></li>`).join("")}</ul>

        <h2>Estados Unidos: las 15 mayores áreas metropolitanas</h2>
        <p>Es el ranking más comparable, porque usa la misma encuesta en todas. Cuenta ${esc(us.mide)}.</p>
        <div class="tabla"><table><thead><tr><th class="pos">N.º</th><th>Área metropolitana</th><th class="n">Idiomas</th><th class="n solo-ancho">Habla otra lengua en casa</th><th class="solo-ancho">Ejemplo de lengua minoritaria</th></tr></thead><tbody>
        ${us.filas.map((f, i) => `<tr><td class="pos">${puesto(us.filas, i, x => x[1])}</td><td class="nom">${esc(f[0])}<span class="sub solo-movil">${f[2]} % habla otra lengua en casa · ${esc(f[3])}: ${num(f[4])}</span>${barra(f[1], us.filas[0][1])}</td><td class="n fuerte">${f[1]}</td><td class="n solo-ancho">${f[2]} %</td><td class="solo-ancho">${esc(f[3])}, ${num(f[4])} hablantes</td></tr>`).join("")}
        </tbody></table></div>
        <p class="fuente">Fuente: ${enlace(us.url, us.fuente)}, datos de ${us.anio}. El porcentaje es sobre la población de 5 años o más.</p>

        <h2>Canadá: siete grandes ciudades</h2>
        <p>Idiomas concretos con hablantes según el censo de 2021. El censo solo distingue ${ca[0].maximo} idiomas por su nombre, así que la diferencia real entre ciudades puede ser mayor.</p>
        <div class="tabla"><table><thead><tr><th class="pos">N.º</th><th>Ciudad</th><th class="n">Idiomas</th></tr></thead><tbody>
        ${ca.map((c, i) => `<tr><td class="pos">${puesto(ca, i, x => x.categorias)}</td><td class="nom">${esc(c.ciudad)}<span class="sub">${num(c.base)} habitantes en hogares</span>${barra(c.categorias, ca[0].maximo)}</td><td class="n fuerte">${c.categorias}</td></tr>`).join("")}
        </tbody></table></div>
        <p class="fuente">Fuente: ${enlace(d.grupos.ca.url, d.grupos.ca.fuente)}. Recuento propio: no se cuentan categorías que mezclan lenguas, como «otras lenguas eslavas».</p>

        <h2>¿Y las demás ciudades?</h2>
        <p>Faltan Dubái, Yakarta, Lagos, Port Moresby, París, Melbourne o Sídney, entre otras. No están porque no he encontrado, o no he podido comprobar, un recuento por ciudad con fuente clara. De Madrid no hay un número total de lenguas publicado que sea comparable.</p>`,
      activar() {
        const pintar = () => {
          const c = d.ciudades.find(x => x.id === st.ciudad), g = d.grupos[c.grupo];
          let L = c.lenguas.map(([n, v]) => ({ n, v, b: llano(n) }));
          L.forEach((x, i) => { x.pos = i + 1; });
          const max = L[0].v, q = llano(st.q.trim());
          if (q) L = L.filter(x => x.b.includes(q));
          $("#res").textContent = `${c.ciudad} · ${num(L.length)} ${L.length === 1 ? "categoría" : "categorías"} · ${g.anio}`;
          $("#mide").textContent = `La cifra son ${g.mide}. Población de referencia: ${num(c.base)}.`;
          $("#fte").innerHTML = `Fuente: ${enlace(c.url || g.url, g.fuente)}. ${esc(g.nota)}`;
          lista($("#lista"), `<tr><th class="pos">N.º</th><th>Idioma</th><th class="n">Personas</th><th class="n solo-ancho">% de la población</th></tr>`, L, x =>
            `<tr><td class="pos">${x.pos}</td><td class="nom">${esc(x.n)}${barra(x.v, max)}</td><td class="n fuerte">${num(x.v)}</td><td class="n solo-ancho">${100 * x.v / c.base < 0.1 ? "menos de 0,1" : num(100 * x.v / c.base, 1)} %</td></tr>`);
          anotar("idiomas", st, defecto);
        };
        $("#f-ciudad").onchange = e => { st.ciudad = e.target.value; pintar(); };
        $("#f-q").oninput = e => { st.q = e.target.value; pintar(); };
        pintar();
      }
    };
  }

  /* ---------- Microestados ---------- */
  async function microestados(par) {
    const d = await cargar("microestados");
    const E = d.paises.map(p => ({ ...p, den: p.pob / p.km2, busca: llano([p.nombre, p.capital, ...p.oficiales, ...p.otras].join(" ")) }));
    const defecto = { orden: "supmenos", cont: "", q: "" }, st = { ...defecto, ...par };
    if (!ORDEN[st.orden]) st.orden = "supmenos";
    const conts = Object.keys(CONT).filter(k => E.some(e => e.continente === k));
    return {
      html: `<h1>Microestados: los países más pequeños</h1>
        <p class="entrada">Los ${E.length} Estados soberanos de menos de 1.000 km². No hay una definición oficial de microestado; este es el límite que usa esta lista. Quedan fuera los territorios dependientes, como Gibraltar o Macao.</p>
        ${botones("f-orden", "Ordenar por", ["supmenos", "supmas", "pobmenos", "pobmas", "denmas"].map(k => [k, ORDEN[k][0]]), st.orden)}
        <div class="filtros">${campo("f-cont", "Continente", opcion("", "Todos", st.cont) + conts.map(k => opcion(k, CONT[k], st.cont)).join(""))}
          ${buscador("f-q", "Buscar país, capital o idioma", st.q)}</div>
        <p class="resumen" id="res" aria-live="polite"></p><div id="lista"></div>
        <p class="fuente">Población: ${enlace("https://data.worldbank.org/indicator/SP.POP.TOTL", "Banco Mundial")} (CC BY 4.0), estimación del año que figura en cada fila; la del Vaticano, de ${enlace("https://www.wikidata.org/wiki/Q237", "Wikidata")} (CC0), que cita al propio Estado. Superficie: Banco Mundial, salvo Vaticano, Mónaco, Nauru y Tuvalu, que vienen de Wikidata. Idiomas: Wikidata con revisión manual; la lista de «también se habla» no es completa.</p>`,
      activar() {
        const pintar = () => {
          const [, clave, signo] = ORDEN[st.orden];
          let L = E.filter(e => !st.cont || e.continente === st.cont).sort((a, b) => signo * (a[clave] - b[clave]));
          L.forEach((e, i) => { e.pos = i + 1; });
          const max = L.reduce((a, e) => Math.max(a, e[clave]), 0), q = llano(st.q.trim());
          if (q) L = L.filter(e => e.busca.includes(q));
          $("#res").textContent = `${ORDEN[st.orden][0]} · ${L.length} ${L.length === 1 ? "país" : "países"}`;
          const col = [["km2", "km²", e => km(e.km2)], ["pob", "Habitantes", e => num(e.pob)], ["den", "Hab. por km²", e => dens(e.den)]];
          const unidad = { pob: " hab.", km2: " km²", den: " hab./km²" };
          const esta = col.find(c => c[0] === clave), otras = col.filter(c => c !== esta);
          const lenguas = e => `Oficiales: ${esc(e.oficiales.join(", "))}` + (e.otras.length ? `. También se habla: ${esc(e.otras.join(", "))}` : "");
          lista($("#lista"), `<tr><th class="pos">N.º</th><th>País e idiomas</th><th class="n">${esta[1]}</th>${otras.map(c => `<th class="n solo-ancho">${c[1]}</th>`).join("")}<th class="n solo-ancho">Año de la población</th></tr>`, L, e =>
            `<tr><td class="pos">${e.pos}</td><td class="nom">${esc(e.nombre)}<span class="sub">Capital: ${esc(e.capital)}</span><span class="sub">${lenguas(e)}</span><span class="sub solo-movil">${otras.map(c => c[2](e) + unidad[c[0]]).join(" · ")} · población de ${e.anio}</span>${barra(e[clave], max)}</td><td class="n fuerte">${esta[2](e)}</td>${otras.map(c => `<td class="n solo-ancho">${c[2](e)}</td>`).join("")}<td class="n solo-ancho">${e.anio}</td></tr>`);
          anotar("microestados", st, defecto);
        };
        alPulsar("f-orden", v => { st.orden = v; pintar(); });
        $("#f-cont").onchange = e => { st.cont = e.target.value; pintar(); };
        $("#f-q").oninput = e => { st.q = e.target.value; pintar(); };
        pintar();
      }
    };
  }

  /* ---------- Fuentes ---------- */
  async function datos() {
    const [e, m, c, s, i] = await Promise.all(["estado", "municipios", "ciudades", "superficies", "idiomas"].map(cargar));
    const F = e.fuentes, ok = k => F[k] && F[k].ok ? fecha(F[k].ok) + (F[k].error ? '<span class="sub error">El último intento falló; se muestran los datos anteriores</span>' : "") : "–";
    const fila = (que, fuente, dato, desc, auto) => `<tr><td class="nom">${que}<span class="sub">${fuente}</span><span class="sub solo-movil">Datos: ${dato}. Descargado: ${desc}. ${auto}</span></td><td class="solo-ancho">${dato}</td><td class="solo-ancho">${desc}</td><td class="solo-ancho">${auto}</td></tr>`;
    return {
      html: `<h1>De dónde salen los datos y cómo se actualizan</h1>
        <p class="entrada">Última comprobación automática: <strong>${fecha(e.comprobado)}</strong>.</p>
        <div class="tabla"><table><thead><tr><th>Datos y fuente</th><th class="solo-ancho">Año de los datos</th><th class="solo-ancho">Descargado</th><th class="solo-ancho">Actualización</th></tr></thead><tbody>
        ${fila("Población de los municipios", enlace("https://www.ine.es/jaxiT3/Tabla.htm?t=29005", "INE") + ", CC BY 4.0", m.anio, ok("ine"), "Automática. El INE publica cifras nuevas cada diciembre")}
        ${fila("Superficie de los municipios", "CC BY 4.0 " + enlace("https://api-features.ign.es/collections/administrativeunit", "ign.es") + ", cálculo propio", s.fecha.slice(0, 4), fecha(s.fecha), "Automática, cada seis meses")}
        ${fila("Ciudades del mundo", enlace("https://population.un.org/wup/", "ONU, WUP 2025") + ", CC BY 3.0 IGO", c.anio, ok("onu"), "Automática dentro de esta edición: cada enero pasa al año siguiente de la proyección. Cuando la ONU saque otra edición habrá que cambiar la dirección a mano")}
        ${fila("Población de los microestados", enlace("https://data.worldbank.org/indicator/SP.POP.TOTL", "Banco Mundial") + ", CC BY 4.0, y " + enlace("https://www.wikidata.org/wiki/Q237", "Wikidata") + ", CC0", "El de cada fila", ok("microestados"), "Automática")}
        ${fila("Idiomas por ciudad", "Censos de Canadá (Statistics Canada Open Licence), Reino Unido (Open Government Licence v3.0) y EE. UU., INE (CC BY 4.0) y estudios citados", "2000 a 2025", fecha(i.fecha), "Manual. Los censos salen cada 5 o 10 años")}
        ${fila("Idiomas y lista de microestados", "Wikidata con revisión manual", "2026", fecha(i.fecha), "Manual")}
        </tbody></table></div>
        <h2>Cómo funciona la actualización</h2>
        <p>El día 6 de cada mes, una tarea programada en GitHub vuelve a descargar los datos, comprueba que tengan sentido y publica los cambios. Si una fuente falla o devuelve algo absurdo, como una España de 5 millones de habitantes, la web conserva los datos anteriores.</p>
        <p>GitHub apaga las tareas programadas de los repositorios públicos tras 60 días sin actividad. Esta anota cada mes la fecha de la comprobación, y esa anotación cuenta como actividad. Si aun así la fecha de arriba se queda vieja, la tarea se ha parado y hay que volver a activarla.</p>
        <h2>Qué significa cada palabra</h2>
        <dl class="glos">
          <dt>Término municipal</dt><dd>El territorio que administra un ayuntamiento. Se usa en la sección España.</dd>
          <dt>Ciudad o aglomeración urbana</dt><dd>La zona edificada continua, aunque cruce límites municipales. La ONU la mide con cuadrículas de 1 km²: al menos 1.500 habitantes por km² y 50.000 en total. Se usa en la sección Mundo.</dd>
          <dt>Área metropolitana</dt><dd>La ciudad y los municipios de alrededor que dependen de ella para trabajar o estudiar. Cada país la define a su manera. Aquí solo aparece en la tabla de idiomas de Estados Unidos.</dd>
        </dl>
        <h2>Límites</h2>
        <p>Las cifras de la ONU son estimaciones y proyecciones, menos seguras en países sin censo reciente, y a veces une ciudades vecinas bajo un solo nombre. Las del INE son oficiales, aunque el INE también publica un censo anual con un total algo distinto. Los nombres de ciudades pequeñas aparecen como los escribe la ONU.</p>
        <p>Esta web adapta datos de esos organismos, pero ninguno la ha hecho ni la avala. El código está en GitHub.</p>`,
      activar() { history.replaceState(null, "", "#datos"); }
    };
  }

  const VISTAS = { mundo, espana, idiomas, microestados, datos };
  const TITULO = { mundo: "Ciudades más pobladas del mundo", espana: "Municipios de España", idiomas: "Idiomas por ciudad", microestados: "Microestados", datos: "Fuentes" };
  let turno = 0;
  async function ir(primera) {
    const yo = ++turno, { sec, par } = leerRuta();
    for (const a of document.querySelectorAll("nav a")) {
      if (a.hash === "#" + sec) { a.setAttribute("aria-current", "page"); a.scrollIntoView({ block: "nearest", inline: "nearest" }); }
      else a.removeAttribute("aria-current");
    }
    document.title = TITULO[sec] + " · Rankings geográficos";
    try {
      const v = await VISTAS[sec](par);
      if (yo !== turno) return;
      main.innerHTML = v.html; v.activar();
      if (!primera) { window.scrollTo(0, 0); main.focus({ preventScroll: true }); }
    } catch (e) {
      if (yo !== turno) return;
      console.error(e);
      main.innerHTML = '<h1>No se han podido cargar los datos</h1><p>Comprueba la conexión y vuelve a cargar la página.</p>';
    }
  }
  addEventListener("hashchange", () => { if (location.hash !== "#contenido") ir(); });
  ir(true);
  cargar("estado").then(e => { $("#pie").innerHTML = `Datos comprobados el ${fecha(e.comprobado)}. ${enlace("#datos", "Fuentes, licencias y límites")}. ${enlace("https://github.com/iamatlascodes/rankings-geograficos", "Código en GitHub")}.`; }).catch(() => {});
})();
