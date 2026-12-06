import { inject } from '@angular/core';
import { CanActivateFn, Route, Router, Routes } from '@angular/router';
import { AuthService, UsuarioSesion } from './auth.service';
import { Rol, permisoTemporalVigente } from './roles.util';

/**
 * Misma regla que usa el menú lateral (shell.component: puedeVerItem):
 * - soloSuperadmin: únicamente un superadmin.
 * - un superadmin pasa siempre;
 * - los demás necesitan un rol incluido en `roles`;
 * - con `permiteExtra`, un permiso temporal de edición vigente (activo y sin vencer a la hora `ahora`) cuenta como
 *   CONTADOR (solo para rutas cuyo endpoint del servidor lo acepta, como la conciliación).
 */
export function puedeAccederPorRol(
  usuario: (Pick<UsuarioSesion, 'esSuperadmin' | 'rol'> & Partial<Pick<UsuarioSesion, 'permisosExtra'>>) | null | undefined,
  roles: readonly Rol[],
  soloSuperadmin = false,
  permiteExtra = false,
  ahora: number = Date.now(),
): boolean {
  if (!usuario) return false;
  if (soloSuperadmin) return usuario.esSuperadmin === true;
  if (usuario.esSuperadmin === true) return true;
  // Igual que RolesGuard del servidor: el permiso temporal de edición equivale a CONTADOR.
  if (permiteExtra && roles.includes('CONTADOR') && permisoTemporalVigente(usuario.permisosExtra, ahora)) return true;
  if (!usuario.rol) return false;
  return (roles as readonly string[]).includes(usuario.rol);
}

/**
 * Protege una ruta por rol. Se configura con `data: { roles: ['ADMIN'] }`
 * o `data: { soloSuperadmin: true }`. Es una comodidad de la interfaz: la
 * autorización real la aplica siempre el servidor.
 */
export const rolGuard: CanActivateFn = (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const roles = (route.data['roles'] as Rol[] | undefined) ?? [];
  const soloSuperadmin = route.data['soloSuperadmin'] === true;
  const permiteExtra = route.data['permiteExtra'] === true;

  return puedeAccederPorRol(auth.usuario(), roles, soloSuperadmin, permiteExtra)
    ? true
    : router.createUrlTree(['/panel-control']);
};


/** Segmentos de una URL sin consulta ni fragmento (`/usuarios/x?a=1#y` → ['usuarios', 'x']). */
function segmentosDeUrl(url: string): string[] {
  return (url ?? '')
    .split(/[?#]/)[0]
    .split('/')
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });
}

/** Busca la ruta hoja que atiende `segmentos` en la configuración. Los segmentos `:param` aceptan cualquier valor. */
function buscarRuta(rutas: readonly Route[], segmentos: string[]): Route | null {
  for (const ruta of rutas) {
    if (ruta.redirectTo !== undefined || ruta.path === '**') continue;
    const propios = (ruta.path ?? '').split('/').filter(Boolean);
    if (propios.length > segmentos.length) continue;
    const coincide = propios.every((p, i) => p.startsWith(':') || p === segmentos[i]);
    if (!coincide) continue;
    const resto = segmentos.slice(propios.length);
    if (ruta.children) {
      const hija = buscarRuta(ruta.children, resto);
      if (hija) return hija;
    }
    if (resto.length === 0 && propios.length > 0) return ruta;
  }
  return null;
}

/**
 * ¿Sigue autorizado el usuario a permanecer en la ruta `url`? Se usa tras cambiar de empresa, cuando el rol efectivo
 * (y el permiso temporal) pueden ser otros. Reutiliza `puedeAccederPorRol` con los metadatos REALES de la configuración
 * de rutas (`canActivate: [rolGuard]` y `data`), así que no existe una segunda política de permisos.
 *
 * - Solo se evalúan las rutas protegidas por `rolGuard`; el resto (panel, mi perfil, rutas sin guard) siempre es permitido.
 * - Una URL que no corresponde a ninguna ruta de la configuración (login, rutas desconocidas) no se toca.
 * - Los parámetros de ruta, la consulta (`?x=1`) y el fragmento no influyen.
 */
export function rutaActivaPermitida(
  usuario: Parameters<typeof puedeAccederPorRol>[0],
  url: string,
  rutas: Routes,
  ahora: number = Date.now(),
): boolean {
  const ruta = buscarRuta(rutas, segmentosDeUrl(url));
  if (!ruta) return true;
  const protegida = (ruta.canActivate ?? []).includes(rolGuard);
  if (!protegida) return true;
  const data = ruta.data ?? {};
  return puedeAccederPorRol(
    usuario,
    (data['roles'] as Rol[] | undefined) ?? [],
    data['soloSuperadmin'] === true,
    data['permiteExtra'] === true,
    ahora,
  );
}
