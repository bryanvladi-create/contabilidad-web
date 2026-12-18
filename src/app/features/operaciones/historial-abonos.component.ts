import { CurrencyPipe, DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export interface AbonoFactura {
  id: string;
  fecha: string;
  importe: string;
  referencia: string;
  numeroAsiento: string;
  formaPagoNombre?: string | null;
  saldoAnterior: string;
  saldoDespues: string;
}

@Component({
  selector: 'app-historial-abonos',
  imports: [CurrencyPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (abonos().length) {
      <section class="space-y-2" [attr.aria-label]="titulo()">
        <h3 class="font-semibold text-slate-900">{{ titulo() }}</h3>
        <ul class="space-y-2">
          @for (abono of abonos(); track abono.id) {
            <li class="space-y-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
              <p class="break-words text-xs text-slate-600">
                {{ abono.fecha | date:'dd/MM/yyyy':'UTC' }} · Asiento #{{ abono.numeroAsiento }} ·
                {{ abono.formaPagoNombre ?? 'Sin forma de pago registrada' }}
                @if (abono.referencia) { · {{ abono.referencia }} }
              </p>
              <dl class="grid grid-cols-3 gap-x-2 gap-y-1 tabular-nums">
                <div>
                  <dt class="text-xs text-slate-600">Saldo antes del abono</dt>
                  <dd>{{ abono.saldoAnterior | currency:'USD':'code':'1.2-2' }}</dd>
                </div>
                <div>
                  <dt class="text-xs text-slate-600">{{ etiquetaImporte() }}</dt>
                  <dd>{{ abono.importe | currency:'USD':'code':'1.2-2' }}</dd>
                </div>
                <div>
                  <dt class="text-xs text-slate-600">Saldo después del abono</dt>
                  <dd class="font-semibold text-slate-900">{{ abono.saldoDespues | currency:'USD':'code':'1.2-2' }}</dd>
                </div>
              </dl>
            </li>
          }
        </ul>
      </section>
    }
  `,
})
export class HistorialAbonosComponent {
  readonly abonos = input.required<AbonoFactura[]>();
  readonly titulo = input.required<string>();
  readonly etiquetaImporte = input.required<string>();
}
