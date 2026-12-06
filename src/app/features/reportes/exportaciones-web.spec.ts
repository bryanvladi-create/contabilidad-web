import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { API_URL } from '../../core/api.config';
import { AsientosService } from '../asientos/asientos.service';
import { BalanceComprobacionService } from '../balance-comprobacion/balance-comprobacion.service';

describe('contratos HTTP de los criterios y exportaciones de reportes', () => {
  let http: HttpTestingController;
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());

  it('balance de comprobación: por defecto no envía incluirCierre; con false lo envía en consulta, PDF y Excel', () => {
    const api = TestBed.inject(BalanceComprobacionService);
    api.consultar({ desde: '2026-01-01', hasta: '2026-12-31' }).subscribe();
    expect(http.expectOne((r) => r.url === `${API_URL}/reportes/balance-comprobacion`).request.params.has('incluirCierre')).toBe(false);

    const f = { desde: '2026-01-01', hasta: '2026-12-31', incluirCierre: false };
    api.consultar(f).subscribe();
    expect(http.expectOne((r) => r.url === `${API_URL}/reportes/balance-comprobacion`).request.params.get('incluirCierre')).toBe('false');
    api.exportarPdf(f).subscribe();
    expect(http.expectOne((r) => r.url === `${API_URL}/reportes/balance-comprobacion.pdf`).request.params.get('incluirCierre')).toBe('false');
    api.exportarExcel(f).subscribe();
    expect(http.expectOne((r) => r.url === `${API_URL}/reportes/balance-comprobacion.xlsx`).request.params.get('incluirCierre')).toBe('false');
  });

  it('libro diario: PDF y Excel piden el endpoint correcto con el mismo rango', () => {
    const api = TestBed.inject(AsientosService);
    URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => undefined;
    for (const [formato, ruta] of [['pdf', 'libro-diario.pdf'], ['xlsx', 'libro-diario.xlsx']] as const) {
      api.descargarLibroDiario(formato, { fechaDesde: '2026-02-01', fechaHasta: '2026-03-31' }).subscribe();
      const req = http.expectOne((r) => r.url === `${API_URL}/reportes/${ruta}`);
      expect(req.request.responseType).toBe('blob');
      expect(req.request.params.get('fechaDesde')).toBe('2026-02-01');
      expect(req.request.params.get('fechaHasta')).toBe('2026-03-31');
      req.flush(new Blob(['x']));
    }
  });

  it('libro diario: incluirHistorico viaja solo cuando se indica y no contamina el listado', () => {
    const api = TestBed.inject(AsientosService);
    URL.createObjectURL = () => 'blob:x'; URL.revokeObjectURL = () => undefined;
    for (const valor of [false, true]) {
      api.descargarLibroDiario('pdf', { incluirHistorico: valor }).subscribe();
      const req = http.expectOne((r) => r.url === `${API_URL}/reportes/libro-diario.pdf`);
      expect(req.request.params.get('incluirHistorico')).toBe(String(valor));
      req.flush(new Blob(['x']));
    }
    api.descargarLibroDiario('xlsx', {}).subscribe();
    const sin = http.expectOne((r) => r.url === `${API_URL}/reportes/libro-diario.xlsx`);
    expect(sin.request.params.has('incluirHistorico')).toBe(false);
    sin.flush(new Blob(['x']));
    api.listar({ fechaDesde: '2026-01-01' }).subscribe();
    const lista = http.expectOne((r) => r.url === `${API_URL}/asientos`);
    expect(lista.request.params.has('incluirHistorico')).toBe(false);
    lista.flush([]);
  });
});
