import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { AuthService, ConfiguracionMfa } from '../../core/auth.service';

@Component({
  selector: 'app-segundo-factor',
  imports: [ReactiveFormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      <h3 class="text-sm font-semibold text-slate-800">Segundo factor de autenticación</h3>
      <div class="mt-3 space-y-3 text-sm text-slate-700" [attr.aria-busy]="ocupado()">
        @if (estado(); as actual) {
          @if (actual.activo) {
            <p role="status">Activo. Usa tu aplicación de autenticación al iniciar sesión.</p>
          } @else if (!actual.disponible) {
            <p role="status">El servidor todavía no ha habilitado la configuración.</p>
          } @else if (preparada(); as alta) {
            <p>Agrega una cuenta de tipo «Basada en tiempo» en tu aplicación de autenticación e introduce esta clave. Tienes cinco minutos para confirmar.</p>
            <code class="block break-all rounded-lg bg-slate-100 p-3 text-slate-900" aria-label="Clave de configuración">{{ alta.claveConfiguracion }}</code>
            <p>Guarda una copia de la clave en un lugar seguro antes de activar. Te permitirá configurar otro dispositivo si pierdes el actual.</p>
            <form [formGroup]="formCodigo" (ngSubmit)="activar()" class="space-y-2">
              <label for="perfil-codigo-mfa" class="block font-medium">Código de seis dígitos</label>
              <input id="perfil-codigo-mfa" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code"
                formControlName="codigo" class="w-full rounded-lg border border-slate-300 px-3 py-2 sm:max-w-xs" />
              <div class="flex flex-wrap gap-2">
                <button type="submit" [disabled]="ocupado() || formCodigo.invalid"
                  class="rounded-lg bg-slate-900 px-3 py-2 text-white disabled:opacity-50">Activar segundo factor</button>
                <button type="button" [disabled]="ocupado()" (click)="cancelar()" class="rounded-lg border border-slate-300 px-3 py-2">Cancelar</button>
              </div>
            </form>
          } @else {
            <form [formGroup]="formPassword" (ngSubmit)="preparar()" class="space-y-2">
              <p>Confirma tu contraseña para vincular una aplicación de autenticación.</p>
              <label for="perfil-password-mfa" class="block font-medium">Contraseña actual</label>
              <input id="perfil-password-mfa" type="password" autocomplete="current-password" formControlName="password"
                class="w-full rounded-lg border border-slate-300 px-3 py-2 sm:max-w-xs" />
              <div><button type="submit" [disabled]="ocupado() || formPassword.invalid"
                class="rounded-lg border border-slate-300 px-3 py-2 disabled:opacity-50">Preparar segundo factor</button></div>
            </form>
          }
        } @else if (ocupado()) {
          <p role="status">Consultando configuración…</p>
        } @else {
          <button type="button" (click)="cargarEstado()" class="rounded-lg border border-slate-300 px-3 py-2">Reintentar consulta</button>
        }
        @if (error(); as mensaje) {
          <p role="alert" class="text-red-700">{{ mensaje }}</p>
        }
      </div>
    </section>
  `,
})
export class SegundoFactorComponent implements OnInit {
  private readonly auth = inject(AuthService);
  private readonly fb = inject(NonNullableFormBuilder);
  private readonly destroy = inject(DestroyRef);

  readonly estado = signal<{ disponible: boolean; activo: boolean } | null>(null);
  readonly preparada = signal<ConfiguracionMfa | null>(null);
  readonly ocupado = signal(false);
  readonly error = signal<string | null>(null);

  readonly formPassword = this.fb.group({ password: ['', Validators.required] });
  readonly formCodigo = this.fb.group({ codigo: ['', [Validators.required, Validators.pattern(/^\d{6}$/)]] });

  ngOnInit(): void {
    this.cargarEstado();
  }

  cargarEstado(): void {
    this.ocupado.set(true);
    this.error.set(null);
    this.auth.estadoMfa().pipe(takeUntilDestroyed(this.destroy), finalize(() => this.ocupado.set(false))).subscribe({
      next: estado => this.estado.set(estado),
      error: error => this.mostrarError(error),
    });
  }

  preparar(): void {
    if (this.ocupado() || this.formPassword.invalid) return;
    this.ocupado.set(true);
    this.error.set(null);
    const password = this.formPassword.controls.password.value;
    this.formPassword.reset();
    this.auth.prepararMfa(password).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.ocupado.set(false))).subscribe({
      next: alta => this.preparada.set(alta),
      error: error => this.mostrarError(error),
    });
  }

  activar(): void {
    const alta = this.preparada();
    if (!alta || this.ocupado() || this.formCodigo.invalid) return;
    this.ocupado.set(true);
    this.error.set(null);
    this.auth.activarMfa(alta.configuracion, this.formCodigo.controls.codigo.value)
      .pipe(takeUntilDestroyed(this.destroy), finalize(() => this.ocupado.set(false))).subscribe({
        next: () => this.cancelar(),
        error: error => {
          this.formCodigo.reset();
          this.mostrarError(error);
        },
      });
  }

  cancelar(): void {
    this.preparada.set(null);
    this.formCodigo.reset();
    this.error.set(null);
  }

  private mostrarError(error: HttpErrorResponse): void {
    const mensaje = error.error?.message;
    this.error.set(typeof mensaje === 'string' ? mensaje : 'No se pudo completar la configuración');
  }
}
