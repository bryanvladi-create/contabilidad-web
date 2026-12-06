import { HttpErrorResponse } from '@angular/common/http';
import { Observable, from, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';

/** Lee un Blob como texto. Usa FileReader porque Blob.text() no existe en todos los entornos de prueba. */
function leerBlobComoTexto(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload = () => resolve(typeof lector.result === 'string' ? lector.result : '');
    lector.onerror = () => reject(lector.error);
    lector.readAsText(blob);
  });
}

/**
 * Las descargas (`responseType: 'blob'`) reciben el cuerpo de un error HTTP como Blob, no como JSON: `error.error.message`
 * queda `undefined` y se pierde el motivo real del servidor (sesión revocada, rango inválido, permiso, etc.).
 * Si el cuerpo es un Blob con JSON, devuelve el mismo error con el cuerpo ya interpretado. En cualquier otro caso
 * (no es Blob, no es JSON, no se puede leer) devuelve el error original sin cambios. Los errores que no son Blob
 * se resuelven de forma síncrona, así que el resto de las peticiones no cambia de comportamiento.
 */
export function normalizarErrorBlob(error: HttpErrorResponse): Observable<HttpErrorResponse> {
  if (typeof Blob === 'undefined' || !(error.error instanceof Blob)) return of(error);
  return from(leerBlobComoTexto(error.error)).pipe(
    map((texto) => {
      const cuerpo: unknown = JSON.parse(texto);
      if (cuerpo === null || typeof cuerpo !== 'object') return error;
      return new HttpErrorResponse({
        error: cuerpo,
        headers: error.headers,
        status: error.status,
        statusText: error.statusText,
        url: error.url ?? undefined,
      });
    }),
    catchError(() => of(error)),
  );
}
