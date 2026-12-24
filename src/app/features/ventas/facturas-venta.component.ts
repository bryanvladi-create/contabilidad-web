import { TARIFAS_XML_SRI } from '../operaciones/catalogo-fiscal-sri';
import { SriService } from '../sri/sri.service';
import { XmlFirmadoPruebaComponent } from '../operaciones/xml-firmado-prueba.component';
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
import { Cliente, ClientesService } from '../clientes/clientes.service';
interface LineaVenta {
  productoId?: string;
  codigoIvaSri?: string;
  descripcion: string;
  cantidad: string;
  base: number;
  iva: number;
}

interface RetencionDisponible { id: string; numero: string; fecha: string; numeroAsiento: string }

interface Factura {
  id: string;
  numero: string;
  fecha: string;
  vencimiento: string | null;
  descripcion: string;
  ambiente: number;
  autorizacion: string | null;
  emisionRealArchivada?: boolean;
  cliente: { razonSocial: string; identificacion: string };
  numeroAsiento: string;
  subtotal: string;
  iva: string;
  total: string;
  cobrado: string;
  saldo: string;
  devuelto?: string;
  reembolsado?: string;
  estadoCobro: 'PENDIENTE' | 'PARCIAL' | 'COBRADO' | 'DEVUELTO';
  lineas: LineaVenta[];
  devolucionAplicada: string;
  cobros: AbonoFactura[];
  retencionAplicada: string;
  retenciones: { numero: string; fecha: string; importe: string; numeroAsiento: string }[];
}
const lineaVacia = (): LineaVenta => ({ descripcion: '', cantidad: '1', base: 0, iva: 0 });
const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const nuevo = () => ({ clienteId: '', numero: '', serieSri: '001-001', ambiente: 2, autorizacion: '', fecha: hoy(), vencimiento: '',
  descripcion: '', cuentaVentaId: '', cuentaCxCId: '', cuentaIvaId: '', lineas: [lineaVacia()] });

@Component({
  selector: 'app-facturas-venta',
  imports: [XmlFirmadoPruebaComponent, CurrencyPipe, DatePipe, FormsModule, RouterLink, HistorialAbonosComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './facturas-venta.component.html',
  styleUrl: '../compras/facturas-compra.component.css',
})
export class FacturasVentaComponent {
  private readonly sri = inject(SriService);
  private readonly http = inject(HttpClient);
  private readonly formasApi = inject(FormasPagoService);
  private readonly inventarioApi = inject(InventarioService);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly cuentasApi = inject(PlanCuentasService);
  private readonly clientesApi = inject(ClientesService);
  private readonly destroy = inject(DestroyRef);
  private readonly recarga = new Subject<void>();
  private version = 0;
  private readonly url = API_URL + '/ventas';

  readonly firmaXml = signal(false);
  readonly firmaSinEnvio = signal(false);
  readonly firmaEmpresaSinEnvio = signal(false);
  readonly emisionSimulada = signal(false);
  readonly emisionReal = signal(false);
  readonly tarifasSri = TARIFAS_XML_SRI;
  secuencialAutomatico = false;
  private operacionFiscal = '';
  readonly puedeRegistrar = computed(() => puedeEditar(this.auth.usuario(), 'asientos.crear', this.reloj.ahora()));
  private readonly puedeConsultarFirma = computed(() => this.puedeRegistrar() || this.auth.usuario()?.rol === 'ADMIN');
  readonly facturas = signal<Factura[]>([]);
  readonly clientes = signal<Cliente[]>([]);
  readonly cuentas = signal<PlanCuenta[]>([]);
  readonly formas = signal<FormaPago[]>([]);
  readonly productos = signal<Producto[]>([]);
  readonly cargando = signal(true);
  readonly guardando = signal(false);
  readonly errorCarga = signal('');
  readonly mensaje = signal('');
  readonly error = signal('');
  readonly editor = signal(false);
  readonly aplicandoRetencion = signal<Factura | null>(null);
  readonly retencionesDisponibles = signal<RetencionDisponible[]>([]);
  retencionId = '';
  readonly cobrando = signal<Factura | null>(null);
  readonly buscar = signal('');
  readonly estado = signal('');
  readonly etiquetas = { PENDIENTE: 'Pendiente', PARCIAL: 'Cobro parcial', COBRADO: 'Cobrado', DEVUELTO: 'Devuelto' };
  readonly cuentasVenta = computed(() => this.cuentas().filter(c => c.tipo === 'INGRESO' &&
    c.naturaleza === 'ACREEDORA' && !c.tipoCuentaReporte && !c.tipoCuentaIva));
  readonly cuentasIva = computed(() => this.cuentas().filter(c => c.tipoCuentaIva === 'IVA_VENTAS' &&
    c.tipo === 'PASIVO' && c.naturaleza === 'ACREEDORA'));
  readonly cuentasCxC = computed(() => this.cuentas().filter(c => c.tipoCuentaReporte === 'CXC' &&
    c.tipo === 'ACTIVO' && c.naturaleza === 'DEUDORA'));
  readonly cuentasCobro = computed(() => this.cuentas().filter(c => c.tipo === 'ACTIVO' &&
    c.naturaleza === 'DEUDORA' && !c.tipoCuentaReporte && !c.tipoCuentaIva && !c.esActivoFijo));
  readonly filtradas = computed(() => {
    const texto = this.buscar().trim().toLowerCase();
    return this.facturas().filter(f => (!this.estado() || f.estadoCobro === this.estado()) &&
      [f.numero, f.cliente.razonSocial, f.cliente.identificacion].some(v => v.toLowerCase().includes(texto)));
  });
  factura = nuevo();
  cobro = { operacionId: '', fecha: '', importe: 0, cuentaCobroId: '', referencia: '', formaPagoId: '' };

  constructor() {
    merge(of(undefined), this.recarga, this.auth.empresaCambiando$).pipe(
      switchMap(() => {
        this.firmaXml.set(false);
        this.firmaSinEnvio.set(false);
        this.firmaEmpresaSinEnvio.set(false);
        this.emisionSimulada.set(false);
        this.emisionReal.set(false);
        this.cerrar();
        this.mensaje.set('');
        this.facturas.set([]);
        this.clientes.set([]);
        this.cuentas.set([]);
        this.productos.set([]);
        this.formas.set([]);
        this.errorCarga.set('');
        this.cargando.set(true);
        return timer(0).pipe(switchMap(() => forkJoin({
          firmaXml: this.puedeConsultarFirma() ? this.sri.estadoFirmaXml().pipe(
            catchError(() => of(null)),
          ) : of(null),
          facturas: this.http.get<Factura[]>(this.url),
          clientes: this.puedeRegistrar() ? this.clientesApi.listar() : of([] as Cliente[]),
          formas: this.puedeRegistrar() ? this.formasApi.listar() : of([] as FormaPago[]),
          productos: this.puedeRegistrar() ? this.inventarioApi.productos().pipe(catchError(() => of([]))) : of([]),
          cuentas: this.puedeRegistrar() ? this.cuentasApi.listar() : of([] as PlanCuenta[]),
        })), catchError((err: HttpErrorResponse) => {
          this.errorCarga.set(err.status === 500 ? 'Comprueba que la API use el esquema SQL 2.2.7.' :
            'No se pudieron cargar las facturas de venta.');
          return of(null);
        }));
      }), takeUntilDestroyed(),
    ).subscribe(datos => {
      this.cargando.set(false);
      if (!datos) return;
      this.firmaXml.set(datos.firmaXml?.disponible === true && datos.firmaXml.habilitado);
      this.firmaSinEnvio.set(datos.firmaXml?.firmaSinEnvioDisponible === true);
      this.firmaEmpresaSinEnvio.set(datos.firmaXml?.firmaEmpresaSinEnvioDisponible === true);
      this.emisionSimulada.set(datos.firmaXml?.emisionSimuladaDisponible === true);
      this.emisionReal.set(datos.firmaXml?.emisionRealDisponible === true);
      this.facturas.set(datos.facturas);
      this.clientes.set(datos.clientes.filter(p => p.activo));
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

  get saldoCobro(): number { return Number(this.cobrando()?.saldo ?? 0); }

  actualizar(): void { this.recarga.next(); }

  abrir(): void {
    this.cerrar();
    this.mensaje.set('');
    this.factura = nuevo();
    this.secuencialAutomatico = false;
    this.operacionFiscal = crypto.randomUUID();
    this.editor.set(true);
  }

  cerrar(): void {
    this.version++;
    this.editor.set(false);
    this.cobrando.set(null);
    this.aplicandoRetencion.set(null);
    this.retencionesDisponibles.set([]);
    this.retencionId = '';
    this.error.set('');
    this.guardando.set(false);
  }

  agregarLinea(): void { this.factura.lineas.push(lineaVacia()); }

  puedeNumerar(ambiente: number): boolean {
    return ambiente === 1 ? this.firmaXml() : this.emisionSimulada() || this.emisionReal();
  }

  guardar(): void {
    if (!this.editor() || this.guardando() || !this.puedeRegistrar()) return;
    const { autorizacion, vencimiento, cuentaIvaId, numero, serieSri, ...factura } = this.factura;
    const automatico = this.secuencialAutomatico && this.puedeNumerar(factura.ambiente);
    this.enviar(this.http.post<Factura>(this.url, {
      ...factura, ...(automatico ? { serieSri, operacionId: this.operacionFiscal } : { numero }), lineas: factura.lineas.map(({ productoId, ...linea }) => ({ ...linea, ...(productoId && { productoId }) })),
      total: this.total,
      ...(!automatico && !(factura.ambiente === 2 && (this.emisionSimulada() || this.emisionReal())) && autorizacion.trim() && { autorizacion: autorizacion.trim() }),
      ...(vencimiento && { vencimiento }), ...(this.iva && cuentaIvaId && { cuentaIvaId }),
    }), f => 'Factura registrada. Asiento #' + f.numeroAsiento + '.');
  }

  calcularIvaFiscal(linea: LineaVenta) {
    const tarifa = this.tarifasSri.find(opcion => opcion.codigo === linea.codigoIvaSri);
    if (tarifa) linea.iva = Math.round(Math.round((linea.base ?? 0) * 100) * tarifa.tarifa / 100) / 100;
  }

  plazoFiscal(factura: Factura): number {
    return factura.vencimiento ? (Date.parse(factura.vencimiento) - Date.parse(factura.fecha)) / 86_400_000 : 0;
  }

  totalFiscal(factura: Factura): number { return Number(factura.total); }

  abrirCobro(factura: Factura): void {
    this.cerrar();
    this.mensaje.set('');
    this.cobro = { operacionId: crypto.randomUUID(), fecha: hoy(), importe: Number(factura.saldo), cuentaCobroId: '', referencia: '', formaPagoId: '' };
    this.cobrando.set(factura);
  }

  registrarCobro(): void {
    const factura = this.cobrando();
    if (!factura || this.guardando() || !this.puedeRegistrar()) return;
    const { formaPagoId, ...datos } = this.cobro;
    this.enviar(this.http.post<Factura>(this.url + '/' + factura.id + '/cobros',
      { ...datos, ...(formaPagoId && { formaPagoId }) }),
      f => 'Cobro registrado. Saldo de la factura ' + f.numero + ': USD ' +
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
