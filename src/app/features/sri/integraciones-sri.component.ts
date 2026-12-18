import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { EstadoSri, SriService } from './sri.service';

@Component({
  selector: 'app-integraciones-sri',
  imports: [RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="integraciones" class="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5"
      aria-labelledby="integraciones-titulo">
      <h2 id="integraciones-titulo" class="font-semibold text-slate-900">Integraciones de la empresa activa</h2>
      @if (error()) { <p role="alert" class="text-sm text-red-700">{{ error() }}</p> }
      @if (estado(); as config) {
        <div class="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 class="text-sm font-semibold text-slate-800">Simulador SRI</h3>
            <p class="text-sm text-slate-600">Pruebas ficticias dentro de Contabilidad General.</p>
          </div>
          @if (config.instalado) {
            <div class="flex flex-wrap items-center gap-3 text-sm">
              <span role="status">{{ config.simuladorHabilitado ? 'Activo' : 'Desactivado' }}</span>
              <button type="button" (click)="cambiar(!config.simuladorHabilitado)" [disabled]="guardando()"
                class="rounded-lg border border-slate-300 px-3 py-2 font-medium text-slate-800 disabled:opacity-50">
                {{ guardando() ? 'Guardando…' : (config.simuladorHabilitado ? 'Desactivar simulador' : 'Activar simulador') }}
              </button>
            </div>
          }
        </div>
        @if (!config.instalado) {
          <p class="text-sm text-amber-800">Instala el esquema SQL 2.2.3 para configurar el simulador.</p>
        }
        @if (config.simuladorHabilitado) {
          <a routerLink="/sri" class="inline-block text-sm font-medium text-sky-800 underline">Abrir simulador SRI</a>
        }
      } @else if (!error()) {
        <div aria-label="Consultando la configuración" role="status" class="h-8 w-40 animate-pulse rounded-md bg-slate-100 motion-reduce:animate-none"></div>
      }
      <div class="border-t border-slate-200 pt-3">
        <h3 class="text-sm font-semibold text-slate-800">Conexión externa con el SRI</h3>
        <p class="text-sm text-slate-600">No disponible. Requiere un conector de producción configurado.</p>
      </div>
    </section>
  `,
})
export class IntegracionesSriComponent {
  private readonly api = inject(SriService);
  private readonly destroy = inject(DestroyRef);
  readonly estado = signal<EstadoSri | null>(null);
  readonly guardando = signal(false);
  readonly error = signal('');

  constructor() {
    this.api.estado().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: estado => this.estado.set(estado),
      error: () => this.error.set('No se pudo consultar la configuración de integraciones.'),
    });
  }

  cambiar(habilitado: boolean): void {
    if (this.guardando() || !this.estado()?.instalado) return;
    this.error.set('');
    this.guardando.set(true);
    this.api.configurar(habilitado).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: estado => {
        this.estado.set(estado);
        this.guardando.set(false);
      },
      error: () => {
        this.error.set('No se pudo guardar el cambio. Intenta nuevamente.');
        this.guardando.set(false);
      },
    });
  }
}
