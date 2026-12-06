# Fase 6, bloque 2 — Numeración de asientos: impacto en el frontend

**Última actualización:** 23 de noviembre de 2026 · **Estado:** política B1 aprobada; integración del backend regenerada en esta entrega (ver `contabilidad-api/docs/INFORME_BLOQUE2_NUMERACION.md`). **No se modificó ningún archivo de `contabilidad-web`.**  
Complementa `contabilidad-api/docs/INFORME_BLOQUE2_NUMERACION.md` (diseño, migración, pruebas).

> Nota de estructura: `contabilidad-web` no tenía carpeta `docs/`; este archivo la crea. Sustituye al borrador `INFORME_BLOQUE2_NUMERACION_FRONTEND.md` de la fase de diagnóstico.
>
> Origen de las comprobaciones: la tabla de la sección 2 se **re-verificó estáticamente en esta entrega** contra el código de `contabilidad-web` incluido en `contabilidad-general.rar` (se comprobó que `ejecutarEliminar` muestra `res.mensaje`, que el `track` de reportes usa `numero + '-' + fecha` y que no hay contadores locales ni «siguiente número»). Las pruebas de la sección 3 las describe el documento anterior y **no se ejecutaron en esta entrega** (ver sección 5).

## 1. Conclusión

B1 **no requiere cambios funcionales en Angular**. La interfaz sigue mostrando el `numero` que recibe del backend, sin calcular ni reservar nada y sin suponer que la numeración sea consecutiva. No se introdujo lógica de numeración en el cliente.

## 2. Dónde se muestra el número (revisión estática)

| Dónde | Archivo | Uso |
|---|---|---|
| Listado y detalle de asientos | `features/asientos/asientos.component.html` | Columna y etiqueta `#N` |
| Modales anular/reemplazar, eliminar y editar | mismo archivo | Título «… asiento #N» |
| Mensajes de éxito | `asientos.component.ts` | «Asiento #N guardado / creado / confirmado / actualizado» |
| Eliminar | `asientos.component.ts` `ejecutarEliminar` | Muestra `res.mensaje` de la API como aviso de éxito |
| Libro diario y mayor | `reportes.component.html`, `libro-mayor.component.ts` | Columna `#N` por movimiento |
| Conciliación | `conciliacion.component.ts` | `#numeroAsiento` en tablas y exportación |
| Auditoría | `auditoria.component.ts` | Etiqueta «Número» en el detalle del evento |

No se encontró ninguna suposición de continuidad (rangos, contadores locales, «siguiente número»). El `track` de movimientos en reportes usa `numero + '-' + fecha`, único por empresa mientras `UNIQUE (empresa_id, numero)` se mantenga (se mantiene).

## 3. Prueba prevista contra el backend con saltos de numeración

Con asientos 1, 3 y 6 (borradores intermedios eliminados) y números de reversión/cierre intercalados, las consultas que alimentan esas pantallas funcionan: listado (orden descendente), libro diario (datos, **Excel y PDF reales**) y libro mayor (orden ascendente por fecha y número, saldo final correcto). Prueba: `contabilidad-api/test/integracion/numeracion-b1.spec.ts`, escenario «consultas, reportes y exportaciones con saltos de numeración» (esta entrega la reescribe: listado, libro mayor, libro diario Excel y PDF con números 1, 3 y 6). **Estado: escrita, NO ejecutada** (no había PostgreSQL en el entorno de preparación). Nivel de evidencia previsto: servicios del backend contra PostgreSQL; **no** se probó la UI en un navegador.

## 4. Mensaje de eliminación

El backend devuelve ahora «Asiento #N eliminado. Su número no se reutilizará.» y la pantalla ya lo muestra como aviso de éxito. No se añadió texto al modal de confirmación para no tocar el flujo; si lo deseas, es un cambio de una línea en `asientos.component.html` (modal «Eliminar asiento BORRADOR») que conviene acompañar de su prueba de componente.

## 5. Pendiente y limitaciones

- No se ejecutaron `ng test` ni `ng build` en esta entrega: no hay cambios en el frontend y no hay `node_modules`. Los resultados del Bloque 1 (650/650 y compilación de producción) son de un trabajo anterior y **no** se reutilizan como evidencia de esta integración.
- Revisión estática del código web del RAR; sin verificación visual manual.
- La prueba de integración de la sección 3 requiere PostgreSQL con el paquete SQL 2.2.0.
