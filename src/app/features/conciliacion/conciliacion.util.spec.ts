import { HttpErrorResponse } from '@angular/common/http';
import {
  MovimientoContable,
  ResultadoConciliacion,
  celdaCsvSegura,
  construirMapeo,
  construirCsv,
  decodificarCsv,
  desplazarDias,
  libroDentroDelRango,
  mensajeError,
  rangoExtracto,
  totalesPorTipo,
  validarCsvPrevio,
  validarTolerancia,
} from './conciliacion.util';

const OK = 'fecha,descripcion,monto,tipo\n2026-10-13,Pago,10.00,CREDITO';
const mov = (fecha: string, id = fecha): MovimientoContable => ({
  asientoDetalleId: id, asientoId: 'a', numeroAsiento: 1, fecha: `${fecha}T00:00:00.000Z`, glosa: 'g', monto: 1, tipo: 'DEBITO',
});

describe('validarCsvPrevio', () => {
  it('acepta un CSV correcto, con BOM, CRLF y encabezado en mayúsculas', () => {
    expect(validarCsvPrevio(OK)).toBeNull();
    expect(validarCsvPrevio('\uFEFFFecha,Descripcion,Monto,Tipo\r\n2026-10-13,Pago,1,DEBITO\r\n')).toBeNull();
  });
  it('rechaza vacío, sin movimientos y más de 1 MiB; el formato de columnas lo decide el servidor', () => {
    expect(validarCsvPrevio('')).toMatch(/Carga/);
    expect(validarCsvPrevio('   \n ')).toMatch(/Carga/);
    expect(validarCsvPrevio('Fecha;Detalle;Importe\n13/10/2026;Pago;10,00')).toBeNull(); // variantes: no se bloquea en el cliente
    expect(validarCsvPrevio('fecha,descripcion,monto,tipo\n')).toMatch(/al menos un movimiento/);
    expect(validarCsvPrevio(OK + '\n' + 'x'.repeat(1024 * 1024))).toMatch(/1 MiB/);
  });
});

describe('validarTolerancia', () => {
  it.each([0, 5, 365])('acepta %s', (v) => expect(validarTolerancia(v)).toBeNull());
  it.each([-1, 366, 1.5, null, NaN, '5'])('rechaza %s', (v) => expect(validarTolerancia(v)).not.toBeNull());
});

describe('decodificarCsv', () => {
  it('lee UTF-8', () => {
    const b = new TextEncoder().encode('Depósito').buffer as ArrayBuffer;
    expect(decodificarCsv(b)).toEqual({ texto: 'Depósito', codificacion: 'utf-8' });
  });
  it('cae a Windows-1252 cuando no es UTF-8 válido', () => {
    const b = new Uint8Array([0x44, 0x65, 0x70, 0xf3, 0x73, 0x69, 0x74, 0x6f]).buffer as ArrayBuffer; // "Depósito" en 1252
    expect(decodificarCsv(b)).toEqual({ texto: 'Depósito', codificacion: 'windows-1252' });
  });
});

describe('totalesPorTipo', () => {
  it('suma en centavos sin error de punto flotante', () => {
    const t = totalesPorTipo([
      { monto: 0.1, tipo: 'CREDITO' }, { monto: 0.2, tipo: 'CREDITO' }, { monto: 10.05, tipo: 'DEBITO' },
    ]);
    expect(t).toEqual({ creditos: 0.3, debitos: 10.05, cantidad: 3 });
  });
});

describe('rango del extracto y filtro de vista', () => {
  const r: ResultadoConciliacion = {
    cuentaId: 'c', totalTransaccionesBanco: 2, totalConciliadas: 1,
    conciliados: [{ banco: { fecha: '2026-10-10T00:00:00.000Z', descripcion: 'a', monto: 1, tipo: 'DEBITO' }, libro: mov('2026-10-10') }],
    pendientesEnBanco: [{ fecha: '2026-10-20T00:00:00.000Z', descripcion: 'b', monto: 2, tipo: 'CREDITO' }],
    pendientesEnLibros: [],
  };
  it('calcula desde/hasta con conciliados y pendientes', () => {
    expect(rangoExtracto(r)).toEqual({ desde: '2026-10-10', hasta: '2026-10-20' });
    expect(rangoExtracto({ ...r, conciliados: [], pendientesEnBanco: [] })).toBeNull();
  });
  it('desplaza días cruzando mes y año', () => {
    expect(desplazarDias('2026-10-01', -5)).toBe('2026-09-26');
    expect(desplazarDias('2026-12-30', 5)).toBe('2027-01-04');
  });
  it('filtra por rango ± tolerancia; sin rango no oculta nada', () => {
    const lista = [mov('2026-09-01'), mov('2026-10-06'), mov('2026-10-25'), mov('2026-10-26')];
    expect(libroDentroDelRango(lista, { desde: '2026-10-10', hasta: '2026-10-20' }, 5).map((m) => m.fecha.slice(0, 10)))
      .toEqual(['2026-10-06', '2026-10-25']);
    expect(libroDentroDelRango(lista, null, 5)).toHaveLength(4);
  });
});

describe('CSV de salida', () => {
  it('neutraliza fórmulas y escapa comillas, comas y saltos de línea', () => {
    expect(celdaCsvSegura('=1+1')).toBe("'=1+1");
    expect(celdaCsvSegura('@cmd')).toBe("'@cmd");
    expect(celdaCsvSegura('Pago, "A"')).toBe('"Pago, ""A"""');
    expect(celdaCsvSegura('normal')).toBe('normal');
    expect(celdaCsvSegura(12.5)).toBe('12.5');
  });
  it('arma filas con CRLF', () => {
    expect(construirCsv(['a', 'b'], [[1, 'x']])).toBe('a,b\r\n1,x\r\n');
  });
});

describe('mensajeError', () => {
  const e = (status: number, error?: unknown) => new HttpErrorResponse({ status, error });
  it('traduce los casos habituales', () => {
    expect(mensajeError(e(0))).toMatch(/Sin conexión/);
    expect(mensajeError(e(413))).toMatch(/demasiado grande/);
    expect(mensajeError(e(403, { message: 'Tu rol no tiene permiso para realizar esta operación' }))).toMatch(/Tu rol/);
    expect(mensajeError(e(403))).toMatch(/no tiene permiso/);
    expect(mensajeError(e(400, { message: ['a', 'b'] }))).toBe('a, b');
    expect(mensajeError(e(400, { message: 'Fila 2: tipo DEBITO o CREDITO requerido' }))).toMatch(/Fila 2/);
    expect(mensajeError(e(500))).toMatch(/No se pudo/);
  });
});

describe('construirMapeo', () => {
  const vacio = { formatoFecha: '' as const, montoConSigno: false, columnas: {} };
  it('sin nada lleno no envía mapeo', () => {
    expect(construirMapeo(vacio)).toBeUndefined();
    expect(construirMapeo({ ...vacio, columnas: { fecha: '  ', monto: '' } })).toBeUndefined();
  });
  it('envía solo lo llenado; números de columna como número y nombres como texto', () => {
    expect(construirMapeo({ formatoFecha: 'DMY', montoConSigno: true, columnas: { fecha: '3', descripcion: 'Detalle del movimiento', tipo: ' ' } }))
      .toEqual({ fecha: 3, descripcion: 'Detalle del movimiento', montoConSigno: true, formatoFecha: 'DMY' });
  });
});
