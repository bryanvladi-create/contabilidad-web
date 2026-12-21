import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER } from 'rxjs';
import { API_URL } from '../../core/api.config';
import { AuthService } from '../../core/auth.service';
import { DevolucionesComponent } from './devoluciones.component';

describe('DevolucionesComponent — notas de crédito', () => {
  it('identifica y filtra la nota por su propio número y conserva la factura de origen', async () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: AuthService, useValue: { usuario: () => null, empresaCambiando$: NEVER } }],
    });
    const fixture = TestBed.createComponent(DevolucionesComponent);
    const http = TestBed.inject(HttpTestingController);
    await fixture.whenStable();
    const datos = { tipo: 'VENTA', ambienteVenta: 2, factura: '001-002-000001201', fecha: '2026-01-01',
      motivo: 'Ensayo', referencia: null, numeroAsiento: '42', total: '10', aplicadoSaldo: '10', reembolso: '0', lineas: [] };
    http.expectOne(API_URL + '/devoluciones').flush([
      { ...datos, id: 'nota', numeroNotaCredito: '001-002-000000081', emisionRealArchivada: true },
      { ...datos, id: 'otra', factura: '001-002-000001203' },
    ]);
    fixture.detectChanges();
    const pagina: HTMLElement = fixture.nativeElement;
    const buscador = pagina.querySelector<HTMLInputElement>('input[type="search"]')!;
    buscador.value = '001-002-000000081';
    buscador.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const resumen = pagina.querySelector('details > summary')?.textContent;
    expect(resumen).toContain('Nota de crédito 001-002-000000081');
    expect(resumen).toContain('Factura 001-002-000001201');
    expect(pagina.textContent).not.toContain('001-002-000001203');
    expect(pagina.textContent).toContain('Comprobante autorizado SRI');
    http.verify();
  });
});
