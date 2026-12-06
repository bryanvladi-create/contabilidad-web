# Fase 6, bloque 5 — Frontend (recuperación)

**Fecha:** 29 de noviembre de 2026 (v3; la v2 era del 26-nov) · Informe principal: `contabilidad-api/docs/INFORME_BLOQUE5_M9_M10_RECUPERACION_v3.md`.  
Base exacta: `contabilidad-general_ccb183.rar`.

## 1. Cambios (solo M10-1)
| Estado | Archivo | Qué |
|---|---|---|
| Creado | `src/app/features/libro-mayor/libro-mayor.util.ts` | `etiquetaSaldoAnterior(desde)`: «Saldo anterior al DD/MM/AAAA»; fecha no válida → «Saldo anterior» (misma regla que el PDF y el Excel del backend) |
| Modificado | `src/app/features/libro-mayor/libro-mayor.component.ts` | La línea de apertura usa la etiqueta en la **tabla** y en las **tarjetas móviles**; nada más (importes y lógica intactos) |
| Creado | `src/app/features/libro-mayor/libro-mayor.util.spec.ts` | Casos válidos e inválidos |
| Creado | `src/app/features/libro-mayor/libro-mayor.component.spec.ts` | La etiqueta aparece 2 veces con el «desde» del reporte, ya no aparece «Saldo inicial del ejercicio», los importes no cambian y sigue al «desde». Componente con servicios simulados, jsdom |

El auxiliar de terceros conserva «Saldo inicial (histórico)».

## 1b. Cambio de la v3 — tipo del id de auditoría (solo tipos)
`GET /audit-logs` devuelve ahora `id` como **texto** decimal exacto (BIGINT; un `number` se redondea por encima de 9007199254740991). Adaptación mínima en `features/auditoria/`: `AuditLog.id: string` (`auditoria.service.ts`) y `Set<string>` / parámetros `string` en `auditoria.component.ts` (`toggleDetalle`, `estaExpandido`, `toggleCrudo`, `esCrudo`). **No cambia la apariencia ni el comportamiento de la pantalla**; no se construye todavía ningún cursor (la navegación por cursor y filtros sigue sin autorizar). Cuando se autorice, el cursor debe enviarse tal cual como texto. **Evidencia: REVISIÓN ESTÁTICA** (no se pudo compilar con Angular).

## 2. Sin cambios, y por qué
- **Pantalla de auditoría:** sin cambios. El backend ya admite cursor y filtros, pero incorporarlos a la UI **no está autorizado** (propuesta en el informe principal §8). `GET /audit-logs` sin parámetros sigue igual (salvo el tipo del id, §1b).
- **M9-5:** bloqueado por decisión de producto.
- **M10-4 (CxC/CxP y Libro diario):** revisión visual **no realizada** (sin navegador); procedimiento manual en el informe principal §9. No se modificó el diseño de ninguna pantalla.

## 3. Evidencia
- `libro-mayor.util.spec.ts` (12 casos): **12/12 SIMULADO** (arnés propio; no es Angular/vitest).
- `libro-mayor.component.spec.ts`, `ng test --watch=false` y `ng build --configuration production`: **NO EJECUTADOS** (sin Angular). Ejecuta: `npx ng test --watch=false` y `npx ng build --configuration production`.
- Nivel de evidencia aun cuando los ejecutes: jsdom; **no** es revisión en navegador real.
