import { SriService } from '../sri/sri.service';
import { XmlFirmadoPruebaComponent } from '../operaciones/xml-firmado-prueba.component';
import { CurrencyPipe, DatePipe } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, merge, Observable, of, Subject, switchMap, timer, throwError } from 'rxjs';
import { API_URL } from '../../core/api.config';
import { AuthService } from '../../core/auth.service';
import { puedeEditar } from '../../core/permisos.util';
import { RelojService } from '../../core/reloj.service';
import { PlanCuenta, PlanCuentasService } from '../plan-cuentas/plan-cuentas.service';

type Tipo = 'COMPRA' | 'VENTA';
interface Factura {
  id: string;
  numero: string;
  fecha: string;
  ambiente: number;
  total: string;
  devuelto?: string;
  lineas?: { descripcion: string; codigoIvaSri?: string }[];
  proveedor?: { razonSocial: string };
  cliente?: { razonSocial: string };
}
interface Documento {
  ultimaFecha: string;
  saldo: number;
  lineas: { indice: number; descripcion: string; cantidad: string; disponible: number; base: number; iva: number }[];
}
interface Vista {
  subtotal: number;
  iva: number;
  total: number;
  aplicadoSaldo: number;
  reembolso: number;
  saldoNuevo: number;
}
interface Devolucion {
  id: string;
  tipo: Tipo;
  ambienteVenta: number | null;
  ventaId?: string;
  factura: string;
  fecha: string;
  motivo: string;
  referencia: string | null;
  numeroAsiento: string;
  numeroNotaCredito?: string | null;
  emisionRealArchivada?: boolean;
  total: string;
  aplicadoSaldo: string;
  reembolso: string;
  lineas: { indice: number; descripcion: string; cantidad: string; base: number; iva: number }[];
}
const hoy = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

@Component({
  selector: 'app-devoluciones',
  imports: [XmlFirmadoPruebaComponent, CurrencyPipe, DatePipe, FormsModule, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './devoluciones.component.html',
  styleUrl: '../compras/facturas-compra.component.css',
})
export class DevolucionesComponent {
  private readonly sri = inject(SriService);
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);
  private readonly reloj = inject(RelojService);
  private readonly cuentasApi = inject(PlanCuentasService);
  private readonly destroy = inject(DestroyRef);
  private readonly recarga = new Subject<void>();
  private readonly url = API_URL + '/devoluciones';
  private version = 0;
  private operacionId = '';

  readonly firmaXml = signal(false);
  readonly firmaSinEnvio = signal(false);
  readonly firmaEmpresaSinEnvio = signal(false);
  readonly emisionSimulada = signal(false);
  readonly emisionReal = signal(false);
  readonly puedeRegistrar = computed(() => puedeEditar(this.auth.usuario(), 'asientos.crear', this.reloj.ahora()));
  private readonly puedeConsultarFirma = computed(() => this.puedeRegistrar() || this.auth.usuario()?.rol === 'ADMIN');
  readonly cargando = signal(true);
  readonly ocupado = signal(false);
  readonly error = signal('');
  readonly errorCarga = signal(false);
  readonly aviso = signal('');
  readonly editor = signal(false);
  readonly tipo = signal<Tipo>('COMPRA');
  readonly facturaId = signal('');
  readonly documento = signal<Documento | null>(null);
  readonly vista = signal<Vista | null>(null);
  readonly compras = signal<Factura[]>([]);
  readonly ventas = signal<Factura[]>([]);
  readonly cuentas = signal<PlanCuenta[]>([]);
  readonly devoluciones = signal<Devolucion[]>([]);
  readonly filtro = signal('');
  readonly busqueda = signal('');
  readonly facturas = computed(() => (this.tipo() === 'COMPRA' ? this.compras() : this.ventas())
    .filter(f => Number(f.total) > Number(f.devuelto ?? 0)));
  readonly lista = computed(() => {
    const texto = this.busqueda().trim().toLowerCase();
    return this.devoluciones().filter(d => (!this.filtro() || this.filtro() === d.tipo) &&
      (!texto || [d.numeroNotaCredito, d.factura, d.referencia, d.numeroAsiento, d.motivo].some(v => v?.toLowerCase().includes(texto))));
  });
  cantidades: Record<number, string> = {};
  fecha = '';
  motivo = '';
  referencia = '';
  cuenta = '';

  constructor() {
    merge(of(undefined), this.recarga, this.auth.empresaCambiando$).pipe(
      switchMap(() => {
        this.firmaXml.set(false);
        this.firmaSinEnvio.set(false);
        this.firmaEmpresaSinEnvio.set(false);
        this.emisionSimulada.set(false);
        this.emisionReal.set(false);
        this.cerrar();
        this.cargando.set(true);
        this.errorCarga.set(false);
        this.devoluciones.set([]);
        this.compras.set([]);
        this.ventas.set([]);
        this.cuentas.set([]);
        return timer(0).pipe(switchMap(() => forkJoin({
          firmaXml: this.puedeConsultarFirma() ? this.sri.estadoFirmaXml().pipe(
            catchError(() => of(null)),
          ) : of(null),
          lista: this.http.get<Devolucion[]>(this.url),
          compras: this.puedeRegistrar() ? this.http.get<Factura[]>(API_URL + '/compras') : of([] as Factura[]),
          ventas: this.puedeConsultarFirma() ? this.http.get<Factura[]>(API_URL + '/ventas').pipe(
            catchError(error => this.puedeRegistrar() ? throwError(() => error) : of([] as Factura[])),
          ) : of([] as Factura[]),
          cuentas: this.puedeRegistrar() ? this.cuentasApi.listar() : of([] as PlanCuenta[]),
        })), catchError(() => {
          this.errorCarga.set(true);
          return of(null);
        }));
      }), takeUntilDestroyed(),
    ).subscribe(r => {
      this.cargando.set(false);
      if (!r) return;
      this.firmaXml.set(r.firmaXml?.disponible === true && r.firmaXml.habilitado);
      this.firmaSinEnvio.set(r.firmaXml?.firmaSinEnvioDisponible === true);
      this.firmaEmpresaSinEnvio.set(r.firmaXml?.firmaEmpresaSinEnvioDisponible === true);
      this.emisionSimulada.set(r.firmaXml?.emisionSimuladaDisponible === true);
      this.emisionReal.set(r.firmaXml?.emisionRealDisponible === true);
      this.devoluciones.set(r.lista);
      this.compras.set(r.compras);
      this.ventas.set(r.ventas);
      this.cuentas.set(r.cuentas.filter(c => c.tipo === 'ACTIVO' && c.naturaleza === 'DEUDORA' &&
        c.activo && c.aceptaMovimiento && !c.tipoCuentaIva && !c.tipoCuentaReporte && !c.esActivoFijo));
    });
  }

  lineasVentaDevolucion(ventaId?: string) {
    return this.ventas().find(venta => venta.id === ventaId)?.lineas ?? [];
  }

  actualizarNumeroNota(id: string, numeroNotaCredito: string): void {
    this.devoluciones.update(lista => lista.map(d => d.id === id ? { ...d, numeroNotaCredito } : d));
  }

  actualizar(): void { this.recarga.next(); }

  abrir(): void {
    this.cerrar();
    this.aviso.set('');
    this.operacionId = crypto.randomUUID();
    this.editor.set(true);
  }

  cerrar(): void {
    this.version++;
    this.ocupado.set(false);
    this.error.set('');
    this.editor.set(false);
    this.facturaId.set('');
    this.documento.set(null);
    this.vista.set(null);
    this.tipo.set('COMPRA');
    this.cantidades = {};
    this.fecha = hoy();
    this.motivo = '';
    this.referencia = '';
    this.cuenta = '';
  }

  cambiarTipo(tipo: Tipo): void {
    this.tipo.set(tipo);
    this.seleccionar('');
  }

  seleccionar(id: string): void {
    this.facturaId.set(id);
    this.documento.set(null);
    this.cantidades = {};
    this.invalidarVista();
    if (!id) return;
    this.ejecutar(this.http.get<Documento>(this.url + '/facturas/' + this.tipo() + '/' + id),
      doc => {
        this.documento.set(doc);
        this.fecha = this.fecha < doc.ultimaFecha ? doc.ultimaFecha : this.fecha;
      });
  }

  cantidad(indice: number, cantidad: string): void {
    this.cantidades[indice] = cantidad.trim().replace(',', '.');
    this.invalidarVista();
  }

  invalidarVista(): void {
    this.vista.set(null);
    this.error.set('');
    this.cuenta = '';
  }

  get tieneCantidades(): boolean { return this.lineas().length > 0; }

  calcular(): void {
    if (!this.documento() || !this.tieneCantidades || this.ocupado()) return;
    this.invalidarVista();
    this.ejecutar(this.http.post<Vista>(this.url + '/vista-previa', this.datos()), v => this.vista.set(v));
  }

  guardar(): void {
    const vista = this.vista();
    if (!vista || this.ocupado() || !this.puedeRegistrar() || this.motivo.trim().length < 4 ||
      (vista.reembolso > 0 && !this.cuenta)) return;
    this.ejecutar(this.http.post<Devolucion>(this.url, {
      ...this.datos(), operacionId: this.operacionId, fecha: this.fecha, motivo: this.motivo.trim(),
      ...(this.referencia.trim() && { referencia: this.referencia.trim() }),
      ...(vista.reembolso && { cuentaReembolsoId: this.cuenta }),
      totalEsperado: vista.total, reembolsoEsperado: vista.reembolso,
    }), d => {
      this.aviso.set('Devolución registrada. Asiento #' + d.numeroAsiento + '.');
      this.actualizar();
    });
  }

  tercero(f: Factura): string { return f.proveedor?.razonSocial ?? f.cliente?.razonSocial ?? ''; }

  private lineas() {
    return Object.entries(this.cantidades).filter(([, cantidad]) => cantidad && Number(cantidad) !== 0)
      .map(([indice, cantidad]) => ({ indice: Number(indice), cantidad }));
  }

  private datos() { return { tipo: this.tipo(), facturaId: this.facturaId(), lineas: this.lineas() }; }

  private ejecutar<T>(solicitud: Observable<T>, resultado: (dato: T) => void): void {
    const version = ++this.version;
    this.ocupado.set(true);
    this.error.set('');
    solicitud.pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: dato => {
        if (version !== this.version) return;
        this.ocupado.set(false);
        resultado(dato);
      },
      error: (err: HttpErrorResponse) => {
        if (version !== this.version) return;
        this.ocupado.set(false);
        const mensaje = err.error?.message;
        this.error.set(Array.isArray(mensaje) ? mensaje.join(' ') : mensaje || 'No se pudo completar la devolución.');
      },
    });
  }
}
