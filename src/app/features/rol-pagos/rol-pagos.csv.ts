export const COLUMNAS_ROL = [
  ['remuneracion', 'remuneracion'],
  ['beneficios', 'beneficios'],
  ['aporte_personal', 'aportePersonal'],
  ['aporte_patronal', 'aportePatronal'],
  ['retencion_renta', 'retencionRenta'],
  ['otros_descuentos', 'otrosDescuentos'],
  ['liquido', 'liquido'],
] as const;

type Concepto = typeof COLUMNAS_ROL[number][1];
export type FilaRol = Record<Concepto, number>;

export const PLANTILLA_ROL = COLUMNAS_ROL.map(([columna]) => columna).join(';') +
  '\n800,00;0,00;75,60;89,20;15,00;10,00;699,40\n';

export function leerRolCsv(texto: string): FilaRol[] {
  const [cabecera, ...datos] = texto.replace(/^\uFEFF/, '').split(/\r?\n/);
  const separador = cabecera.includes(';') ? ';' : ',';
  const campos = (linea: string) => linea.split(separador).map(valor => valor.trim().replace(/^"([^"]*)"$/, '$1'));
  const columnas = campos(cabecera);
  if (columnas.length !== COLUMNAS_ROL.length || COLUMNAS_ROL.some(([nombre], i) => columnas[i] !== nombre)) {
    throw new Error('Las columnas no coinciden con la plantilla del rol de pagos.');
  }
  const filas: FilaRol[] = [];
  for (const [indice, linea] of datos.entries()) {
    if (!linea.trim()) continue;
    const valores = campos(linea);
    const numero = indice + 2;
    if (valores.length !== COLUMNAS_ROL.length) throw new Error(`Línea ${numero}: se esperaban siete importes.`);
    const fila = Object.fromEntries(COLUMNAS_ROL.map(([nombre, clave], i) => {
      const valor = valores[i];
      if (!/^\d{1,10}(?:[.,]\d{1,2})?$/.test(valor) || (separador === ',' && valor.includes(','))) {
        throw new Error(`Línea ${numero}: escribe un importe en ${nombre}, sin separador de miles. Usa 0 si no aplica.`);
      }
      const [entero, decimal = ''] = valor.split(/[.,]/);
      return [clave, Number(entero) * 100 + Number(decimal.padEnd(2, '0'))];
    })) as FilaRol;
    if (fila.remuneracion + fila.beneficios <= 0 ||
        fila.remuneracion + fila.beneficios - fila.aportePersonal - fila.retencionRenta - fila.otrosDescuentos !== fila.liquido) {
      throw new Error(`Línea ${numero}: el líquido debe ser igual a los ingresos menos los descuentos.`);
    }
    filas.push(fila);
    if (filas.length > 500) throw new Error('La plantilla admite hasta 500 filas de empleados.');
  }
  if (!filas.length) throw new Error('El archivo no contiene importes.');
  return filas;
}

export function resumirRol(filas: FilaRol[]): FilaRol {
  const totales: FilaRol = { remuneracion: 0, beneficios: 0, aportePersonal: 0, aportePatronal: 0, retencionRenta: 0, otrosDescuentos: 0, liquido: 0 };
  for (const fila of filas) for (const [, concepto] of COLUMNAS_ROL) totales[concepto] += fila[concepto];
  return totales;
}
