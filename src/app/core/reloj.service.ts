import { Injectable } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { interval, map } from 'rxjs';

export const INTERVALO_RELOJ_MS = 15_000;

/**
 * Hora actual (ms) como señal, refrescada cada 15 segundos. Los permisos que dependen del tiempo (el permiso temporal de
 * edición) la leen dentro de `computed()` para que su vencimiento se refleje en pantalla sin recargar ni cambiar de ruta.
 */
@Injectable({ providedIn: 'root' })
export class RelojService {
  readonly ahora = toSignal(interval(INTERVALO_RELOJ_MS).pipe(map(() => Date.now())), { initialValue: Date.now() });
}
