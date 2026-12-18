import { DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin } from 'rxjs';
import { API_URL } from '../../core/api.config';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import { PlanCuenta, PlanCuentasService } from '../plan-cuentas/plan-cuentas.service';

interface Contabilizacion { desde: string; inventario: string; costo: string; diferencias: string }

@Component({
  selector: 'app-contabilizacion-inventario',
  imports: [DatePipe, FormsModule, RouterLink],
  templateUrl: './contabilizacion.component.html',
  styleUrl: '../compras/facturas-compra.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ContabilizacionComponent {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly destroy = inject(DestroyRef);
  private readonly ruta = API_URL + '/inventario/contabilizacion';
  readonly config = signal<Contabilizacion | null>(null);
  readonly cuentas = signal<PlanCuenta[]>([]);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly error = signal('');
  readonly puedeEditar = computed(() => puedeEditar(this.auth.usuario(), 'inventario.escribir', this.reloj.ahora()));
  readonly campos = [
    { id: 'inventario', nombre: 'Cuenta de Inventarios', codigo: '1.01.04', tipo: 'ACTIVO' },
    { id: 'costo', nombre: 'Cuenta de Costo de ventas', codigo: '5.01', tipo: 'GASTO' },
    { id: 'diferencias', nombre: 'Cuenta para diferencias en devoluciones a proveedores', codigo: '5.02', tipo: 'GASTO' },
  ] as const;
  datos: Contabilizacion = { desde: '', inventario: '', costo: '', diferencias: '' };
  confirmacion = false;

  constructor() {
    forkJoin({
      config: this.http.get<Contabilizacion | null>(this.ruta),
      cuentas: inject(PlanCuentasService).listar(),
    }).pipe(takeUntilDestroyed()).subscribe({
      next: ({ config, cuentas }) => {
        this.config.set(config);
        this.cuentas.set(cuentas);
        this.cargando.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.cargando.set(false);
        this.mostrarError(error);
      },
    });
  }

  cuentasPara(codigo: string, tipo: string): PlanCuenta[] {
    return this.cuentas().filter(c => c.activo && c.aceptaMovimiento && c.tipo === tipo &&
      c.naturaleza === 'DEUDORA' && !c.tipoCuentaIva && !c.tipoCuentaReporte && !c.esActivoFijo &&
      (c.codigo === codigo || c.codigo.startsWith(codigo + '.')));
  }

  cuenta(id: string): string {
    const cuenta = this.cuentas().find(c => c.id === id);
    return cuenta ? cuenta.codigo + ' · ' + cuenta.nombre : id;
  }

  activar(): void {
    if (!this.puedeEditar() || this.guardando() || this.config() || !this.confirmacion) return;
    this.error.set('');
    this.guardando.set(true);
    this.http.post<Contabilizacion>(this.ruta, this.datos).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: config => {
        this.config.set(config);
        this.guardando.set(false);
      },
      error: (error: HttpErrorResponse) => {
        this.guardando.set(false);
        this.mostrarError(error);
      },
    });
  }

  private mostrarError(error: HttpErrorResponse): void {
    const mensaje = error.error?.message;
    this.error.set(Array.isArray(mensaje) ? mensaje.join(' ') :
      mensaje || 'No se pudo consultar la contabilización. Comprueba que la API use el esquema 2.2.9.');
  }
}
