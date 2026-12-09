import { describe, expect, it } from 'vitest';
import { leerRolCsv, PLANTILLA_ROL, resumirRol } from './rol-pagos.csv';

describe('Importación del rol de pagos', () => {
  it('lee la plantilla de Excel con BOM y conserva los centavos', () => {
    const filas = leerRolCsv('\uFEFF' + PLANTILLA_ROL.replaceAll('\n', '\r\n'));
    expect(resumirRol(filas)).toMatchObject({ remuneracion: 80_000, aportePatronal: 8_920, liquido: 69_940 });
  });

  it('admite CSV con coma delimitadora y punto decimal', () => {
    const [cabecera] = PLANTILLA_ROL.split('\n');
    const filas = leerRolCsv(cabecera.replaceAll(';', ',') + '\n"9.00",0,0,1.25,0,0,9.00');
    expect(filas[0]).toMatchObject({ remuneracion: 900, aportePatronal: 125, liquido: 900 });
  });

  it('rechaza un líquido descuadrado y columnas que no pertenecen a la plantilla', () => {
    expect(() => leerRolCsv(PLANTILLA_ROL.replace('699,40', '699,41'))).toThrow('el líquido');
    expect(() => leerRolCsv(PLANTILLA_ROL.replace('remuneracion', 'empleado'))).toThrow('columnas');
  });
});
