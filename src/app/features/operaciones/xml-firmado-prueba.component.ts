import { FormsModule } from '@angular/forms';
import { FORMAS_XML_SRI, TARIFAS_XML_SRI } from './catalogo-fiscal-sri';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { API_URL } from '../../core/api.config';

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
  private readonly http = inject(HttpClient);
  private readonly destroy = inject(DestroyRef);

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
        const descarga = URL.createObjectURL(new Blob([xml], { type: 'application/xml;charset=utf-8' }));
        const enlace = document.createElement('a');
        enlace.href = descarga;
        enlace.download = this.nombre() + '.xml';
        enlace.click();
        setTimeout(() => URL.revokeObjectURL(descarga), 1000);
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
