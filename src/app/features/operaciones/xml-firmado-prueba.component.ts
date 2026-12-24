import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FORMAS_XML_SRI, TARIFAS_XML_SRI } from './catalogo-fiscal-sri';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { API_URL } from '../../core/api.config';

interface ResultadoLocal {
  estado: string;
  mensajes: { identificador: string; mensaje: string; informacionAdicional: string }[];
  numeroAutorizacion?: string;
}

interface SeguimientoLocal {
  recepcion: ResultadoLocal;
  autorizacion: ResultadoLocal | null;
}

interface IntentoCorreo {
  intento: number;
  destinatario: string;
  estado: 'EN_CURSO' | 'ENTREGADO' | 'RECHAZADO' | 'INCIERTO';
  codigoSmtp: number | null;
  detalle: string | null;
  iniciadoEn: string;
  finalizadoEn: string | null;
}

interface EstadoLocal {
  modo: 'simulador' | 'certificacion';
  firmado: boolean;
  seguimiento: SeguimientoLocal | null;
  destinatarioPrueba: string | null;
  historialCorreo?: IntentoCorreo[];
}

interface EstadoEmision {
  firmado: boolean;
  numero: string | null;
  claveAcceso: string | null;
  recepcion: 'RECIBIDA' | 'DEVUELTA' | 'INCIERTA' | null;
  autorizacion: 'PENDIENTE' | 'AUTORIZADO' | 'NO_AUTORIZADO' | null;
  fechaAutorizacion: string | null;
  mensaje: string | null;
  reconsultaDisponible?: boolean;
  transporteDisponible?: boolean;
  reintentoDisponible?: boolean;
  mensajes?: { identificador: string; mensaje: string; informacionAdicional: string }[];
}

const ESTADOS_LOCALES: Record<string, string> = {
  INCIERTA: 'Incierta', RECIBIDA: 'Recibida', DEVUELTA: 'Devuelta',
  PENDIENTE: 'Pendiente', AUTORIZADO: 'Autorizada', NO_AUTORIZADO: 'No autorizada',
};

@Component({
  selector: 'app-xml-firmado-prueba',
  imports: [DatePipe, FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: [`
    :host { display:block; margin-block:.75rem; }
    button { display:inline-flex; align-items:center; justify-content:center; gap:.55rem;
      padding:.6rem .9rem; min-height:44px; border:1px solid #99aec4; background:white;
      color:#183c60; font-size:.9rem; font-weight:600; border-radius:.65rem; cursor:pointer; }
    button:hover:enabled { background:#edf5fc; border-color:#346a93; }
    button:focus-visible,summary:focus-visible { outline:3px solid #08768a; outline-offset:3px; }
    button:disabled { opacity:.6; cursor:not-allowed; }
    button.archivo { background:#173b60; color:white; border-color:#173b60; }
    button.archivo:hover:enabled { background:#24547f; }
    .archivo:before { content:''; width:1.1rem; height:1.1rem; flex:none;
      background:center/contain no-repeat url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4'/%3E%3C/svg%3E"); }
    details { margin-top:.75rem; border-radius:.7rem; background:#f8fafc; }
    summary { color:#173b60; padding:.25rem; }
    .resultado { display:flex; flex-wrap:wrap; gap:.5rem; }
    .resultado p { border-radius:1rem; padding:.25rem .7rem; background:#e2e8f0; color:#334155; font-weight:600; }
    .resultado p[data-estado=RECIBIDA], .resultado p[data-estado=AUTORIZADO] { background:#dcfce7; color:#166534; }
    .resultado p[data-estado=DEVUELTA], .resultado p[data-estado=NO_AUTORIZADO] { background:#fee2e2; color:#991b1b; }
    .resultado p[data-estado=PENDIENTE], .resultado p[data-estado=INCIERTA] { background:#fef3c7; color:#854d0e; }
    @media(max-width:540px) { button { width:100%; } }
  `],
  template: `
    <div class="space-y-3">
      <button type="button" class="archivo" [disabled]="ocupado()" (click)="descargar()">
        {{ ocupado() ? 'Firmando XML…' : (sinEnvio() ? 'Firmar XML sin enviar' : emisionReal() ? 'Descargar XML firmado' : emisionSimulada() ? 'Descargar XML firmado del ensayo' : 'Descargar XML firmado de prueba') }}
      </button>
      @if (sinEnvio()) {
        <p class="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">
          {{ certificadoEmpresa() ? 'El XML quedará pendiente de autorización del SRI.' : 'El XML de ensayo quedará pendiente de autorización del SRI.' }}
          Para que un comprobante tenga validez tributaria, el emisor debe estar habilitado,
          el firmante debe estar facultado y el SRI debe autorizar el comprobante.
        </p>
        @if (firmadoSinEnvio()) {
          <p role="status" class="font-medium text-emerald-900">XML firmado · Pendiente de autorización del SRI</p>
        }
      }
      @if (editarReglas()) {
        <div class="space-y-3 rounded border border-slate-200 p-3">
          @for (linea of lineas(); track $index; let i = $index) {
            <label class="grid gap-1 text-sm">IVA fiscal de {{ linea.descripcion }}
              <select class="rounded border border-slate-300 p-2" [(ngModel)]="codigosIva[i]"
                [disabled]="!!linea.codigoIvaSri || ocupado()">
                <option value="">Selecciona un código SRI</option>
                @for (tarifa of tarifas; track tarifa.codigo) {
                  <option [value]="tarifa.codigo">{{ tarifa.nombre }}</option>
                }
              </select>
            </label>
          }
          @for (pago of pagos; track pago; let i = $index) {
            <div class="grid gap-2 sm:grid-cols-3">
              <label class="grid gap-1 text-sm">Forma de pago SRI {{ i + 1 }}
                <select class="rounded border border-slate-300 p-2" [(ngModel)]="pago.codigo">
                  <option value="">Selecciona una forma</option>
                  @for (forma of formas; track forma.codigo) {
                    <option [value]="forma.codigo">{{ forma.codigo }} · {{ forma.nombre }}</option>
                  }
                </select>
              </label>
              <label class="grid gap-1 text-sm">Importe {{ i + 1 }}
                <input class="rounded border border-slate-300 p-2" type="number" min="0.01" step="0.01" [(ngModel)]="pago.importe" />
              </label>
              <label class="grid gap-1 text-sm">Plazo (días) {{ i + 1 }}
                <input class="rounded border border-slate-300 p-2" type="number" min="0" step="1" [(ngModel)]="pago.plazoDias" />
              </label>
              @if (pagos.length > 1) {
                <button type="button" (click)="pagos.splice(i, 1)" [disabled]="ocupado()">Quitar forma {{ i + 1 }}</button>
              }
            </div>
          }
          @if (!sinEnvio() || operacion() === 'ventas') {
            <button type="button" class="mr-2" (click)="agregarPago()" [disabled]="ocupado() || pagos.length >= 20">Agregar forma de pago</button>
          }
          @if (sinEnvio() && certificadoEmpresa()) {
            <button type="button" class="btn-secondary" (click)="descargarSinEnvio()" [disabled]="ocupado()">
              Firmar y descargar XML
            </button>
          } @else if (sinEnvio()) {
            <label class="grid gap-1 text-sm">Certificado de ensayo (.p12 o .pfx)
              <input type="file" accept=".p12,.pfx" [disabled]="ocupado()" (change)="seleccionarCertificadoDemo($event)" />
            </label>
            <label class="grid gap-1 text-sm">Contraseña del certificado de ensayo
              <input class="rounded border border-slate-300 p-2" type="password" autocomplete="off" [(ngModel)]="contrasenaDemo" [disabled]="ocupado()" />
            </label>
            <p class="text-sm text-slate-600">Usa un certificado de ensayo. El archivo y su contraseña se usan en esta solicitud y no se guardan.</p>
            <button type="button" class="btn-secondary" (click)="descargarSinEnvio()" [disabled]="ocupado() || !certificadoDemo">
              Firmar y descargar XML de ensayo
            </button>
          } @else {
            <button type="button" class="btn-secondary" (click)="descargar(true)" [disabled]="ocupado()">Guardar reglas y descargar</button>
          }
        </div>
      }
      @if (error()) { <p role="alert" class="text-red-800">{{ error() }}</p> }
      @if (usaEmision()) {
        <details #ensayo class="rounded border border-slate-200 p-3" (toggle)="ensayo.open && actualizarEmision()">
          <summary class="cursor-pointer font-medium">{{ soloArchivoReal() ? 'Comprobante autorizado SRI' : emisionReal() ? 'Recepción y autorización SRI' : 'Recepción y autorización simuladas' }}</summary>
          <div class="mt-3 space-y-3" aria-live="polite">
            <p class="text-slate-700">{{ emisionReal() ? (puedeOperarEmision() ? 'Ambiente de producción del SRI.' : 'Transporte al SRI desactivado. Puedes consultar el archivo local.') : 'Ensayo local de ambiente 2. Transporte al SRI desactivado.' }}</p>
            @if (estadoEmision(); as estado) {
              @if (estado.firmado) {
                <dl class="grid gap-2 rounded bg-slate-50 p-3 sm:grid-cols-2">
                  <div><dt class="font-medium">Recepción</dt><dd>{{ etiquetaEmision(estado.recepcion) }}</dd></div>
                  <div><dt class="font-medium">Autorización</dt><dd>{{ etiquetaEmision(estado.autorizacion) }}</dd></div>
                  <div class="min-w-0 sm:col-span-2"><dt class="font-medium">Clave de acceso</dt><dd class="break-all">{{ estado.claveAcceso }}</dd></div>
                </dl>
                @if (estado.mensaje) { <p>{{ estado.mensaje }}</p> }
                @for (m of estado.mensajes; track $index) {
                  <p>{{ m.identificador }} {{ m.mensaje }} {{ m.informacionAdicional }}</p>
                }
                @if (puedeOperarEmision() && !estado.recepcion) {
                  @if (emisionReal()) {
                    <label class="flex items-center gap-2 text-sm">
                      <input type="checkbox" [(ngModel)]="confirmarEnvioReal" />
                      Confirmo el envío de este comprobante al SRI.
                    </label>
                  } @else {
                  <label class="block max-w-xs text-sm font-medium">Respuesta simulada
                    <select [(ngModel)]="escenarioEmision" [disabled]="procesando()" class="mt-1 block w-full rounded border border-slate-300 p-2">
                      <option value="AUTORIZAR">Recepción y autorización aceptadas</option>
                      <option value="DEVUELTA">Recepción devuelta</option>
                      <option value="PENDIENTE">Autorización pendiente en la primera consulta</option>
                      <option value="RESPUESTA_PERDIDA">Respuesta de recepción perdida</option>
                      <option value="NO_AUTORIZAR">Autorización rechazada</option>
                    </select>
                  </label>
                  }
                  <button type="button" [disabled]="procesando() || ocupado() || (emisionReal() && !confirmarEnvioReal)" (click)="procesarEmision('recepcion')">{{ emisionReal() ? 'Enviar al SRI' : 'Simular recepción' }}</button>
                } @else if (puedeOperarEmision() && (estado.reconsultaDisponible ?? (estado.recepcion !== 'DEVUELTA' && (!estado.autorizacion || estado.autorizacion === 'PENDIENTE')))) {
                  <button type="button" [disabled]="procesando()" (click)="procesarEmision('autorizacion')">{{ emisionReal() ? 'Consultar autorización SRI' : 'Consultar autorización simulada' }}</button>
                }
                @if (puedeOperarEmision() && estado.reintentoDisponible) {
                  <label class="flex items-center gap-2 text-sm">
                    <input type="checkbox" [(ngModel)]="confirmarReintento" />
                    Confirmo el reenvío del mismo XML con la misma clave de acceso.
                  </label>
                  <button type="button" [disabled]="procesando() || !confirmarReintento"
                    (click)="procesarEmision('reintentar-recepcion')">Reintentar recepción</button>
                }
                @if (estado.autorizacion === 'AUTORIZADO') {
                  <p>{{ emisionReal() ? 'Fecha de autorización SRI' : 'Fecha de autorización simulada' }} · {{ estado.fechaAutorizacion | date:'dd/MM/yyyy HH:mm:ss':'-0500' }}</p>
                  <div class="flex flex-wrap gap-2">
                    <button type="button" class="archivo" [disabled]="procesando()" (click)="descargarEmision('xml-autorizado')">{{ emisionReal() ? 'Descargar XML autorizado' : 'Descargar XML de autorización simulada' }}</button>
                    <button type="button" [disabled]="procesando()" (click)="descargarEmision('ride')">{{ emisionReal() ? 'Descargar RIDE' : 'Descargar RIDE simulado' }}</button>
                  </div>
                }
              } @else { <p>{{ emisionReal() ? 'Descarga primero el XML firmado.' : 'Descarga primero el XML firmado del ensayo.' }}</p> }
            }
            <button type="button" [disabled]="procesando()" (click)="actualizarEmision()">Actualizar estado</button>
            @if (errorLocal()) { <p role="alert" class="text-red-800">{{ errorLocal() }}</p> }
          </div>
        </details>
      } @else if (!sinEnvio()) {
      <details #panel class="rounded border border-slate-200 p-3" (toggle)="panel.open && actualizarEstado()">
        <summary class="cursor-pointer font-medium">Recepción, autorización y RIDE de prueba</summary>
        <div class="mt-2 space-y-2" aria-live="polite">
          @if (estadoLocal(); as estado) {
            <div class="resultado">
            <p [attr.data-estado]="estado.seguimiento?.recepcion?.estado">Recepción: {{ etiqueta(estado.seguimiento?.recepcion) }}</p>
            <p [attr.data-estado]="estado.seguimiento?.autorizacion?.estado">{{ estado.modo === 'certificacion' ? 'Autorización SRI de pruebas' : 'Autorización simulada' }}: {{ etiqueta(estado.seguimiento?.autorizacion) }}</p>
            </div>
            @if (estado.seguimiento?.autorizacion?.numeroAutorizacion; as numero) {
              <p class="break-all">{{ estado.modo === 'certificacion' ? 'N.º de autorización de pruebas' : 'N.º de autorización simulada' }}: {{ numero }}</p>
            }
            @for (mensaje of mensajes(); track $index) {
              <p>{{ mensaje.identificador }} {{ mensaje.mensaje }} {{ mensaje.informacionAdicional }}</p>
            }
            @if (!estado.firmado) {
              <p>Descarga primero el XML firmado de prueba.</p>
            }
            <div class="flex flex-wrap gap-2">
              @if (estado.firmado && !estado.seguimiento) {
                <button type="button" class="btn-secondary" [disabled]="ocupado() || procesando()"
                  (click)="procesar('recepcion')">{{ estado.modo === 'certificacion' ? 'Enviar al SRI de pruebas' : 'Enviar al simulador local' }}</button>
              }
              @if (puedeConsultar()) {
                <button type="button" class="btn-secondary" [disabled]="procesando()"
                  (click)="procesar('autorizacion')">{{ estado.modo === 'certificacion' ? 'Consultar autorización SRI de pruebas' : 'Consultar autorización simulada' }}</button>
              }
              @if (estado.seguimiento?.autorizacion?.estado === 'AUTORIZADO') {
                <button type="button" class="archivo" [disabled]="procesando()"
                  (click)="descargarRide()">Descargar RIDE de prueba</button>
              }
            </div>
            @if (estado.destinatarioPrueba || estado.historialCorreo?.length) {
              <div class="space-y-2 border-t border-slate-200 pt-2">
                <h4 class="font-medium">Historial de envíos de prueba</h4>
                @if (estado.destinatarioPrueba && estado.seguimiento?.autorizacion?.estado === 'AUTORIZADO') {
                  @if (ultimoCorreo(); as ultimo) {
                    @if (ultimo.estado === 'RECHAZADO') {
                      <button type="button" class="btn-secondary" [disabled]="procesando()"
                        (click)="enviarCorreo(ultimo.intento)">Reintentar envío al buzón local</button>
                    }
                    @if (ultimo.estado === 'INCIERTO') {
                      <p>Consulta el buzón local. El reenvío está bloqueado porque la entrega pudo haberse realizado.</p>
                    }
                  } @else {
                    <p>Buzón local: {{ estado.destinatarioPrueba }}</p>
                    <button type="button" class="btn-secondary" [disabled]="procesando()"
                      (click)="enviarCorreo(0)">Enviar XML y RIDE al buzón local</button>
                  }
                }
                <ol class="space-y-2">
                  @for (correo of estado.historialCorreo; track correo.intento) {
                    <li class="rounded bg-slate-50 p-2 text-sm">
                      <p class="font-medium">{{ correo.intento === 1 ? 'Intento' : 'Reintento' }}
                        {{ correo.intento }} · {{ estadosCorreo[correo.estado] }}</p>
                      <p>{{ correo.iniciadoEn | date:'dd/MM/yyyy HH:mm:ss' }} · {{ correo.destinatario }}</p>
                      @if (correo.detalle) {
                        <p>{{ correo.detalle }}</p>
                      } @else if (correo.estado === 'RECHAZADO') {
                        <p>El buzón local no aceptó el mensaje. @if (correo.codigoSmtp) { Código SMTP {{ correo.codigoSmtp }}. }</p>
                      }
                    </li>
                  } @empty {
                    <li class="text-sm text-slate-600">Todavía no hay envíos registrados.</li>
                  }
                </ol>
              </div>
            }
          }
          <button type="button" class="btn-secondary" [disabled]="procesando()"
            (click)="actualizarEstado()">Actualizar estado</button>
          @if (errorLocal()) { <p role="alert" class="text-red-800">{{ errorLocal() }}</p> }
        </div>
      </details>
      }
    </div>
  `,
})
export class XmlFirmadoPruebaComponent {
  readonly operacion = input.required<'ventas' | 'devoluciones'>();
  readonly documentoId = input.required<string>();
  readonly nombre = input.required<string>();
  readonly emisionSimulada = input(false);
  readonly emisionReal = input(false);
  readonly soloArchivoReal = input(false);
  readonly sinEnvio = input(false);
  readonly certificadoEmpresa = input(false);
  protected readonly firmadoSinEnvio = signal(false);
  protected certificadoDemo: File | null = null;
  protected contrasenaDemo = '';
  readonly numeroEmitido = output<string>();
  protected readonly puedeOperarEmision = computed(() =>
    !this.soloArchivoReal() && this.estadoEmision()?.transporteDisponible !== false);
  protected readonly usaEmision = computed(() => this.emisionReal() || this.emisionSimulada());
  readonly lineas = input<readonly { descripcion: string; codigoIvaSri?: string }[]>([]);
  readonly total = input(0);
  readonly plazo = input(0);
  protected readonly tarifas = TARIFAS_XML_SRI;
  protected readonly formas = FORMAS_XML_SRI;
  protected readonly editarReglas = signal(false);
  protected codigosIva: string[] = [];
  protected pagos: { codigo: string; importe: number; plazoDias: number }[] = [];
  protected readonly ocupado = signal(false);
  protected readonly error = signal('');
  protected readonly estadoLocal = signal<EstadoLocal | null>(null);
  protected readonly estadoEmision = signal<EstadoEmision | null>(null);
  protected confirmarEnvioReal = false;
  protected confirmarReintento = false;
  protected escenarioEmision = 'AUTORIZAR';
  protected readonly procesando = signal(false);
  protected readonly errorLocal = signal('');
  protected readonly estadosCorreo: Record<IntentoCorreo['estado'], string> = {
    EN_CURSO: 'En curso', ENTREGADO: 'Entregado', RECHAZADO: 'Rechazado', INCIERTO: 'Entrega incierta',
  };
  protected readonly ultimoCorreo = computed(() => this.estadoLocal()?.historialCorreo?.[0]);
  protected readonly mensajes = computed(() => {
    const seguimiento = this.estadoLocal()?.seguimiento;
    return [...(seguimiento?.recepcion.mensajes ?? []), ...(seguimiento?.autorizacion?.mensajes ?? [])];
  });
  protected readonly puedeConsultar = computed(() => {
    const seguimiento = this.estadoLocal()?.seguimiento;
    if (!seguimiento || ['AUTORIZADO', 'NO_AUTORIZADO'].includes(seguimiento.autorizacion?.estado ?? '')) return false;
    return seguimiento.recepcion.estado !== 'DEVUELTA' ||
      seguimiento.recepcion.mensajes.some(mensaje => ['43', '70'].includes(mensaje.identificador));
  });
  private readonly conector = `${API_URL}/sri/conector-local`;
  private readonly emision = computed(() => `${API_URL}/sri/${this.emisionReal() ? 'emision-real' : 'emision-simulada'}`);
  private readonly documento = computed(() => ({
    tipo: this.operacion() === 'ventas' ? 'FACTURA' : 'NOTA_CREDITO',
    documentoId: this.documentoId(),
  }));
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);

  protected etiqueta(resultado?: ResultadoLocal | null) {
    return resultado ? ESTADOS_LOCALES[resultado.estado] ?? resultado.estado : 'Sin consultar';
  }

  protected etiquetaEmision(estado: string | null) {
    return estado ? ESTADOS_LOCALES[estado] : 'Sin consultar';
  }

  protected actualizarEmision() {
    this.solicitarEmision('estado');
  }

  protected procesarEmision(operacion: 'recepcion' | 'autorizacion' | 'reintentar-recepcion') {
    if (!this.puedeOperarEmision()) return;
    if (operacion === 'reintentar-recepcion' && !this.confirmarReintento) return;
    this.solicitarEmision(operacion);
  }

  private solicitarEmision(operacion: 'estado' | 'recepcion' | 'autorizacion' | 'reintentar-recepcion') {
    if (this.procesando()) return;
    this.errorLocal.set('');
    this.procesando.set(true);
    this.confirmarReintento = false;
    const url = `${this.emision()}/${operacion}`;
    const solicitud = operacion === 'estado'
      ? this.http.get<EstadoEmision>(url, { params: this.documento() })
      : this.http.post<EstadoEmision>(url, { ...this.documento(),
        ...(operacion === 'recepcion' && !this.emisionReal() && { escenario: this.escenarioEmision }) });
    solicitud.pipe(takeUntilDestroyed(this.destroy), finalize(() => this.procesando.set(false))).subscribe({
      next: estado => {
        this.estadoEmision.set(estado);
        if (estado.numero) this.numeroEmitido.emit(estado.numero);
      },
      error: error => this.mostrarErrorLocal(error),
    });
  }

  protected descargarEmision(tipo: 'xml-autorizado' | 'ride') {
    if (this.procesando()) return;
    this.errorLocal.set('');
    this.procesando.set(true);
    this.http.get(`${this.emision()}/${tipo}`, { params: this.documento(), responseType: 'blob' }).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.procesando.set(false)),
    ).subscribe({
      next: archivo => this.guardarArchivo(archivo, tipo === 'ride' ? `ride-${this.nombre()}.pdf` : `autorizacion-${this.nombre()}.xml`),
      error: error => this.mostrarErrorLocal(error),
    });
  }

  protected actualizarEstado() {
    if (this.procesando()) return;
    this.errorLocal.set('');
    this.procesando.set(true);
    this.http.get<EstadoLocal>(`${this.conector}/estado`, { params: this.documento() }).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.procesando.set(false)),
    ).subscribe({
      next: estado => this.estadoLocal.set(estado),
      error: respuesta => this.mostrarErrorLocal(respuesta),
    });
  }

  protected procesar(operacion: 'recepcion' | 'autorizacion') {
    const estado = this.estadoLocal();
    if (!estado || this.procesando()) return;
    this.errorLocal.set('');
    this.procesando.set(true);
    this.http.post<SeguimientoLocal>(`${this.conector}/${operacion}`, { ...this.documento(), modo: estado.modo }).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.procesando.set(false)),
    ).subscribe({
      next: seguimiento => this.estadoLocal.update(estado => estado && { ...estado, firmado: true, seguimiento }),
      error: respuesta => this.mostrarErrorLocal(respuesta),
    });
  }

  protected descargarRide() {
    this.errorLocal.set('');
    this.procesando.set(true);
    this.http.get(`${this.conector}/ride`, { params: this.documento(), responseType: 'blob' }).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.procesando.set(false)),
    ).subscribe({
      next: pdf => this.guardarArchivo(pdf, `ride-${this.nombre()}.pdf`),
      error: respuesta => this.mostrarErrorLocal(respuesta),
    });
  }

  protected enviarCorreo(intentoAnterior: number) {
    if (this.procesando()) return;
    this.errorLocal.set('');
    this.procesando.set(true);
    this.http.post<{ historialCorreo: IntentoCorreo[] }>(`${this.conector}/correo`, {
      ...this.documento(), intentoAnterior,
    }).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.procesando.set(false)),
    ).subscribe({
      next: ({ historialCorreo }) => this.estadoLocal.update(estado => estado && { ...estado, historialCorreo }),
      error: respuesta => this.mostrarErrorLocal(respuesta),
    });
  }

  private async mostrarErrorLocal(respuesta: HttpErrorResponse) {
    if (respuesta.status === 403 || respuesta.status === 409) this.estadoLocal.set(null);
    let datos = respuesta.error;
    if (datos instanceof Blob) {
      try { datos = JSON.parse(await datos.text()); } catch { datos = null; }
    }
    this.errorLocal.set(typeof datos?.message === 'string' ? datos.message : 'No se pudo completar la operación de prueba.');
  }

  private guardarArchivo(archivo: Blob, nombre: string) {
    const descarga = URL.createObjectURL(archivo);
    const enlace = document.createElement('a');
    enlace.href = descarga;
    enlace.download = nombre;
    enlace.click();
    setTimeout(() => URL.revokeObjectURL(descarga), 1000);
  }

  protected agregarPago() {
    this.pagos.push({ codigo: '', importe: 0, plazoDias: this.plazo() });
  }

  protected seleccionarCertificadoDemo(evento: Event) {
    const campo = evento.target as HTMLInputElement;
    const archivo = campo.files?.[0] ?? null;
    this.certificadoDemo = null;
    this.error.set('');
    if (!archivo) return;
    if (!/\.(p12|pfx)$/i.test(archivo.name) || archivo.size === 0 || archivo.size > 512 * 1024) {
      campo.value = '';
      this.error.set('Selecciona un archivo .p12 o .pfx de hasta 512 KiB.');
      return;
    }
    this.certificadoDemo = archivo;
  }

  protected descargarSinEnvio() {
    if (this.ocupado()) return;
    const archivo = this.certificadoDemo;
    if (!archivo && !this.certificadoEmpresa()) return;
    this.error.set('');
    this.ocupado.set(true);
    if (!archivo) {
      this.solicitarFirmaSinEnvio('firma-xml/sin-envio');
      return;
    }
    const contrasena = this.contrasenaDemo;
    this.contrasenaDemo = '';
    const lector = new FileReader();
    lector.onerror = () => {
      this.ocupado.set(false);
      this.error.set('No se pudo leer el archivo del certificado.');
    };
    lector.onload = () => {
      if (this.destroy.destroyed) return;
      const codificado = String(lector.result).split(',', 2)[1];
      this.solicitarFirmaSinEnvio('firma-demo-sin-envio', { archivo: codificado, contrasena });
    };
    lector.readAsDataURL(archivo);
  }

  private solicitarFirmaSinEnvio(ruta: string, credenciales?: { archivo: string; contrasena: string }) {
    this.http.post(`${API_URL}/sri/${ruta}`, {
      ...this.documento(), codigosIva: this.codigosIva,
      ...(this.operacion() === 'ventas' && { pagos: this.pagos }),
      ...credenciales,
    }, { responseType: 'text' }).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.ocupado.set(false)),
    ).subscribe({
      next: xml => {
        this.certificadoDemo = null;
        this.editarReglas.set(false);
        this.firmadoSinEnvio.set(true);
        this.guardarArchivo(new Blob([xml], { type: 'application/xml;charset=utf-8' }), this.nombre() + '.xml');
      },
      error: (respuesta: HttpErrorResponse) => this.mostrarErrorFirma(respuesta, 'No se pudo firmar el XML.'),
    });
  }

  private iniciarReglas() {
    this.codigosIva = this.lineas().map(linea => linea.codigoIvaSri ?? '');
    this.pagos = [{ codigo: '', importe: this.total(), plazoDias: this.plazo() }];
    this.editarReglas.set(true);
  }

  private mostrarErrorFirma(respuesta: HttpErrorResponse, alternativa: string) {
    try {
      const datos = JSON.parse(respuesta.error);
      if (!this.sinEnvio() && !this.soloArchivoReal() && datos.codigo === 'FALTAN_REGLAS_XML') {
        this.iniciarReglas();
        return;
      }
      this.error.set(typeof datos.message === 'string' ? datos.message : alternativa);
    } catch {
      this.error.set(alternativa);
    }
  }

  protected descargar(registrar = false) {
    this.error.set('');
    if (this.sinEnvio()) {
      if (!this.editarReglas()) this.iniciarReglas();
      return;
    }
    this.ocupado.set(true);
    const usaEmision = this.usaEmision();
    const url = usaEmision ? `${this.emision()}/firma` : `${API_URL}/${this.operacion()}/${this.documentoId()}/xml-firmado-prueba`;
    const opciones = { responseType: 'text' as const };
    const reglas = registrar ? { codigosIva: this.codigosIva, pagos: this.pagos } : {};
    const generar = !this.soloArchivoReal() && (this.operacion() === 'devoluciones' || registrar);
    const solicitud = generar
      ? this.http.post(url, usaEmision ? { ...this.documento(), ...reglas } : reglas, opciones)
      : this.http.get(url, usaEmision ? { ...opciones, params: this.documento() } : opciones);
    solicitud.pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.ocupado.set(false)),
    ).subscribe({
      next: xml => {
        this.editarReglas.set(false);
        this.guardarArchivo(new Blob([xml], { type: 'application/xml;charset=utf-8' }), this.nombre() + '.xml');
        if (usaEmision && (this.estadoEmision() || this.operacion() === 'devoluciones')) this.actualizarEmision();
        if (!usaEmision && this.estadoLocal()) this.actualizarEstado();
      },
      error: (respuesta: HttpErrorResponse) => this.mostrarErrorFirma(respuesta, 'No se pudo generar el XML firmado de prueba.'),
    });
  }
}
