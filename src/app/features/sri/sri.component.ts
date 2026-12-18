import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { RelojService } from '../../core/reloj.service';
import { puedeAccederPorRol } from '../../core/rol.guard';
import { ComprobantesPruebaComponent } from './comprobantes-prueba.component';
import { ESCENARIOS, EscenarioSri, EstadoSri, SriService } from './sri.service';

@Component({
  selector: 'app-sri',
  imports: [RouterLink, ComprobantesPruebaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="max-w-5xl space-y-6">
      <header>
        <h1 class="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">SRI</h1>
        <p class="mt-1 text-sm text-slate-600">Consulta tus auxiliares tributarios y prueba el procesamiento de comprobantes ficticios.</p>
      </header>

      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <a routerLink="/formulario-103" class="rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-600">
          <span class="font-semibold text-slate-900">Renta / Formulario 103</span>
          <span class="mt-1 block text-sm text-slate-600">Consulta el borrador mensual de retenciones de Renta emitidas.</span>
        </a>
        <a routerLink="/formulario-104" class="rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-600">
          <span class="font-semibold text-slate-900">IVA / Formulario 104</span>
          <span class="mt-1 block text-sm text-slate-600">Consulta el IVA, los comprobantes y la compensación contable.</span>
        </a>
        <a routerLink="/retenciones" class="rounded-xl border border-slate-200 bg-white p-4 hover:border-sky-600">
          <span class="font-semibold text-slate-900">Retenciones</span>
          <span class="mt-1 block text-sm text-slate-600">Revisa los comprobantes emitidos y recibidos.</span>
        </a>
      </div>

      <section class="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6" aria-labelledby="laboratorio-sri">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 id="laboratorio-sri" class="text-lg font-semibold text-slate-900">Simulador de comprobantes</h2>
          <span class="rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-900">Ambiente de prueba</span>
        </div>
        <p class="text-sm text-slate-600">Usa escenarios ficticios. La prueba no emite comprobantes, no genera asientos y no se comunica con el SRI.</p>
        @if (error()) { <p role="alert" class="rounded-lg bg-red-50 p-3 text-sm text-red-800">{{ error() }}</p> }
        @if (estado(); as actual) {
          @if (!actual.simuladorHabilitado) {
            <p class="text-sm text-slate-600">El simulador está desactivado para esta empresa.
              @if (auth.esSuperadmin()) {
                <a routerLink="/mi-perfil" fragment="integraciones" class="font-medium text-sky-800 underline">Configurar en Mi perfil</a>
              }
            </p>
          } @else if (puedeSimular()) {
            <div class="flex flex-wrap items-end gap-3">
              <div class="w-full sm:w-64">
                <label for="sri-escenario" class="mb-1 block text-sm font-medium text-slate-700">Escenario</label>
                <select id="sri-escenario" #selector class="w-full rounded-lg border border-slate-300 bg-white p-2 text-sm" [disabled]="procesando()">
                  @for (escenario of escenarios; track escenario.valor) {
                    <option [value]="escenario.valor">{{ escenario.etiqueta }}</option>
                  }
                </select>
              </div>
              <button type="button" (click)="simular(selector.value)" [disabled]="procesando()"
                class="rounded-lg bg-[#163a5f] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                {{ procesando() ? 'Procesando…' : 'Ejecutar prueba' }}
              </button>
            </div>
          } @else {
            <p class="text-sm text-slate-600">El simulador está activo. Para ejecutar pruebas se requiere permiso de Contador.</p>
          }
        } @else if (!error()) {
          <div aria-label="Consultando el estado" role="status" class="h-8 w-40 animate-pulse rounded-md bg-slate-100 motion-reduce:animate-none"></div>
        }
        @if (resultado(); as respuesta) {
          <div role="status" class="rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-slate-800">
            <p class="font-semibold">Resultado simulado · {{ respuesta.resultado }}</p>
            <p>{{ respuesta.mensaje }}</p>
          </div>
        }
      </section>

      @if (estado()?.simuladorHabilitado && puedeSimular()) {
        @for (empresa of [auth.usuario()?.empresaId]; track empresa) {
          <app-comprobantes-prueba />
        }
      }
    </div>
  `,
})
export class SriComponent {
  readonly auth = inject(AuthService);
  private readonly api = inject(SriService);
  private readonly destroy = inject(DestroyRef);
  private readonly reloj = inject(RelojService);
  readonly estado = signal<EstadoSri | null>(null);
  readonly procesando = signal(false);
  readonly error = signal('');
  readonly resultado = signal<{ resultado: EscenarioSri; mensaje: string } | null>(null);
  readonly escenarios = ESCENARIOS;
  readonly puedeSimular = computed(() =>
    puedeAccederPorRol(this.auth.usuario(), ['CONTADOR'], false, true, this.reloj.ahora()));

  constructor() {
    this.api.estado().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: estado => this.estado.set(estado),
      error: () => this.error.set('No se pudo consultar el estado del simulador.'),
    });
  }

  simular(valor: string): void {
    const escenario = this.escenarios.find(opcion => opcion.valor === valor);
    if (!escenario || this.procesando() || !this.estado()?.simuladorHabilitado || !this.puedeSimular()) return;
    this.error.set('');
    this.resultado.set(null);
    this.procesando.set(true);
    this.api.simular(escenario.valor).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: resultado => {
        this.resultado.set(resultado);
        this.procesando.set(false);
      },
      error: () => {
        this.error.set('La prueba no pudo ejecutarse. Revisa si el simulador sigue habilitado para esta empresa.');
        this.procesando.set(false);
      },
    });
  }
}
