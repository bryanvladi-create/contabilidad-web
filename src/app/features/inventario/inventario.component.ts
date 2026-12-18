import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { Observable, Subject, catchError, of, switchMap, timer } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import { DatosProducto, FacturaInventario, InventarioService, Kardex, Producto } from './inventario.service';

const nuevoProducto = (): DatosProducto => ({ codigo: '', nombre: '', unidad: '', activo: true });

@Component({
  selector: 'app-inventario',
  imports: [CurrencyPipe, DatePipe, DecimalPipe, FormsModule, RouterLink],
  templateUrl: './inventario.component.html',
  styleUrl: '../compras/facturas-compra.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class InventarioComponent {
  private readonly api = inject(InventarioService);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly ruta = inject(ActivatedRoute);
  private readonly destroy = inject(DestroyRef);
  private readonly consultaKardex = new Subject<string>();
  private contexto = 0;

  readonly vistaKardex = this.ruta.snapshot.data['vista'] === 'kardex';
  readonly puedeEscribir = computed(() => puedeEditar(this.auth.usuario(), 'inventario.escribir', this.reloj.ahora()));
  readonly catalogo = signal<Producto[]>([]);
  readonly activos = computed(() => this.catalogo().filter(p => p.activo));
  readonly busqueda = signal('');
  readonly visibles = computed(() => {
    const busqueda = this.busqueda().trim().toLowerCase();
    return this.catalogo().filter(p => p.codigo.toLowerCase().includes(busqueda) || p.nombre.toLowerCase().includes(busqueda));
  });
  readonly productoId = signal('');
  readonly kardex = signal<Kardex | null>(null);
  readonly desde = signal('');
  readonly hasta = signal('');
  readonly movimientos = computed(() => (this.kardex()?.movimientos ?? []).filter(m =>
    (!this.desde() || m.fecha >= this.desde()) && (!this.hasta() || m.fecha <= this.hasta())));
  readonly etiquetas = {
    COMPRA: 'Compra', VENTA: 'Venta',
    DEVOLUCION_COMPRA: 'Devolución de compra', DEVOLUCION_VENTA: 'Devolución de venta',
  };
  readonly cargando = signal(true);
  readonly cargandoKardex = signal(false);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly aviso = signal('');
  readonly editando = signal(false);
  idEditado?: string;
  datos = nuevoProducto();
  numero = '';
  readonly facturas = signal<FacturaInventario[] | null>(null);
  readonly facturaId = signal('');
  readonly factura = computed(() => this.facturas()?.find(f => f.id === this.facturaId()));
  readonly indice = signal<number | null>(null);
  productoVinculado = '';

  constructor() {
    this.consultaKardex.pipe(switchMap(id => {
      this.kardex.set(null);
      this.cargandoKardex.set(!!id);
      return id ? this.api.kardex(id).pipe(catchError((err: HttpErrorResponse) => {
        this.mostrarError(err);
        return of(null);
      })) : of(null);
    }), takeUntilDestroyed()).subscribe(kardex => {
      this.kardex.set(kardex);
      this.cargandoKardex.set(false);
    });
    this.auth.empresaCambiando$.pipe(switchMap(() => {
      this.contexto++;
      this.cargando.set(true);
      this.ocupado.set(false);
      this.catalogo.set([]);
      this.editando.set(false);
      this.error.set('');
      this.aviso.set('');
      this.seleccionar('');
      this.numero = '';
      this.facturas.set(null);
      this.elegirFactura('');
      return timer(0);
    }), takeUntilDestroyed()).subscribe(() => this.cargarCatalogo());
    this.cargarCatalogo(this.ruta.snapshot.queryParamMap.get('producto') ?? '');
  }

  editar(producto?: Producto): void {
    this.error.set('');
    this.aviso.set('');
    this.idEditado = producto?.id;
    this.datos = producto ? { codigo: producto.codigo, nombre: producto.nombre, unidad: producto.unidad, activo: producto.activo } :
      nuevoProducto();
    this.editando.set(true);
  }

  guardar(): void {
    this.ejecutar(this.api.guardar({ ...this.datos, codigo: this.datos.codigo.trim() }, this.idEditado), producto => {
      this.catalogo.update(lista => [...lista.filter(p => p.id !== producto.id), producto]
        .sort((a, b) => a.codigo.localeCompare(b.codigo)));
      this.editando.set(false);
      this.aviso.set('Producto guardado.');
    });
  }

  seleccionar(id: string): void {
    this.error.set('');
    this.productoId.set(id);
    this.consultaKardex.next(id);
  }

  buscarFactura(): void {
    this.facturas.set(null);
    this.elegirFactura('');
    this.ejecutar(this.api.facturas(this.numero.trim()), facturas => {
      this.facturas.set(facturas);
      if (facturas.length === 1) this.elegirFactura(facturas[0].id);
    });
  }

  elegirFactura(id: string): void {
    this.facturaId.set(id);
    this.indice.set(null);
    this.productoVinculado = '';
  }

  vinculado(indice: number): string {
    const id = this.factura()?.productos.find(p => p.indice === indice)?.productoId;
    return id ? this.catalogo().find(p => p.id === id)?.codigo ?? 'Vinculado' : '';
  }

  vincular(): void {
    const factura = this.factura();
    const indice = this.indice();
    if (!factura || indice === null || !this.productoVinculado) return;
    this.ejecutar(this.api.vincular(factura, indice, this.productoVinculado), ({ productoId }) => {
      this.facturas.update(lista => lista?.map(f => f.id === factura.id
        ? { ...f, productos: [...f.productos, { indice, productoId }] } : f) ?? null);
      this.indice.set(null);
      this.productoVinculado = '';
      this.aviso.set('Línea vinculada. El kardex incluye la factura y sus devoluciones registradas.');
      this.seleccionar(productoId);
    });
  }

  private cargarCatalogo(inicial = ''): void {
    const contexto = this.contexto;
    this.api.productos().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: lista => {
        if (contexto !== this.contexto) return;
        this.catalogo.set(lista);
        this.cargando.set(false);
        if (this.vistaKardex && lista.some(p => p.id === inicial)) this.seleccionar(inicial);
      },
      error: (err: HttpErrorResponse) => {
        if (contexto !== this.contexto) return;
        this.cargando.set(false);
        this.mostrarError(err);
      },
    });
  }

  private ejecutar<T>(peticion: Observable<T>, resultado: (dato: T) => void): void {
    if (this.ocupado() || !this.puedeEscribir()) return;
    const contexto = this.contexto;
    this.ocupado.set(true);
    this.error.set('');
    this.aviso.set('');
    peticion.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: dato => {
        if (contexto !== this.contexto) return;
        this.ocupado.set(false);
        resultado(dato);
      },
      error: (err: HttpErrorResponse) => {
        if (contexto !== this.contexto) return;
        this.ocupado.set(false);
        this.mostrarError(err);
      },
    });
  }

  private mostrarError(err: HttpErrorResponse): void {
    const mensaje = err.error?.message;
    this.error.set(err.status >= 500 || err.status === 0
      ? 'No se pudo consultar Inventario. Comprueba que la API esté activa y use el esquema 2.2.8.'
      : Array.isArray(mensaje) ? mensaje.join(' ') : mensaje || 'No se pudo completar la operación.');
  }
}
