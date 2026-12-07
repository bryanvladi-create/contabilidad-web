import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { DOCUMENT } from '@angular/common';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, switchMap, throwError } from 'rxjs';
import { API_URL } from './api.config';
import { AuthService } from './auth.service';
import { normalizarErrorBlob } from './error-blob.util';
import { clasificarErrorSesion, extraerMensajeError } from './sesion.util';

function urlDeApi(url: string, baseDocumento: string): URL | null {
  try {
    const api = new URL(API_URL, baseDocumento);
    const destino = new URL(url, baseDocumento);
    const rutaApi = api.pathname.replace(/\/+$/, '');
    if (destino.origin !== api.origin || destino.username || destino.password
        || (destino.pathname !== rutaApi && !destino.pathname.startsWith(rutaApi + '/'))) return null;
    return destino;
  } catch {
    return null;
  }
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const tokenUsado = auth.getToken();
  const destino = urlDeApi(req.url, inject(DOCUMENT).baseURI);

  const peticion =
    tokenUsado && destino
      ? req.clone({ setHeaders: { Authorization: `Bearer ${tokenUsado}` } })
      : req;

  return next(peticion).pipe(
    catchError((errorOriginal: HttpErrorResponse) =>
      // Descargas Blob: recupera el JSON del error para conservar el motivo real del servidor.
      normalizarErrorBlob(errorOriginal).pipe(
        switchMap((error) => {
          // 401 en una ruta protegida de la API = la sesión ya no sirve (vencida, revocada o sin acceso a la empresa).
          // - El login también responde 401 ("Credenciales inválidas"): eso NO es una sesión cerrada.
          // - Solo se cierra la sesión si la petición fue enviada con la sesión que sigue activa: la respuesta tardía
          //   de una sesión anterior no debe cerrar la que se acaba de iniciar, ni varias respuestas 401 repetir el cierre.
          if (
            error.status === 401 &&
            destino &&
            !destino.pathname.endsWith('/auth/login') &&
            tokenUsado !== null &&
            auth.getToken() === tokenUsado
          ) {
            const { motivo, mensaje } = clasificarErrorSesion(extraerMensajeError(error.error), auth.tokenExpirado());
            const retorno = router.url;
            auth.cerrarSesionConAviso({ tipo: 'advertencia', motivo, mensaje }, retorno);
          }

          // F7 — 429 Too Many Requests (rate limit).
          // Le agregamos un mensaje legible para que los componentes lo muestren
          // tal cual sin tener que traducir el error del backend.
          if (error.status === 429) {
            const mensaje =
              'Demasiadas solicitudes. Espera un momento antes de volver a intentar.';
            // Reemplazamos el cuerpo del error con un mensaje legible.
            const errorConMensaje = new HttpErrorResponse({
              error: { message: mensaje, statusCode: 429 },
              headers: error.headers,
              status: 429,
              statusText: 'Too Many Requests',
              url: error.url ?? undefined,
            });
            return throwError(() => errorConMensaje);
          }

          return throwError(() => error);
        }),
      ),
    ),
  );
};
