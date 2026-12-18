import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { catchError, merge, of, Subject, switchMap, timer } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { Asiento, AsientosService, EstadoAsiento } from '../asientos/asientos.service';

@Component({
  selector: 'app-asientos-operacion',
  imports: [CurrencyPipe, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './asientos-operacion.component.html',
})
export class AsientosOperacionComponent {
  private readonly auth = inject(AuthService);
  private readonly asientos = inject(AsientosService);
  private readonly recarga = new Subject<void>();
  readonly cargando = signal(true);
  readonly error = signal(false);
  readonly operacion = input.required<'COMPRA' | 'VENTA'>();
  readonly nombre = computed(() => this.operacion() === 'COMPRA' ? 'compra' : 'venta');
  readonly tercero = computed(() => this.operacion() === 'COMPRA' ? 'proveedor' : 'cliente');
  private readonly asientosCargados = signal<Asiento[]>([]);
  readonly consulta = signal('');
  readonly estado = signal('');
  readonly desde = signal('');
  readonly hasta = signal('');
  readonly rangoInvalido = computed(() => !!this.desde() && !!this.hasta() && this.desde() > this.hasta());
  readonly etiquetas: Record<EstadoAsiento, string> = {
    BORRADOR: 'Borrador',
    CONFIRMADO: 'Confirmado',
    ANULADO: 'Anulado',
  };
  readonly asientosFiltrados = computed(() => {
    if (this.rangoInvalido()) return [];
    const consulta = this.consulta().trim().toLocaleLowerCase('es');
    return this.asientosCargados().filter(asiento => {
      if (asiento.tipoOperacion !== this.operacion() || asiento.origen === 'REVERSION') return false;
      const fecha = asiento.fecha.slice(0, 10);
      if (this.estado() && asiento.estado !== this.estado()) return false;
      if ((this.desde() && fecha < this.desde()) || (this.hasta() && fecha > this.hasta())) return false;
      if (!consulta) return true;
      const terceros = (asiento.asientoDetalles ?? []).map(linea => linea[this.tercero()]);
      return [String(asiento.numero), asiento.glosa, ...terceros.flatMap(p => p ? [p.razonSocial, p.identificacion] : [])]
        .some(valor => valor.toLocaleLowerCase('es').includes(consulta));
    });
  });

  constructor() {
    merge(of(undefined), this.recarga, this.auth.empresaCambiando$).pipe(
      switchMap(() => {
        this.asientosCargados.set([]);
        this.cargando.set(true);
        this.error.set(false);
        // El aviso precede al reemplazo del token de la empresa activa.
        return timer(0).pipe(
          switchMap(() => this.asientos.listar()),
          catchError(() => {
            this.error.set(true);
            return of([]);
          }),
        );
      }),
      takeUntilDestroyed(),
    ).subscribe(asientos => {
      this.asientosCargados.set(asientos);
      this.cargando.set(false);
    });
  }

  actualizar(): void {
    this.recarga.next();
  }

  nombresTerceros(asiento: Asiento): string {
    const nombres = (asiento.asientoDetalles ?? []).flatMap(linea => {
      const tercero = linea[this.tercero()];
      return tercero ? [tercero.razonSocial] : [];
    });
    return [...new Set(nombres)].join(', ') || 'Sin ' + this.tercero() + ' vinculado';
  }
}
