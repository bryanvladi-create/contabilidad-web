import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import { AsientosOperacionComponent } from '../operaciones/asientos-operacion.component';

import { FacturasVentaComponent } from './facturas-venta.component';

@Component({
  selector: 'app-ventas',
  imports: [RouterLink, AsientosOperacionComponent, FacturasVentaComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-5">
      <header class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 class="text-xl font-semibold text-slate-900">Ventas</h1>
          <p class="mt-1 text-sm text-slate-600">Facturas, cobros y asientos de venta de la empresa activa.</p>
        </div>
        @if (vista() === 'asientos' && puedeRegistrar()) {
          <a routerLink="/libro-diario" [queryParams]="{ prepararVenta: '1' }"
             class="rounded-lg bg-institucional px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700">Registrar venta</a>
        }
      </header>
      <div class="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-slate-200 bg-white p-1" aria-label="Vistas de ventas">
        <button type="button" [attr.aria-pressed]="vista() === 'facturas'" (click)="vista.set('facturas')"
          class="rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 aria-pressed:bg-institucional aria-pressed:text-white">Facturas</button>
        <button type="button" [attr.aria-pressed]="vista() === 'asientos'" (click)="vista.set('asientos')"
          class="rounded-lg px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 aria-pressed:bg-institucional aria-pressed:text-white">Asientos de venta</button>
      </div>
      @if (vista() === 'facturas') {
        <app-facturas-venta />
      } @else {
        <app-asientos-operacion operacion="VENTA" />
      }
    </div>
  `,
})
export class VentasComponent {
  readonly vista = signal<'facturas' | 'asientos'>('facturas');
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  readonly puedeRegistrar = computed(() => puedeEditar(this.auth.usuario(), 'asientos.crear', this.reloj.ahora()));
}
