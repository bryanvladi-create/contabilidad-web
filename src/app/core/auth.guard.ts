import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { AuthService } from './auth.service';
import { rutaRetornoSegura } from './sesion.util';

export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const router = inject(Router);

  if (!auth.sesionVigente()) {
    // Si había un token vencido o inválido, deja el aviso del motivo; si no había sesión, no hay aviso.
    auth.limpiarSesionNoVigente();
    // Conserva la ruta pedida (solo si es interna) para volver a ella tras iniciar sesión.
    const retorno = rutaRetornoSegura(state.url);
    return router.createUrlTree(['/login'], retorno ? { queryParams: { retorno } } : {});
  }

  // Un superadmin sin empresa activa todavía no puede operar en el sistema.
  // Solo puede andar por el panel de administración y su perfil.
  const usuario = auth.usuario();
  const esSuperadminSinEmpresa = usuario?.esSuperadmin === true && !usuario.empresaId;

  if (esSuperadminSinEmpresa) {
    const url = state.url;
    const permitido =
      url.startsWith('/admin') ||
      url.startsWith('/mi-perfil') ||
      url.startsWith('/empresas/nueva');

    if (!permitido) {
      return router.createUrlTree(['/admin/empresas']);
    }
  }

  return true;
};
