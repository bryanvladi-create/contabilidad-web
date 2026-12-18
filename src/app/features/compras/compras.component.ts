import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import { AsientosOperacionComponent } from '../operaciones/asientos-operacion.component';
import { FacturasCompraComponent } from './facturas-compra.component';

@Component({
  selector: 'app-compras',
  imports: [RouterLink, AsientosOperacionComponent, FacturasCompraComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './compras.component.html',
})
export class ComprasComponent {
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  readonly puedeRegistrar = computed(() => puedeEditar(this.auth.usuario(), 'asientos.crear', this.reloj.ahora()));
  readonly vista = signal<'facturas' | 'asientos'>('facturas');
}
