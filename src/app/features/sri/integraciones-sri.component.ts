import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { EstadoConectorSri, EstadoFirmaXml, EstadoSri, SriService } from './sri.service';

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
      <div class="border-t border-slate-200 pt-3 space-y-2">
        <h3 class="text-sm font-semibold text-slate-800">XML y firma electrónica de prueba</h3>
        <p class="text-sm text-slate-600">Genera y firma comprobantes en una copia local con el certificado del emisor de pruebas.</p>
        @if (errorFirma()) { <p role="alert" class="text-sm text-red-700">{{ errorFirma() }}</p> }
        @if (firma(); as config) {
          <div class="flex flex-wrap items-center gap-3 text-sm">
            <span role="status">{{ config.habilitado ? (config.disponible ? 'Activo' : 'Habilitado, sin conexión disponible') : 'Desactivado' }}</span>
            <button type="button" (click)="cambiarFirma(!config.habilitado)"
              [disabled]="guardandoFirma() || guardandoConector() || !config.instalado || (!config.habilitado && !config.disponible)"
              class="rounded-lg border border-slate-300 px-3 py-2 font-medium text-slate-800 disabled:opacity-50">
              {{ guardandoFirma() ? 'Guardando…' : (config.habilitado ? 'Desactivar firma XML' : 'Activar firma XML') }}
            </button>
          </div>
          @if (!config.disponible) {
            <p class="text-sm text-slate-600">La firma de pruebas requiere una copia local, el esquema SQL y el certificado configurado para esta empresa.</p>
          }
        }
      </div>
      <div class="border-t border-slate-200 pt-3 space-y-2" aria-labelledby="conector-sri-titulo">
        <h3 id="conector-sri-titulo" class="text-sm font-semibold text-slate-800">Conector SRI de pruebas</h3>
        @if (errorConector()) { <p role="alert" class="text-sm text-red-700">{{ errorConector() }}</p> }
        @if (conector(); as config) {
          <p class="text-sm text-slate-600">
            @if (config.modo === 'simulador') { Simulador local. La conexión externa con el SRI está desactivada. }
            @else if (config.modo === 'certificacion') { Conexión externa al ambiente de certificación del SRI. }
            @else { Conexión externa con el SRI desactivada en este entorno. }
          </p>
          <div class="flex flex-wrap items-center gap-3 text-sm">
            <span role="status">{{ config.habilitado ? (config.disponible ? 'Activo' : 'Habilitado, sin conexión disponible') : 'Desactivado' }}</span>
            <button type="button" (click)="cambiarConector(!config.habilitado)"
              [disabled]="guardandoConector() || guardandoFirma() || !config.instalado || (!config.habilitado && !config.disponible)"
              class="rounded-lg border border-slate-300 px-3 py-2 font-medium text-slate-800 disabled:opacity-50">
              {{ guardandoConector() ? 'Guardando…' : (config.habilitado ? 'Desactivar conector' : 'Activar conector') }}
            </button>
          </div>
          @if (!config.instalado) {
            <p class="text-sm text-slate-600">Falta instalar el control SQL del conector.</p>
          } @else if (config.modo && !config.disponible) {
            <p class="text-sm text-slate-600">Activa la firma de pruebas para esta empresa antes de habilitar el conector.</p>
          }
        }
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
  readonly firma = signal<EstadoFirmaXml | null>(null);
  readonly guardandoFirma = signal(false);
  readonly errorFirma = signal('');
  readonly conector = signal<EstadoConectorSri | null>(null);
  readonly guardandoConector = signal(false);
  readonly errorConector = signal('');

  constructor() {
    this.cargarConector();
    this.api.estadoFirmaXml().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: estado => this.firma.set(estado),
      error: () => this.errorFirma.set('No se pudo consultar la firma XML.'),
    });
    this.api.estado().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: estado => this.estado.set(estado),
      error: () => this.error.set('No se pudo consultar la configuración de integraciones.'),
    });
  }

  private cargarConector(): void {
    this.errorConector.set('');
    this.api.estadoConector().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: estado => this.conector.set(estado),
      error: () => this.errorConector.set('No se pudo consultar el conector SRI.'),
    });
  }

  cambiarConector(habilitado: boolean): void {
    const estado = this.conector();
    if (this.guardandoConector() || this.guardandoFirma() || !estado?.instalado || (habilitado && !estado.disponible)) return;
    this.errorConector.set('');
    this.guardandoConector.set(true);
    this.api.configurarConector(habilitado, estado.modo).pipe(takeUntilDestroyed(this.destroy),
      finalize(() => this.guardandoConector.set(false))).subscribe({
      next: actualizado => this.conector.set(actualizado),
      error: () => this.errorConector.set('No se pudo guardar la configuración del conector SRI.'),
    });
  }

  cambiarFirma(habilitado: boolean): void {
    const estado = this.firma();
    if (this.guardandoFirma() || !estado?.instalado || (habilitado && !estado.disponible)) return;
    this.errorFirma.set('');
    this.guardandoFirma.set(true);
    this.api.configurarFirmaXml(habilitado).pipe(takeUntilDestroyed(this.destroy),
      finalize(() => this.guardandoFirma.set(false))).subscribe({
      next: actualizado => {
        this.firma.set(actualizado);
        this.cargarConector();
      },
      error: () => this.errorFirma.set('No se pudo guardar la configuración de firma XML.'),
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
