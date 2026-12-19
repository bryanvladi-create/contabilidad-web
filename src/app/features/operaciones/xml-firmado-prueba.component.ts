import { FormsModule } from '@angular/forms';
import { FORMAS_XML_SRI, TARIFAS_XML_SRI } from './catalogo-fiscal-sri';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, signal } from '@angular/core';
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

interface EstadoLocal {
  firmado: boolean;
  seguimiento: SeguimientoLocal | null;
  destinatarioPrueba: string | null;
}

const ESTADOS_LOCALES: Record<string, string> = {
  INCIERTA: 'Incierta', RECIBIDA: 'Recibida', DEVUELTA: 'Devuelta',
  PENDIENTE: 'Pendiente', AUTORIZADO: 'Autorizada', NO_AUTORIZADO: 'No autorizada',
};

@Component({
  selector: 'app-xml-firmado-prueba',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="space-y-1">
      <button type="button" class="btn-secondary" [disabled]="ocupado()" (click)="descargar()">
        {{ ocupado() ? 'Firmando XML…' : 'Descargar XML firmado de prueba' }}
      </button>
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
          <button type="button" class="btn-secondary" (click)="agregarPago()" [disabled]="ocupado() || pagos.length >= 20">Agregar forma de pago</button>
          <button type="button" class="btn-secondary" (click)="descargar(true)" [disabled]="ocupado()">Guardar reglas y descargar</button>
        </div>
      }
      @if (error()) { <p role="alert" class="text-red-800">{{ error() }}</p> }
      <details #panel class="rounded border border-slate-200 p-3" (toggle)="panel.open && actualizarEstado()">
        <summary class="cursor-pointer font-medium">Recepción, autorización y RIDE de prueba</summary>
        <div class="mt-2 space-y-2" aria-live="polite">
          @if (estadoLocal(); as estado) {
            <p>Recepción: {{ etiqueta(estado.seguimiento?.recepcion) }}</p>
            <p>Autorización simulada: {{ etiqueta(estado.seguimiento?.autorizacion) }}</p>
            @if (estado.seguimiento?.autorizacion?.numeroAutorizacion; as numero) {
              <p class="break-all">N.º de autorización simulada: {{ numero }}</p>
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
                  (click)="procesar('recepcion')">Enviar al simulador local</button>
              }
              @if (puedeConsultar()) {
                <button type="button" class="btn-secondary" [disabled]="procesando()"
                  (click)="procesar('autorizacion')">Consultar autorización simulada</button>
              }
              @if (estado.seguimiento?.autorizacion?.estado === 'AUTORIZADO') {
                <button type="button" class="btn-secondary" [disabled]="procesando()"
                  (click)="descargarRide()">Descargar RIDE de prueba</button>
              }
            </div>
            @if (estado.seguimiento?.autorizacion?.estado === 'AUTORIZADO' && estado.destinatarioPrueba) {
              <p>Buzón local: {{ estado.destinatarioPrueba }}</p>
              @if (correoEntregado(); as destinatario) {
                <p class="text-green-800">El buzón local confirmó la entrega a {{ destinatario }}.</p>
              } @else {
                <button type="button" class="btn-secondary" [disabled]="procesando()"
                  (click)="enviarCorreo()">Enviar XML y RIDE al buzón local</button>
              }
            }
          }
          <button type="button" class="btn-secondary" [disabled]="procesando()"
            (click)="actualizarEstado()">Actualizar estado</button>
          @if (errorLocal()) { <p role="alert" class="text-red-800">{{ errorLocal() }}</p> }
        </div>
      </details>
    </div>
  `,
})
export class XmlFirmadoPruebaComponent {
  readonly operacion = input.required<'ventas' | 'devoluciones'>();
  readonly documentoId = input.required<string>();
  readonly nombre = input.required<string>();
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
  protected readonly procesando = signal(false);
  protected readonly errorLocal = signal('');
  protected readonly correoEntregado = signal('');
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
  private readonly documento = computed(() => ({
    tipo: this.operacion() === 'ventas' ? 'FACTURA' : 'NOTA_CREDITO',
    documentoId: this.documentoId(),
  }));
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);

  protected etiqueta(resultado?: ResultadoLocal | null) {
    return resultado ? ESTADOS_LOCALES[resultado.estado] ?? resultado.estado : 'Sin consultar';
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
    this.errorLocal.set('');
    this.procesando.set(true);
    this.http.post<SeguimientoLocal>(`${this.conector}/${operacion}`, this.documento()).pipe(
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

  protected enviarCorreo() {
    if (this.procesando() || this.correoEntregado()) return;
    this.errorLocal.set('');
    this.procesando.set(true);
    this.http.post<{ destinatario: string }>(`${this.conector}/correo`, this.documento()).pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.procesando.set(false)),
    ).subscribe({
      next: respuesta => this.correoEntregado.set(respuesta.destinatario),
      error: respuesta => this.mostrarErrorLocal(respuesta),
    });
  }

  private async mostrarErrorLocal(respuesta: HttpErrorResponse) {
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

  protected descargar(registrar = false) {
    this.error.set('');
    this.ocupado.set(true);
    const url = `${API_URL}/${this.operacion()}/${this.documentoId()}/xml-firmado-prueba`;
    const opciones = { responseType: 'text' as const };
    const solicitud = this.operacion() === 'devoluciones' || registrar
      ? this.http.post(url, registrar ? { codigosIva: this.codigosIva, pagos: this.pagos } : {}, opciones)
      : this.http.get(url, opciones);
    solicitud.pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.ocupado.set(false)),
    ).subscribe({
      next: xml => {
        this.editarReglas.set(false);
        this.guardarArchivo(new Blob([xml], { type: 'application/xml;charset=utf-8' }), this.nombre() + '.xml');
        if (this.estadoLocal()) this.actualizarEstado();
      },
      error: (respuesta: HttpErrorResponse) => {
        const alternativa = 'No se pudo generar el XML firmado de prueba.';
        try {
          const datos = JSON.parse(respuesta.error);
          if (datos.codigo === 'FALTAN_REGLAS_XML') {
            this.codigosIva = this.lineas().map(linea => linea.codigoIvaSri ?? '');
            this.pagos = [{ codigo: '', importe: this.total(), plazoDias: this.plazo() }];
            this.editarReglas.set(true);
            return;
          }
          this.error.set(typeof datos.message === 'string' ? datos.message : alternativa);
        } catch {
          this.error.set(alternativa);
        }
      },
    });
  }
}
