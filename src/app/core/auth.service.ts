import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Subject, tap } from 'rxjs';
import { API_URL } from './api.config';
import { AvisoSesion, MENSAJE_SESION_EXPIRADA, MENSAJE_SESION_INVALIDA, rutaRetornoSegura } from './sesion.util';

export interface PermisoExtraVigente {
  vigente: boolean;
  expiraEn: string | null;
}

export interface UsuarioSesion {
  id: string;
  email: string;
  nombreCompleto: string;
  esSuperadmin: boolean;
  rol: string | null;
  empresaId: string | null;
  permisosExtra: PermisoExtraVigente;
}

export interface EmpresaAcceso {
  id: string;
  ruc: string;
  razonSocial: string;
  nombreComercial: string | null;
  propietario: string | null;
  rol: string;
  permisosExtra: PermisoExtraVigente;
}

interface SesionResponse {
  access_token: string;
  usuario: UsuarioSesion;
  empresas: EmpresaAcceso[];
}

export interface ConfiguracionMfa {
  configuracion: string;
  claveConfiguracion: string;
  venceEn: string;
}

const TOKEN_KEY = 'cg_token';
const USUARIO_KEY = 'cg_usuario';
const EMPRESAS_KEY = 'cg_empresas';

const MENSAJE_PASSWORD_CAMBIADA =
  'Contraseña actualizada. Todas tus sesiones fueron revocadas; inicia sesión nuevamente';
const MENSAJE_SESIONES_CERRADAS = 'Todas tus sesiones fueron cerradas';

/** Agrega una frase final al mensaje del servidor sin duplicar el punto. */
const conFrase = (mensaje: string, frase: string): string => `${mensaje.replace(/[.\s]+$/, '')}. ${frase}`;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly token = signal<string | null>(sessionStorage.getItem(TOKEN_KEY));
  readonly usuario = signal<UsuarioSesion | null>(this.leerUsuarioGuardado());
  readonly empresas = signal<EmpresaAcceso[]>(this.leerEmpresasGuardadas());
  readonly autenticado = computed(() => this.token() !== null);
  readonly esSuperadmin = computed(() => this.usuario()?.esSuperadmin === true);

  /**
   * Aviso que la pantalla de login muestra cuando la sesión terminó (por expiración, revocación, cambio de contraseña…).
   * Vive solo en memoria: no añade claves a `sessionStorage` y se descarta al iniciar sesión o al salir manualmente.
   */
  readonly avisoSesion = signal<AvisoSesion | null>(null);

  private readonly avisoCambioEmpresa = new Subject<void>();
  readonly empresaCambiando$ = this.avisoCambioEmpresa.asObservable();

  getToken(): string | null {
    return this.token();
  }

  login(email: string, password: string, codigoMfa?: string) {
    return this.http
      .post<SesionResponse>(`${API_URL}/auth/login`, { email, password, ...(codigoMfa ? { codigoMfa } : {}) })
      .pipe(tap((respuesta) => this.guardarSesion(respuesta)));
  }

  estadoMfa() {
    return this.http.get<{ disponible: boolean; activo: boolean }>(`${API_URL}/auth/mfa`);
  }

  prepararMfa(passwordActual: string) {
    return this.http.post<ConfiguracionMfa>(`${API_URL}/auth/mfa/preparar`, { passwordActual });
  }

  activarMfa(configuracion: string, codigoMfa: string) {
    return this.http.post<{ mensaje: string }>(`${API_URL}/auth/mfa/activar`, { configuracion, codigoMfa })
      .pipe(tap(({ mensaje }) => this.cerrarSesionConAviso({ tipo: 'exito', motivo: 'otro', mensaje })));
  }

  cambiarEmpresa(empresaId: string) {
    return this.http
      .post<SesionResponse>(`${API_URL}/auth/cambiar-empresa`, { empresaId })
      .pipe(
        tap((respuesta) => {
          this.avisoCambioEmpresa.next();
          this.guardarSesion(respuesta);
        }),
      );
  }

  /**
   * El backend revoca todas las sesiones al cambiar la contraseña (también la actual), así que la sesión local se cierra.
   * La confirmación del servidor se conserva en el aviso para mostrarla en el login, en lugar de perderse con la navegación.
   */
  cambiarPassword(passwordActual: string, passwordNueva: string) {
    return this.http
      .post<{ mensaje: string }>(`${API_URL}/auth/cambiar-password`, { passwordActual, passwordNueva })
      .pipe(
        tap((respuesta) =>
          this.cerrarSesionConAviso({
            tipo: 'exito',
            motivo: 'password-cambiada',
            mensaje: respuesta?.mensaje?.trim() || MENSAJE_PASSWORD_CAMBIADA,
          }),
        ),
      );
  }

  /** Cierra todas las sesiones en el backend (POST /auth/cerrar-sesiones) y limpia esta sesión local. */
  cerrarTodasLasSesiones() {
    return this.http
      .post<{ mensaje: string }>(`${API_URL}/auth/cerrar-sesiones`, {})
      .pipe(
        tap((respuesta) =>
          this.cerrarSesionConAviso({
            tipo: 'exito',
            motivo: 'sesiones-cerradas',
            mensaje: conFrase(respuesta?.mensaje?.trim() || MENSAJE_SESIONES_CERRADAS, 'Inicia sesión nuevamente.'),
          }),
        ),
      );
  }

  /** Refresca la sesión actual (útil tras crear una empresa cliente). */
  refrescarSesion() {
    const empresaId = this.usuario()?.empresaId;
    if (!empresaId) return;
    this.cambiarEmpresa(empresaId).subscribe({ error: () => {} });
  }

  sesionVigente(): boolean {
    const exp = this.leerExpiracion();
    return exp !== null && exp * 1000 > Date.now();
  }

  /** `true` solo si hay un token legible cuya expiración (`exp`) ya pasó. */
  tokenExpirado(): boolean {
    const exp = this.leerExpiracion();
    return exp !== null && exp * 1000 <= Date.now();
  }

  limpiarSesion(): void {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USUARIO_KEY);
    sessionStorage.removeItem(EMPRESAS_KEY);
    this.token.set(null);
    this.usuario.set(null);
    this.empresas.set([]);
  }

  /**
   * Para el guard de rutas: si había un token pero ya no sirve, limpia la sesión y deja el aviso con el motivo.
   * Si no había sesión alguna (primera visita), no deja aviso.
   */
  limpiarSesionNoVigente(): void {
    const habiaToken = this.token() !== null;
    const expirada = this.tokenExpirado();
    this.limpiarSesion();
    if (habiaToken) {
      this.avisoSesion.set(
        expirada
          ? { tipo: 'advertencia', motivo: 'expirada', mensaje: MENSAJE_SESION_EXPIRADA }
          : { tipo: 'advertencia', motivo: 'sesion-invalida', mensaje: MENSAJE_SESION_INVALIDA },
      );
    }
  }

  /**
   * Cierra la sesión local, deja el aviso para el login y navega a /login.
   * Si se informa una ruta de retorno interna y segura, viaja como parámetro `retorno` para volver tras iniciar sesión.
   */
  cerrarSesionConAviso(aviso: AvisoSesion, retorno?: string | null): void {
    this.limpiarSesion();
    this.avisoSesion.set(aviso);
    const ruta = rutaRetornoSegura(retorno);
    void this.router.navigate(['/login'], ruta ? { queryParams: { retorno: ruta } } : {});
  }

  limpiarAviso(): void {
    this.avisoSesion.set(null);
  }

  /** Salida voluntaria del usuario: sin aviso ni ruta de retorno. */
  logout(): void {
    this.limpiarSesion();
    this.limpiarAviso();
    void this.router.navigateByUrl('/login');
  }

  private leerExpiracion(): number | null {
    const token = this.token();
    if (!token) return null;
    try {
      const payload = token.split('.')[1] ?? '';
      const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
      const { exp } = JSON.parse(json) as { exp?: number };
      return typeof exp === 'number' ? exp : null;
    } catch {
      return null;
    }
  }

  private guardarSesion(respuesta: SesionResponse): void {
    sessionStorage.setItem(TOKEN_KEY, respuesta.access_token);
    sessionStorage.setItem(USUARIO_KEY, JSON.stringify(respuesta.usuario));
    sessionStorage.setItem(EMPRESAS_KEY, JSON.stringify(respuesta.empresas ?? []));
    this.token.set(respuesta.access_token);
    this.usuario.set(respuesta.usuario);
    this.empresas.set(respuesta.empresas ?? []);
  }

  private leerUsuarioGuardado(): UsuarioSesion | null {
    const crudo = sessionStorage.getItem(USUARIO_KEY);
    if (!crudo) return null;
    try {
      const u = JSON.parse(crudo) as UsuarioSesion;
      // Sesiones viejas sin esSuperadmin → limpiar.
      if (typeof u.esSuperadmin !== 'boolean') {
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(USUARIO_KEY);
        sessionStorage.removeItem(EMPRESAS_KEY);
        return null;
      }
      return u;
    } catch {
      return null;
    }
  }

  private leerEmpresasGuardadas(): EmpresaAcceso[] {
    const crudo = sessionStorage.getItem(EMPRESAS_KEY);
    if (!crudo) return [];
    try {
      return JSON.parse(crudo) as EmpresaAcceso[];
    } catch {
      return [];
    }
  }
}
