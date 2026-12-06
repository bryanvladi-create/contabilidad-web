import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { API_URL } from '../../core/api.config';
import { Formulario104Component } from './formulario-104.component';

const RUTA = `${API_URL}/reportes/formulario-104`;

describe('IVA / Formulario 104', () => {
  let fixture: ComponentFixture<Formulario104Component>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Formulario104Component);
    fixture.componentInstance.cambiarPeriodo('2026-11');
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('consulta el mes seleccionado y muestra los movimientos de una cuenta', () => {
    const componente = fixture.componentInstance;
    componente.consultar();
    const cuenta = {
      id: 'cuenta', codigo: '1.1.3', nombre: 'IVA Compras', tipo: 'IVA_COMPRAS' as const,
      debe: '15.00', haber: '0.00', neto: '15.00', movimientos: 1,
    };
    http.expectOne(`${RUTA}?periodo=2026-11`).flush({ periodo: '2026-11', cuentas: [cuenta] });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('IVA Compras');

    componente.verMovimientos(cuenta);
    http.expectOne(`${RUTA}/movimientos?periodo=2026-11&cuentaId=cuenta&pagina=1`).flush({
      pagina: 1, hayMas: false,
      movimientos: [{ id: 'detalle', numero: '42', fecha: '2026-11-01', glosa: 'Factura local', debe: '15.00', haber: '0.00' }],
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Factura local');
  });

  it('genera una entrada de ejemplo para el mes y muestra los pendientes devueltos', () => {
    const componente = fixture.componentInstance;
    componente.usarEjemplo();
    componente.previsualizar();
    const peticion = http.expectOne(`${RUTA}/vista-previa`);
    expect(peticion.request.method).toBe('POST');
    expect(peticion.request.body).toMatchObject({
      periodo: '2026-11', comprobantes: [{ fechaEmision: '2026-11-01' }],
    });
    peticion.flush({
      periodo: '2026-11', basesBrutas: [], basesNetas: [], notasAplicadas: [],
      pendientes: [{ referencia: 'P1', motivo: 'Tratamiento especial' }],
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Tratamiento especial');

    componente.cambiarPeriodo('2026-12');
    componente.previsualizar();
    http.expectNone(`${RUTA}/vista-previa`);
    expect(componente.error()).toContain('mismo período');
  });
});
