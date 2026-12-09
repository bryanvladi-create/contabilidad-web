import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { API_URL } from '../../core/api.config';
import { Formulario104Component } from './formulario-104.component';

const RUTA = `${API_URL}/reportes/formulario-104`;

describe('IVA / Formulario 104', () => {
  let fixture: ComponentFixture<Formulario104Component>;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
      { provide: AuthService, useValue: { usuario: () => null } }] });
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

  it('compara compras y ventas en centavos y evita una diferencia definitiva con documentos pendientes', () => {
    const c = fixture.componentInstance;
    const cuenta = (tipo: string, neto: string) => ({ id: tipo, tipo, neto, debe: '0.00', haber: '0.00' });
    c.resumen.set({ periodo: '2026-11', cuentas: [
      cuenta('IVA_COMPRAS', '274.50'), cuenta('IVA_VENTAS', '12.00'),
    ] } as NonNullable<ReturnType<typeof c.resumen>>);
    const vista = {
      periodo: '2026-11', notasAplicadas: [], pendientes: [],
      basesBrutas: [
        { casilleroBase: '500', base: '30.00', ivaDeclaradoEnDocumentos: '4.50' },
        { casilleroBase: '501', base: '1800.00', ivaDeclaradoEnDocumentos: '270.00' },
        { casilleroBase: '401', base: '70.00', ivaDeclaradoEnDocumentos: '10.50' },
      ],
      basesNetas: [
        { casilleroBaseBruta: '500', baseNeta: '30.00', ivaNetoEnDocumentos: '4.50' },
        { casilleroBaseBruta: '501', baseNeta: '1800.00', ivaNetoEnDocumentos: '270.00' },
        { casilleroBaseBruta: '401', baseNeta: '70.00', ivaNetoEnDocumentos: '10.50' },
      ],
    };
    c.vista.set(vista);
    fixture.detectChanges();
    expect(c.cotejoIva()?.filas.map((fila) => fila.diferencia)).toEqual(['0,00', '1,50']);
    const vistaDocumental = fixture.nativeElement.querySelector('#iva-documental').parentElement;
    expect(vistaDocumental.textContent).toContain('Activos fijos');
    expect(vistaDocumental.textContent).toContain('Casillero 511');
    expect(vistaDocumental.textContent).toContain('Casillero 521');
    c.vista.set({ ...vista, pendientes: [{ referencia: 'NC', motivo: 'Falta factura original' }] });
    expect(c.cotejoIva()?.filas.every((fila) => fila.diferencia === null)).toBe(true);
  });

  it('compara únicamente el IVA contabilizado de ambos meses y conserva sus importes', () => {
    const c = fixture.componentInstance;
    c.consultar();
    const cuenta = { id: 'iva', nombre: 'IVA ventas', codigo: '2.1.1', tipo: 'IVA_VENTAS',
      neto: '15.01', debe: '0.00', haber: '15.01', movimientos: 1 };
    http.expectOne(`${RUTA}?periodo=2026-11`).flush({ periodo: '2026-11', cuentas: [cuenta] });
    c.periodoComparacion = '2026-10';
    c.consultarComparacion();
    http.expectOne(`${RUTA}?periodo=2026-10`).flush({ periodo: '2026-10', cuentas: [{ ...cuenta, neto: '7.99' }] });
    expect(c.comparacionContable().map((fila) => fila.importesExactos)).toEqual([[null, null], ['15,01', '7,99']]);
    expect(c.vista()).toBeNull();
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
