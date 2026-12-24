import { ReglasClaveComponent } from '../../shared/reglas-clave.component';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { NonNullableFormBuilder, ReactiveFormsModule, ValidatorFn, Validators } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { etiquetaRol } from '../../core/roles.util';
import { IntegracionesSriComponent } from '../sri/integraciones-sri.component';
import { SegundoFactorComponent } from './segundo-factor.component';

/** El servidor acepta hasta 72 bytes UTF-8 en la contraseña (límite de bcrypt): los caracteres con tilde o emoji ocupan más de uno. */
function maxBytesUtf8(max: number): ValidatorFn {
  return (control) => (new TextEncoder().encode(String(control.value ?? '')).length > max ? { maxBytes: true } : null);
}

@Component({
  selector: 'app-mi-perfil',
  imports: [ReglasClaveComponent, ReactiveFormsModule, SegundoFactorComponent, IntegracionesSriComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-4xl space-y-6">
      <!-- ============================================================
           Header
           ============================================================ -->
      <div>
        <h1 class="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Mi perfil</h1>
        <p class="mt-1 text-sm text-slate-500">
          Gestiona tu cuenta y las integraciones de la empresa activa.
        </p>
      </div>

      <!-- ============================================================
           Datos personales
           ============================================================ -->
      <section class="rounded-xl border border-slate-200 bg-white shadow-sm">
        <header class="border-b border-slate-100 px-4 py-3 sm:px-5">
          <h3 class="text-sm font-semibold text-slate-800">Datos personales</h3>
        </header>
        <div class="grid gap-x-6 gap-y-4 p-4 sm:grid-cols-2 sm:p-5">
          <div>
            <p class="text-xs font-medium uppercase tracking-wide text-slate-500">Nombre</p>
            <p class="mt-1 break-words text-sm text-slate-800">{{ auth.usuario()?.nombreCompleto }}</p>
          </div>
          <div>
            <p class="text-xs font-medium uppercase tracking-wide text-slate-500">Email</p>
            <p class="mt-1 break-all text-sm text-slate-800">{{ auth.usuario()?.email }}</p>
          </div>
          <div>
            <p class="text-xs font-medium uppercase tracking-wide text-slate-500">Rol en empresa activa</p>
            <p class="mt-1 text-sm text-slate-800">{{ etiquetaRol(auth.usuario()?.rol) }}</p>
          </div>
          <div>
            <p class="text-xs font-medium uppercase tracking-wide text-slate-500">Empresa activa</p>
            <p class="mt-1 break-words text-sm text-slate-800">
              {{ auth.empresas().find(e => e.id === auth.usuario()?.empresaId)?.razonSocial ?? '—' }}
            </p>
          </div>
        </div>
      </section>

      @if ((auth.esSuperadmin() || auth.usuario()?.rol === 'ADMIN') && auth.usuario()?.empresaId) {
        @for (empresaId of [auth.usuario()?.empresaId]; track empresaId) {
          <app-integraciones-sri [soloFirma]="!auth.esSuperadmin()" />
        }
      }

      <!-- ============================================================
           Cambiar contraseña
           ============================================================ -->
      <section class="rounded-xl border border-slate-200 bg-white shadow-sm">
        <header class="border-b border-slate-100 px-4 py-3 sm:px-5">
          <h3 class="text-sm font-semibold text-slate-800">Cambiar contraseña</h3>
        </header>
        <form [formGroup]="form" (ngSubmit)="guardar()" class="max-w-2xl space-y-4 p-4 sm:p-5">
          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600">Contraseña actual</label>
            <div class="relative">
              <input
                [type]="mostrarActual() ? 'text' : 'password'"
                formControlName="passwordActual"
                autocomplete="current-password"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 pr-10 text-sm"
              />
              <button
                type="button"
                (click)="mostrarActual.set(!mostrarActual())"
                class="absolute inset-y-0 right-2 flex items-center px-2 text-slate-500 hover:text-slate-700"
              >
                @if (mostrarActual()) {
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                    <line x1="1" y1="1" x2="23" y2="23"></line>
                  </svg>
                } @else {
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                }
              </button>
            </div>
            @if (invalido('passwordActual')) {
              <p class="mt-1 text-xs text-red-600">La contraseña actual es obligatoria.</p>
            }
          </div>

          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600">Nueva contraseña</label>
            <div class="relative">
              <input
                [type]="mostrarNueva() ? 'text' : 'password'"
                formControlName="passwordNueva"
                aria-describedby="reglas-clave-nueva"
                autocomplete="new-password"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 pr-10 text-sm"
              />
              <button
                type="button"
                (click)="mostrarNueva.set(!mostrarNueva())"
                class="absolute inset-y-0 right-2 flex items-center px-2 text-slate-500 hover:text-slate-700"
              >
                @if (mostrarNueva()) {
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                    <line x1="1" y1="1" x2="23" y2="23"></line>
                  </svg>
                } @else {
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                }
              </button>
            </div>
            <app-reglas-clave id="reglas-clave-nueva" [valor]="form.controls.passwordNueva.value" />
            @if (form.controls.passwordNueva.touched && form.controls.passwordNueva.hasError('required')) {
              <p class="mt-1 text-xs text-red-700">Ingresa la nueva contraseña.</p>
            }
          </div>

          <div>
            <label class="mb-1 block text-xs font-medium text-slate-600">Repetir nueva contraseña</label>
            <div class="relative">
              <input
                [type]="mostrarNueva2() ? 'text' : 'password'"
                formControlName="passwordNueva2"
                autocomplete="new-password"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 pr-10 text-sm"
              />
              <button
                type="button"
                (click)="mostrarNueva2.set(!mostrarNueva2())"
                class="absolute inset-y-0 right-2 flex items-center px-2 text-slate-500 hover:text-slate-700"
              >
                @if (mostrarNueva2()) {
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path>
                    <line x1="1" y1="1" x2="23" y2="23"></line>
                  </svg>
                } @else {
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path>
                    <circle cx="12" cy="12" r="3"></circle>
                  </svg>
                }
              </button>
            </div>
            @if ((form.controls.passwordNueva2.dirty || form.controls.passwordNueva2.touched) && form.controls.passwordNueva2.value && form.controls.passwordNueva2.value !== form.controls.passwordNueva.value) {
              <p class="mt-1 text-xs text-red-600">Las contraseñas no coinciden.</p>
            }
          </div>

          <div class="flex flex-col gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
            <button
              type="submit"
              [disabled]="guardando()"
              class="w-full rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 sm:w-auto"
            >
              {{ guardando() ? 'Guardando…' : 'Cambiar contraseña' }}
            </button>
            @if (errorMsg()) {
              <span class="text-sm text-red-600">{{ errorMsg() }}</span>
            }
            @if (exito()) {
              <span class="text-sm text-green-600">{{ exito() }}</span>
            }
          </div>
        </form>
      </section>

      <app-segundo-factor />

      <section class="rounded-xl border border-slate-200 bg-white shadow-sm" data-testid="seccion-sesiones">
        <header class="border-b border-slate-100 px-4 py-3 sm:px-5">
          <h3 class="text-sm font-semibold text-slate-800">Sesiones</h3>
        </header>
        <div class="space-y-3 p-4 sm:p-5">
          <p class="text-sm text-slate-600">
            Cierra tu sesión en todos los dispositivos y navegadores donde hayas ingresado, incluida esta.
            Tendrás que iniciar sesión nuevamente.
          </p>

          @if (!confirmandoCierre()) {
            <button
              type="button"
              (click)="pedirConfirmacionCierre()"
              class="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 sm:w-auto"
            >
              Cerrar todas mis sesiones
            </button>
          } @else {
            <div role="alertdialog" aria-label="Confirmar cierre de sesiones" class="rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p class="text-sm text-amber-900">
                ¿Confirmas que quieres cerrar todas tus sesiones? También se cerrará esta.
              </p>
              <div class="mt-3 flex flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  (click)="cerrarTodasLasSesiones()"
                  [disabled]="cerrandoSesiones()"
                  class="w-full rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50 sm:w-auto"
                >
                  {{ cerrandoSesiones() ? 'Cerrando…' : 'Sí, cerrar todas' }}
                </button>
                <button
                  type="button"
                  (click)="cancelarCierre()"
                  [disabled]="cerrandoSesiones()"
                  class="w-full rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 sm:w-auto"
                >
                  Cancelar
                </button>
              </div>
            </div>
          }

          @if (errorSesiones()) {
            <p role="alert" class="text-sm text-red-600">{{ errorSesiones() }}</p>
          }
        </div>
      </section>
    </div>
  `,
})
export class MiPerfilComponent {
  readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);

  readonly etiquetaRol = etiquetaRol;

  readonly guardando = signal(false);
  readonly errorMsg = signal<string | null>(null);
  readonly exito = signal<string | null>(null);

  readonly confirmandoCierre = signal(false);
  readonly cerrandoSesiones = signal(false);
  readonly errorSesiones = signal<string | null>(null);

  readonly mostrarActual = signal(false);
  readonly mostrarNueva = signal(false);
  readonly mostrarNueva2 = signal(false);

  readonly form = this.fb.group({
    passwordActual: ['', Validators.required],
    passwordNueva: ['', [Validators.required, Validators.minLength(8), Validators.maxLength(72), maxBytesUtf8(72)]],
    passwordNueva2: ['', Validators.required],
  });

  invalido(campo: 'passwordActual' | 'passwordNueva' | 'passwordNueva2'): boolean {
    const c = this.form.controls[campo];
    return c.touched && c.invalid;
  }

  guardar(): void {
    this.errorMsg.set(null);
    this.exito.set(null);

    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.errorMsg.set('Revisa los campos marcados');
      return;
    }

    const v = this.form.getRawValue();

    if (v.passwordNueva !== v.passwordNueva2) {
      this.form.controls.passwordNueva2.setErrors({ noCoincide: true });
      this.form.controls.passwordNueva2.markAsTouched();
      this.errorMsg.set('Las contraseñas no coinciden');
      return;
    }

    this.guardando.set(true);
    this.auth.cambiarPassword(v.passwordActual, v.passwordNueva).subscribe({
      next: (res) => {
        // El backend revoca todas las sesiones al cambiar la contraseña: AuthService cierra la sesión local y lleva al
        // login, donde se muestra esta misma confirmación del servidor (no se pierde con la navegación).
        this.guardando.set(false);
        this.exito.set(res.mensaje);
        this.form.reset();
        this.mostrarActual.set(false);
        this.mostrarNueva.set(false);
        this.mostrarNueva2.set(false);
      },
      error: (err: HttpErrorResponse) => {
        this.guardando.set(false);
        const msg = err.error?.message;
        this.errorMsg.set(
          Array.isArray(msg) ? msg.join(', ') : (msg ?? 'No se pudo cambiar la contraseña'),
        );
      },
    });
  }

  pedirConfirmacionCierre(): void {
    this.errorSesiones.set(null);
    this.confirmandoCierre.set(true);
  }

  cancelarCierre(): void {
    if (this.cerrandoSesiones()) return;
    this.confirmandoCierre.set(false);
  }

  /**
   * POST /auth/cerrar-sesiones. Si sale bien, AuthService limpia la sesión local y lleva al login con la confirmación;
   * si falla, la sesión se conserva y se muestra el motivo aquí.
   */
  cerrarTodasLasSesiones(): void {
    if (this.cerrandoSesiones()) return;
    this.cerrandoSesiones.set(true);
    this.errorSesiones.set(null);
    this.auth.cerrarTodasLasSesiones().subscribe({
      error: (err: HttpErrorResponse) => {
        this.cerrandoSesiones.set(false);
        this.confirmandoCierre.set(false);
        this.errorSesiones.set(this.mensajeSesiones(err));
      },
    });
  }

  private mensajeSesiones(err: HttpErrorResponse): string {
    if (err.status === 0) return 'No se pudo conectar con el servidor. Intenta nuevamente.';
    const msg = err.error?.message;
    if (Array.isArray(msg)) return msg.join(', ');
    return typeof msg === 'string' && msg ? msg : 'No se pudieron cerrar las sesiones. Intenta nuevamente.';
  }
}
