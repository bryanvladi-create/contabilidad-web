# INFORME FINAL — Bloque 6, frontend en navegador real (Contabilidad General)

Fecha: 3 de diciembre de 2026. **Estado: MEDIDO, PERO SIN UMBRAL APROBADO.** Medición en un entorno de Claude (no en el equipo del usuario).

## 1. Qué se midió y cómo
- Navegador: Chromium **158.0.8127.0** headless (`@sparticuz/chromium` 158.0.0, build para Linux x64) controlado con `playwright-core` 1.65.2, viewport 1366×900. Ni Playwright ni el navegador forman parte de las dependencias del proyecto: se instalaron aparte (`PERF_PW_DIR`); `package.json` **no se modificó**.
- Aplicación: build de producción del frontend (`npm run build`, correcto) servido por un servidor estático con fallback SPA en `http://localhost:4200`, contra el API compilado como `cg_app` en `http://localhost:3000` y `erp_contable_perf` (PostgreSQL 16.15). Datos sintéticos `can2` (4.860 líneas de libro; extracto de 4.070 filas) y `can3` (9.685 líneas; extracto de 5.000, el tope del importador) y `aud_v2` para auditoría.
- Separación de capas: respuesta de API (`PerformanceResourceTiming` de la petición), transformación + render (hasta el segundo `requestAnimationFrame` tras la respuesta), nodos DOM, heap JS tras `HeapProfiler.collectGarbage`, RSS de los procesos del navegador.
- Repeticiones: 10 en flujos pesados (p95 **no disponible**, n<20) y 20 en interacciones ligeras y cargas de pantalla. jsdom **no** se usó.

## 2. Resultados

| Escenario · métrica | can2 | can3 |
|---|---|---|
| Conciliación: carga inicial de la pantalla | 271 / 1308 (n=20) | 278 / 1386 (n=20) |
| Conciliación: flujo (click → resultado pintado) | 1493 (n=10) | 2430 (n=10) |
|   · respuesta de la API (resource timing) | 1066 (n=10) | 2252 (n=10) |
|   · transformación + render tras la respuesta | 393 (n=10) | 155 (n=10) |
|   · nodos DOM | 2136 (n=10) | 1861 (n=10) |
|   · heap JS tras GC (MB) | 8 (n=10) | 9 (n=10) |
|   · RSS de procesos del navegador (MB) | 392 (n=10) | 408 (n=10) |
| Conciliación: cambio de pestaña | 67 / 94 (n=20) | 64 / 73 (n=20) |
| Conciliación: «Mostrar 100 más» | 176 / 243 (n=20) | 219 / 291 (n=20) |
| Libro Mayor: consulta (click → filas pintadas) | 1441 (n=10) | 2405 (n=10) |
|   · respuesta de la API | 125 (n=10) | 240 (n=10) |
|   · render tras la respuesta | 1225 (n=10) | 2097 (n=10) |
|   · nodos DOM | 111925 (n=10) | 222900 (n=10) |
|   · heap JS tras GC (MB) | 13 (n=10) | 21 (n=10) |
| Libro Mayor: descarga PDF | 1235 (n=10) | 2815 (n=10) |
| Libro Mayor: descarga Excel | 787 (n=10) | 1620 (n=10) |

| Auditoría (can2, 200 eventos en pantalla) | A50k (antigua) | R50k (reciente) |
|---|---|---|
| Carga de la pantalla (ms) | 314 / 1128 (n=20) | 274 / 899 (n=20) |
|   · respuesta de la API (ms) | 90 / 287 (n=20) | 26 / 49 (n=20) |
| Cambio de filtro (select, cliente) (ms) | 48 / 771 (n=20) | 43 / 314 (n=20) |
| Filtro de texto (cliente) (ms) | 32 / 49 (n=20) | 39 / 49 (n=20) |
| Nodos DOM / heap JS (MB) | 4322 / 4.8 | 4322 / 4.9 |

## 3. Hallazgos
1. **Libro Mayor: sin paginación ni virtualización.** Renderiza todas las filas: ≈23 nodos DOM por movimiento (111.925 con 4.860 líneas; 222.900 con 9.685). El render tras la respuesta (1.225 ms y 2.097 ms) es ≈85–87 % del tiempo total frente a 125–240 ms de API. El coste crece linealmente con el rango consultado. El heap JS sigue bajo (13–21 MB tras GC; el RSS del navegador medido en la conciliación fue ≈400 MB), así que el límite práctico es el tiempo de render, no la memoria.
2. **Conciliación: bien contenida.** La lista pagina en cliente de 100 en 100 (`PASO_LISTA`); ≈1.900–2.100 nodos y 8–9 MB de heap tras recibir ~1,7–3 MB de JSON. El tiempo de «Conciliar» lo domina la API (1.066 y 2.252 ms de 1.493 y 2.430 ms), no el navegador (155–393 ms de transformación + render).
3. **Auditoría:** muestra los 200 eventos más recientes (≈4.300 nodos, 5 MB de heap); los filtros son **de cliente** (≈43–48 ms p50). La carga de pantalla en una empresa antigua (A50k) tarda más por el API (90 / 287 ms p50 / p95) que en una reciente (26 / 49 ms), coherente con el cuello de la consulta sin índice (ver informe del API, secciones 11–12). La UI de cursor/filtros de servidor sigue fuera de alcance y no se implementó.
4. Los p95 de «carga inicial» (≈1,3 s) y de los primeros filtros de auditoría (≈0,8–1,1 s) están dominados por la **primera** carga/interacción tras abrir la pestaña (JIT, descarga de chunks); el p50 es el representativo de uso continuo.
5. **Descargas:** PDF y Excel del Libro Mayor se descargan completos y con tamaño coherente (752 KB / 409 KB con 9.685 líneas); el tiempo es casi todo generación en el API.

## 4. Limitaciones (no se oculta ninguna)
- API, PostgreSQL y navegador comparten **un vCPU**: los tiempos de render y de respuesta están inflados frente a un equipo con CPU libre.
- Chromium headless, build para Linux x64 de `@sparticuz/chromium`; **no** se midió Chrome estable, Edge, Firefox, móvil ni pantalla de producción con GPU.
- n=10 en flujos pesados: sin p95 válido. No se midió una sesión larga (fugas de memoria) ni la apertura/renderizado del PDF descargado en un visor.
- No se midió la pantalla de Libro Diario, CxC/CxP ni Estado de resultados.
- Las lecturas de nodos DOM y heap son instantáneas tras la interacción, no picos.

## 5. Propuestas (NO aplicadas; requieren autorización; el frontend no se modificó)
- **Libro Mayor:** paginación local de 100–200 filas (como la conciliación) o virtualización. Beneficio esperado: nodos DOM de ≈220.000 a ≈2.000–5.000 y render de ≈2 s a decenas de ms. Riesgo: cambia la forma de revisar el mayor (búsqueda, impresión de pantalla); `@angular/cdk` **no** es dependencia del proyecto: usar su virtual scroll sería una dependencia nueva (requiere autorización); la paginación local no la necesita. Pruebas necesarias: las del componente más una medición antes/después con este mismo script.
- **Umbrales propuestos** (no aprobados): Libro Mayor click → pintado p50 ≤ 2.000 ms con ≈10.000 líneas y ≤ 50.000 nodos DOM (hoy **no cumple**); conciliación click → pintado p50 ≤ 3.000 ms (cumple, 2.430 ms); interacciones p95 ≤ 300 ms (cumple, 73–94 ms y 243–291 ms).

## 6. Reproducción
`contabilidad-api/scripts/perf/08_medir_navegador.mjs` (ver `README_PERF.md`, sección 4). Requiere sembrar `can2`, `can3` y `aud_v2`, compilar API y frontend, y definir `PERF_PW_DIR` (con `playwright-core` y un Chromium) o `PERF_CHROMIUM_PATH`.
