import { CurrencyPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { ComprobantePrueba, ESCENARIOS, SriService } from './sri.service';

@Component({
  selector: 'app-comprobantes-prueba',
  imports: [CurrencyPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section aria-labelledby="comprobantes-prueba" class="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6">
      <header>
        <h2 id="comprobantes-prueba" class="text-lg font-semibold text-slate-900">Facturas y notas de crédito de prueba</h2>
        <p class="mt-1 text-sm text-slate-600">Simulación local, sin firma ni envío al SRI.</p>
      </header>

      <div class="flex flex-wrap items-end gap-3">
        <label class="grid gap-1 text-sm font-medium">Respuesta simulada
          <select #respuesta class="rounded-lg border border-slate-300 bg-white p-2" [disabled]="ocupado()">
            @for (opcion of escenarios; track opcion.valor) {
              <option [value]="opcion.valor">{{ opcion.etiqueta }}</option>
            }
          </select>
        </label>
        <button type="button" (click)="cargar()" [disabled]="ocupado()"
          class="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:opacity-50">Actualizar documentos</button>
      </div>
      @if (error()) { <p role="alert" class="rounded-lg bg-red-50 p-3 text-sm text-red-800">{{ error() }}</p> }
      @if (ocupado()) { <p role="status" class="text-sm text-slate-600">Consultando comprobantes…</p> }
      @if (documentos().length) {
        <div class="overflow-x-auto">
          <table class="w-full min-w-[39rem] text-left text-sm">
            <thead class="border-b border-slate-200 text-slate-600">
              <tr><th scope="col" class="p-2">Documento</th><th scope="col" class="p-2">Fecha</th>
                <th scope="col" class="p-2">Total</th><th scope="col" class="p-2">Estado simulado</th>
                <th scope="col" class="p-2">Acción</th></tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              @for (doc of documentos(); track doc.id) {
                <tr>
                  <td class="p-2">
                    <p class="font-medium">{{ doc.tipo === 'FACTURA' ? 'Factura' : 'Nota de crédito' }} · {{ doc.documento }}</p>
                    <p class="text-slate-500">Asiento #{{ doc.asiento }}@if (doc.facturaOriginal) { · Factura {{ doc.facturaOriginal }}}</p>
                  </td>
                  <td class="p-2">{{ doc.fecha }}</td>
                  <td class="p-2 whitespace-nowrap">{{ doc.total | currency:'USD':'code' }}</td>
                  <td class="p-2">{{ estados[doc.estado] }}</td>
                  <td class="p-2">
                    @if (doc.estado !== 'AUTORIZADO') {
                      @if (doc.puedeProcesar) {
                        <button type="button" [disabled]="ocupado()" (click)="procesar(doc, respuesta.value)"
                          class="rounded-lg bg-[#163a5f] px-3 py-2 font-semibold text-white disabled:opacity-50">
                          {{ doc.estado === 'SIN_PROCESAR' ? 'Simular comprobante' : 'Simular reintento' }}
                        </button>
                      } @else {
                        <span class="text-slate-600">Autoriza primero la factura original.</span>
                      }
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      } @else if (!ocupado() && !error()) {
        <p class="text-sm text-slate-600">No hay ventas ni devoluciones de venta confirmadas en ambiente de pruebas.</p>
      }
    </section>
  `,
})
export class ComprobantesPruebaComponent {
  private readonly api = inject(SriService);
  private readonly destroy = inject(DestroyRef);
  readonly documentos = signal<ComprobantePrueba[]>([]);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly escenarios = ESCENARIOS;
  readonly estados = { SIN_PROCESAR: 'Sin procesar', AUTORIZADO: 'Autorizado', PENDIENTE: 'Pendiente', RECHAZADO: 'Rechazado' };

  constructor() {
    this.cargar();
  }

  cargar() {
    this.error.set('');
    this.ocupado.set(true);
    this.api.comprobantesPrueba().pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.ocupado.set(false)),
    ).subscribe({
      next: documentos => this.documentos.set(documentos),
      error: e => this.error.set(e?.error?.message || 'No se pudieron consultar los comprobantes de prueba.'),
    });
  }

  procesar(doc: ComprobantePrueba, valor: string) {
    const escenario = this.escenarios.find(item => item.valor === valor)?.valor;
    if (!escenario || this.ocupado()) return;
    this.error.set('');
    this.ocupado.set(true);
    this.api.procesarComprobantePrueba(doc.tipo, doc.id, escenario)
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: () => this.cargar(),
        error: e => {
          this.error.set(e?.error?.message || 'No se pudo simular el comprobante.');
          this.ocupado.set(false);
        },
      });
  }
}
