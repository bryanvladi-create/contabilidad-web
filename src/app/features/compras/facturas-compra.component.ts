import { AbonoFactura, HistorialAbonosComponent } from '../operaciones/historial-abonos.component';
import { FormaPago, FormasPagoService } from '../formas-pago/formas-pago.service';
import { InventarioService, Producto } from '../inventario/inventario.service';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, merge, Observable, of, Subject, switchMap, timer } from 'rxjs';
import { API_URL } from '../../core/api.config';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import { PlanCuenta, PlanCuentasService } from '../plan-cuentas/plan-cuentas.service';
import { Proveedor, ProveedoresService } from '../proveedores/proveedores.service';
import { FacturaXml, leerFacturaXml, LineaCompra } from './compra-xml';

interface RetencionDisponible { id: string; numero: string; fecha: string; numeroAsiento: string }

interface Factura {
  id: string;
  numero: string;
  fecha: string;
  vencimiento: string | null;
  descripcion: string;
  ambiente: number;
  autorizacion: string | null;
  origen: string;
  proveedor: { razonSocial: string; identificacion: string };
  numeroAsiento: string;
  subtotal: string;
  iva: string;
  total: string;
  pagado: string;
  saldo: string;
  devuelto?: string;
  reembolsado?: string;
  estadoPago: 'PENDIENTE' | 'PARCIAL' | 'PAGADO' | 'DEVUELTO';
  lineas: LineaCompra[];
  devolucionAplicada: string;
  pagos: AbonoFactura[];
  retencionAplicada: string;
  retenciones: { numero: string; fecha: string; importe: string; numeroAsiento: string }[];
}
const lineaVacia = (): LineaCompra => ({ descripcion: '', cantidad: '1', base: 0, iva: 0 });
const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const nuevo = () => ({ proveedorId: '', numero: '', ambiente: 2, autorizacion: '', fecha: hoy(), vencimiento: '',
  descripcion: '', cuentaCompraId: '', cuentaCxPId: '', cuentaIvaId: '', lineas: [lineaVacia()] });

@Component({
  selector: 'app-facturas-compra',
  imports: [CurrencyPipe, DatePipe, FormsModule, RouterLink, HistorialAbonosComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './facturas-compra.component.html',
  styleUrl: './facturas-compra.component.css',
})
export class FacturasCompraComponent {
  private readonly http = inject(HttpClient);
  private readonly formasApi = inject(FormasPagoService);
  private readonly inventarioApi = inject(InventarioService);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly cuentasApi = inject(PlanCuentasService);
  private readonly proveedoresApi = inject(ProveedoresService);
  private readonly destroy = inject(DestroyRef);
  private readonly recarga = new Subject<void>();
  private version = 0;
  private readonly url = API_URL + '/compras';

  readonly puedeRegistrar = computed(() => puedeEditar(this.auth.usuario(), 'asientos.crear', this.reloj.ahora()));
  readonly facturas = signal<Factura[]>([]);
  readonly proveedores = signal<Proveedor[]>([]);
  readonly cuentas = signal<PlanCuenta[]>([]);
  readonly formas = signal<FormaPago[]>([]);
  readonly productos = signal<Producto[]>([]);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly errorCarga = signal('');
  readonly mensaje = signal('');
  readonly error = signal('');
  readonly editor = signal(false);
  readonly xml = signal<FacturaXml | null>(null);
  readonly archivoXml = signal('');
  readonly leyendoXml = signal(false);
  readonly aplicandoRetencion = signal<Factura | null>(null);
  readonly retencionesDisponibles = signal<RetencionDisponible[]>([]);
  retencionId = '';
  readonly pagando = signal<Factura | null>(null);
  readonly buscar = signal('');
  readonly estado = signal('');
  readonly etiquetas = { PENDIENTE: 'Pendiente', PARCIAL: 'Pago parcial', PAGADO: 'Pagado', DEVUELTO: 'Devuelto' };
  readonly cuentasCompra = computed(() => this.cuentas().filter(c => ['ACTIVO', 'GASTO'].includes(c.tipo) &&
    c.naturaleza === 'DEUDORA' && !c.tipoCuentaReporte && !c.tipoCuentaIva));
  readonly cuentasIva = computed(() => this.cuentas().filter(c => c.tipoCuentaIva === 'IVA_COMPRAS' && c.tipo === 'ACTIVO' && c.naturaleza === 'DEUDORA'));
  readonly cuentasCxP = computed(() => this.cuentas().filter(c => c.tipoCuentaReporte === 'CXP' && c.tipo === 'PASIVO' && c.naturaleza === 'ACREEDORA'));
  readonly cuentasPago = computed(() => this.cuentasCompra().filter(c => c.tipo === 'ACTIVO' && !c.esActivoFijo));
  readonly filtradas = computed(() => {
    const texto = this.buscar().trim().toLowerCase();
    return this.facturas().filter(f => (!this.estado() || f.estadoPago === this.estado()) &&
      [f.numero, f.proveedor.razonSocial, f.proveedor.identificacion].some(v => v.toLowerCase().includes(texto)));
  });
  factura = nuevo();
  pago = { operacionId: '', fecha: '', importe: 0, cuentaPagoId: '', referencia: '', formaPagoId: '' };

  constructor() {
    merge(of(undefined), this.recarga, this.auth.empresaCambiando$).pipe(
      switchMap(() => {
        this.cerrar();
        this.mensaje.set('');
        this.facturas.set([]);
        this.proveedores.set([]);
        this.cuentas.set([]);
        this.productos.set([]);
        this.formas.set([]);
        this.errorCarga.set('');
        this.cargando.set(true);
        return timer(0).pipe(switchMap(() => forkJoin({
          facturas: this.http.get<Factura[]>(this.url),
          proveedores: this.puedeRegistrar() ? this.proveedoresApi.listar() : of([] as Proveedor[]),
          formas: this.puedeRegistrar() ? this.formasApi.listar() : of([] as FormaPago[]),
          productos: this.puedeRegistrar() ? this.inventarioApi.productos().pipe(catchError(() => of([]))) : of([]),
          cuentas: this.puedeRegistrar() ? this.cuentasApi.listar() : of([] as PlanCuenta[]),
        })), catchError((err: HttpErrorResponse) => {
          this.errorCarga.set(err.status === 500 ? 'Comprueba que la API use el esquema SQL 2.2.10.' :
            'No se pudieron cargar las facturas de compra.');
          return of(null);
        }));
      }), takeUntilDestroyed(),
    ).subscribe(datos => {
      this.cargando.set(false);
      if (!datos) return;
      this.facturas.set(datos.facturas);
      this.proveedores.set(datos.proveedores.filter(p => p.activo));
      this.cuentas.set(datos.cuentas.filter(c => c.activo && c.aceptaMovimiento));
      this.formas.set(datos.formas.filter(p => p.activo));
      this.productos.set(datos.productos.filter(p => p.activo));
    });
  }

  get iva(): number {
    return this.factura.lineas.reduce((s, l) => s + Math.round((l.iva ?? 0) * 100), 0) / 100;
  }

  get total(): number {
    return this.factura.lineas.reduce((s, l) => s + Math.round((l.base ?? 0) * 100) + Math.round((l.iva ?? 0) * 100), 0) / 100;
  }

  get saldoPago(): number { return Number(this.pagando()?.saldo ?? 0); }

  actualizar(): void { this.recarga.next(); }

  abrir(): void {
    this.cerrar();
    this.mensaje.set('');
    this.factura = nuevo();
    this.editor.set(true);
  }

  cerrar(): void {
    this.version++;
    this.editor.set(false);
    this.xml.set(null);
    this.archivoXml.set('');
    this.leyendoXml.set(false);
    this.pagando.set(null);
    this.aplicandoRetencion.set(null);
    this.retencionesDisponibles.set([]);
    this.retencionId = '';
    this.error.set('');
    this.guardando.set(false);
  }

  agregarLinea(): void { this.factura.lineas.push(lineaVacia()); }

  async importar(evento: Event): Promise<void> {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0];
    input.value = '';
    if (!archivo || !this.puedeRegistrar() || this.guardando() || this.leyendoXml()) return;
    const version = ++this.version;
    this.error.set('');
    this.leyendoXml.set(true);
    try {
      if (archivo.size > 1024 * 1024) throw new Error('El XML supera 1 MiB.');
      const xml = leerFacturaXml(await archivo.text());
      if (version !== this.version) return;
      const empresa = this.auth.empresas().find(e => e.id === this.auth.usuario()?.empresaId);
      if (!empresa || xml.receptor !== empresa.ruc) throw new Error('El comprador del XML debe ser la empresa activa.');
      const proveedor = this.proveedores().find(p => p.identificacion === xml.emisor);
      if (!proveedor) throw new Error('Registra primero al proveedor emisor en Terceros → Proveedores.');
      const { numero, fecha, ambiente, autorizacion, lineas } = xml;
      this.factura = { ...nuevo(), numero, fecha, ambiente, autorizacion, lineas, proveedorId: proveedor.id,
        cuentaCompraId: this.factura.cuentaCompraId, cuentaCxPId: this.factura.cuentaCxPId,
        cuentaIvaId: this.factura.cuentaIvaId,
        descripcion: 'Factura de ' + proveedor.razonSocial.slice(0, 285) };
      this.xml.set(xml);
      this.archivoXml.set(archivo.name);
    } catch (error) {
      if (version === this.version) this.error.set(error instanceof Error ? error.message : 'No se pudo leer el XML.');
    } finally {
      if (version === this.version) this.leyendoXml.set(false);
    }
  }

  guardar(): void {
    if (!this.editor() || this.guardando() || this.leyendoXml() || !this.puedeRegistrar()) return;
    const { autorizacion, vencimiento, cuentaIvaId, ...factura } = this.factura;
    const xml = this.xml();
    this.enviar(this.http.post<Factura>(this.url, {
      ...factura, lineas: factura.lineas.map(({ productoId, ...linea }) => ({ ...linea, ...(productoId && { productoId }) })),
      total: this.total, origen: xml ? 'XML' : 'MANUAL',
      ...(autorizacion.trim() && { autorizacion: autorizacion.trim() }),
      ...(vencimiento && { vencimiento }), ...(this.iva && cuentaIvaId && { cuentaIvaId }),
      ...(xml && { emisor: xml.emisor, receptor: xml.receptor }),
    }), f => 'Factura registrada. Asiento #' + f.numeroAsiento + '.');
  }

  abrirPago(factura: Factura): void {
    this.cerrar();
    this.mensaje.set('');
    this.pago = { operacionId: crypto.randomUUID(), fecha: hoy(), importe: Number(factura.saldo), cuentaPagoId: '', referencia: '', formaPagoId: '' };
    this.pagando.set(factura);
  }

  registrarPago(): void {
    const factura = this.pagando();
    if (!factura || this.guardando() || !this.puedeRegistrar()) return;
    const { formaPagoId, ...datos } = this.pago;
    this.enviar(this.http.post<Factura>(this.url + '/' + factura.id + '/pagos',
      { ...datos, ...(formaPagoId && { formaPagoId }) }),
      f => 'Pago registrado. Saldo de la factura ' + f.numero + ': USD ' +
        new Intl.NumberFormat('es-EC', { minimumFractionDigits: 2 }).format(Number(f.saldo)) + '.');
  }

  abrirRetenciones(factura: Factura): void {
    this.cerrar();
    this.mensaje.set('');
    this.aplicandoRetencion.set(factura);
    const version = this.version;
    this.guardando.set(true);
    this.http.get<RetencionDisponible[]>(this.url + '/' + factura.id + '/retenciones-disponibles')
      .pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: retenciones => {
          if (version !== this.version) return;
          this.guardando.set(false);
          this.retencionesDisponibles.set(retenciones);
        },
        error: () => {
          if (version !== this.version) return;
          this.guardando.set(false);
          this.error.set('No se pudieron consultar las retenciones.');
        },
      });
  }

  aplicarRetencion(): void {
    const factura = this.aplicandoRetencion();
    if (!factura || !this.retencionId || this.guardando() || !this.puedeRegistrar()) return;
    this.enviar(this.http.post<Factura>(this.url + '/' + factura.id + '/retenciones', { retencionId: this.retencionId }),
      f => 'Retención aplicada a la factura ' + f.numero + '.');
  }

  private enviar(solicitud: Observable<Factura>, mensaje: (factura: Factura) => string): void {
    const version = this.version;
    this.error.set('');
    this.guardando.set(true);
    solicitud.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: factura => {
        if (version !== this.version) return;
        this.facturas.update(lista => [factura, ...lista.filter(f => f.id !== factura.id)]);
        this.cerrar();
        this.mensaje.set(mensaje(factura));
      },
      error: (err: HttpErrorResponse) => {
        if (version !== this.version) return;
        this.guardando.set(false);
        const texto = err.error?.message;
        this.error.set(Array.isArray(texto) ? texto.join(' ') :
          typeof texto === 'string' ? texto : 'No se pudo guardar. Verifica el estado antes de volver a intentarlo.');
      },
    });
  }
}
