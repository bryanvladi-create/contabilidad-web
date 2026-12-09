import { DecimalPipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, DestroyRef, effect, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { API_URL } from '../../core/api.config';
import { AuthService } from '../../core/auth.service';
import { RelojService } from '../../core/reloj.service';
import { puedeAccederPorRol } from '../../core/rol.guard';
import { formatearFechaCalendario } from '../../shared/fecha-calendario';

interface CuentaCompensacion {
  id: string;
  codigo: string;
  nombre: string;
  tipo: 'IVA_COMPRAS' | 'IVA_VENTAS';
  maximo: string;
}

interface AsientoCompensacion {
  numero: string;
  importe: string;
}

interface Compensacion {
  periodo: string;
  fecha: string;
  cuentas: CuentaCompensacion[];
  asiento: AsientoCompensacion | null;
}

@Component({
  selector: 'app-compensacion-iva',
  imports: [FormsModule, DecimalPipe, RouterLink],
  templateUrl: './compensacion-iva.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CompensacionIvaComponent {
  readonly periodo = input.required<string>();
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly url = API_URL + '/reportes/formulario-104/compensacion';

  readonly disponible = signal<Compensacion | null>(null);
  readonly estado = signal<'consultando' | 'guardando' | null>(null);
  readonly error = signal('');
  readonly puedeContabilizar = computed(() =>
    puedeAccederPorRol(this.auth.usuario(), ['CONTADOR'], false, true, this.reloj.ahora()));
  readonly compras = computed(() => this.disponible()?.cuentas.filter(cuenta => cuenta.tipo === 'IVA_COMPRAS') ?? []);
  readonly ventas = computed(() => this.disponible()?.cuentas.filter(cuenta => cuenta.tipo === 'IVA_VENTAS') ?? []);

  comprasId = '';
  ventasId = '';
  importe = '';
  readonly formatearFecha = formatearFechaCalendario;

  constructor() {
    effect(() => {
      this.periodo();
      this.auth.usuario()?.empresaId;
      this.disponible.set(null);
      this.estado.set(null);
      this.error.set('');
      this.comprasId = '';
      this.ventasId = '';
      this.importe = '';
    });
  }

  consultar(): void {
    if (!this.puedeContabilizar() || this.estado()) return;
    const periodo = this.periodo();
    const empresa = this.auth.usuario()?.empresaId;
    this.error.set('');
    this.estado.set('consultando');
    this.http.get<Compensacion>(this.url, { params: { periodo } })
      .pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
        next: disponible => {
          if (!this.contextoVigente(periodo, empresa)) return;
          this.disponible.set(disponible);
          const compras = this.compras();
          const ventas = this.ventas();
          this.comprasId = compras.length === 1 ? compras[0].id : '';
          this.ventasId = ventas.length === 1 ? ventas[0].id : '';
          this.importe = '';
          this.estado.set(null);
        },
        error: error => { if (this.contextoVigente(periodo, empresa)) this.informar(error); },
      });
  }

  maximo(): number {
    const compras = this.compras().find(cuenta => cuenta.id === this.comprasId);
    const ventas = this.ventas().find(cuenta => cuenta.id === this.ventasId);
    return Math.min(Number(compras?.maximo ?? 0), Number(ventas?.maximo ?? 0));
  }

  importeValido(): number | null {
    const texto = this.importe.trim().replace(',', '.');
    if (!/^\d{1,12}(?:\.\d{1,2})?$/.test(texto)) return null;
    const importe = Number(texto);
    return importe > 0 && importe <= this.maximo() ? importe : null;
  }

  confirmar(): void {
    const importe = this.importeValido();
    const datos = this.disponible();
    if (!this.puedeContabilizar() || this.estado() || !datos || datos.asiento || importe === null) return;
    const periodo = this.periodo();
    const empresa = this.auth.usuario()?.empresaId;
    if (datos.periodo !== periodo) return;
    this.error.set('');
    this.estado.set('guardando');
    this.http.post<AsientoCompensacion>(this.url, {
      periodo, comprasId: this.comprasId, ventasId: this.ventasId, importe: importe.toFixed(2),
    }).pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: asiento => {
        if (!this.contextoVigente(periodo, empresa)) return;
        this.disponible.set({ ...datos, asiento });
        this.estado.set(null);
      },
      error: error => { if (this.contextoVigente(periodo, empresa)) this.informar(error); },
    });
  }

  private contextoVigente(periodo: string, empresa: string | null | undefined): boolean {
    return periodo === this.periodo() && empresa === this.auth.usuario()?.empresaId;
  }

  private informar(error: HttpErrorResponse): void {
    const mensaje = error.error?.message;
    this.error.set(typeof mensaje === 'string' ? mensaje : 'No se pudo completar la compensación de IVA.');
    this.estado.set(null);
  }
}
