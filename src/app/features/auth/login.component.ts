import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { rutaRetornoSegura } from '../../core/sesion.util';

@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="flex min-h-screen items-center justify-center bg-slate-100 px-4 py-6">
      <div class="w-full max-w-md rounded-2xl bg-white p-6 shadow-lg sm:p-8">
        <div class="mb-6 text-center sm:mb-8">
          <h1 class="text-xl font-semibold text-slate-900 sm:text-2xl">Contabilidad General</h1>
          <p class="mt-1 text-sm text-slate-500">Ingresa con tu cuenta para continuar</p>
        </div>

        @if (auth.avisoSesion(); as aviso) {
          @if (aviso.tipo === 'exito') {
            <div role="status" data-testid="aviso-sesion" class="mb-5 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
              {{ aviso.mensaje }}
            </div>
          } @else {
            <div role="alert" data-testid="aviso-sesion" class="mb-5 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <p class="font-medium">Tu sesión se cerró</p>
              <p class="mt-0.5">{{ aviso.mensaje }}</p>
            </div>
          }
        }

        <form [formGroup]="form" (ngSubmit)="enviar()" class="space-y-5" novalidate>
          <div>
            <label for="email" class="block text-sm font-medium text-slate-700">Correo electrónico</label>
            <input
              id="email"
              type="email"
              formControlName="email"
              [readonly]="requiereMfa()"
              autocomplete="username"
              class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            />
            @if ((form.controls.email.dirty || form.controls.email.touched) && form.controls.email.invalid) {
              <p class="mt-1 text-xs text-red-600">Ingresa un correo válido.</p>
            }
          </div>

          <div>
            <label for="password" class="block text-sm font-medium text-slate-700">Contraseña</label>
            <div class="relative">
              <input
                id="password"
                [type]="mostrarPassword() ? 'text' : 'password'"
                formControlName="password"
                [readonly]="requiereMfa()"
                autocomplete="current-password"
                aria-describedby="ayuda-ingreso-clave"
                class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 pr-10 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
              />
              <button
                type="button"
                (click)="mostrarPassword.set(!mostrarPassword())"
                class="absolute inset-y-0 right-2 mt-1 flex items-center px-2 text-slate-500 hover:text-slate-700"
                [attr.aria-label]="mostrarPassword() ? 'Ocultar contraseña' : 'Mostrar contraseña'"
              >
                @if (mostrarPassword()) {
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
            <p id="ayuda-ingreso-clave" class="mt-1 text-xs text-slate-600">Usa la contraseña de tu cuenta. Distingue mayúsculas y minúsculas.</p>
            @if (form.controls.password.touched && form.controls.password.invalid) {
              <p class="mt-1 text-xs text-red-600">La contraseña es obligatoria.</p>
            }
          </div>

          @if (requiereMfa()) {
            <div>
              <label for="codigo-mfa" class="block text-sm font-medium text-slate-700">Código de autenticación</label>
              <input id="codigo-mfa" type="text" formControlName="codigoMfa" inputmode="numeric" maxlength="6"
                autocomplete="one-time-code" aria-describedby="ayuda-codigo-mfa"
                class="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
              <p id="ayuda-codigo-mfa" class="mt-1 text-xs text-slate-600">Ingresa los seis dígitos de tu aplicación de autenticación.</p>
              <button type="button" class="mt-2 text-sm underline" (click)="reiniciarMfa()" [disabled]="cargando()">
                Volver al correo y contraseña
              </button>
            </div>
          }

          @if (error()) {
            <div class="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{{ error() }}</div>
          }

          <button
            type="submit"
            [disabled]="cargando() || (requiereMfa() && !codigoValido.test(form.controls.codigoMfa.value))"
            class="w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {{ cargando() ? 'Ingresando…' : 'Ingresar' }}
          </button>
        </form>
      </div>
    </div>
  `,
})
export class LoginComponent {
  private readonly fb = inject(NonNullableFormBuilder);
  readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  readonly form = this.fb.group({
    email: ['', [Validators.required, Validators.email]],
    password: ['', [Validators.required]],
    codigoMfa: [''],
  });

  readonly cargando = signal(false);
  readonly error = signal<string | null>(null);
  readonly mostrarPassword = signal(false);
  readonly requiereMfa = signal(false);
  readonly codigoValido = /^\d{6}$/;

  reiniciarMfa(): void {
    this.requiereMfa.set(false);
    this.form.controls.codigoMfa.reset();
    this.form.controls.password.reset();
    this.error.set(null);
  }

  enviar(): void {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.cargando.set(true);
    this.error.set(null);
    const { email, password, codigoMfa } = this.form.getRawValue();

    if (this.requiereMfa() && !this.codigoValido.test(codigoMfa)) {
      this.cargando.set(false);
      return;
    }
    this.auth.login(email, password, this.requiereMfa() ? codigoMfa : undefined).subscribe({
      next: () => {
        this.form.reset();
        this.auth.limpiarAviso();
        void this.router.navigateByUrl(this.destinoTrasLogin());
      },
      error: (err: HttpErrorResponse) => {
        this.cargando.set(false);
        if (err.error?.code === 'MFA_REQUERIDO') {
          this.requiereMfa.set(true);
          this.mostrarPassword.set(false);
          return;
        }
        if (err.error?.code === 'MFA_INVALIDO') this.form.controls.codigoMfa.reset();
        this.error.set(this.mensajeDeError(err));
      },
    });
  }

  /**
   * Vuelve a la ruta que se estaba usando cuando se cerró la sesión, solo si es una ruta interna segura.
   * El valor viene de la URL, así que se valida de nuevo; al navegar, el router aplica los guards y permisos de esa ruta.
   */
  private destinoTrasLogin(): string {
    return rutaRetornoSegura(this.route.snapshot.queryParamMap.get('retorno')) ?? '/';
  }

  private mensajeDeError(err: HttpErrorResponse): string {
    if (err.status === 0) {
      return 'No se pudo conectar con el servidor. Verifica que el backend esté corriendo.';
    }
    const mensaje = err.error?.message;
    if (Array.isArray(mensaje)) return mensaje.join(', ');
    return typeof mensaje === 'string' ? mensaje : 'No se pudo iniciar sesión.';
  }
}
