export interface LineaCompra {
  productoId?: string;
  descripcion: string;
  cantidad: string;
  base: number;
  iva: number;
}

export interface FacturaXml {
  numero: string;
  ambiente: number;
  autorizacion: string;
  fecha: string;
  emisor: string;
  receptor: string;
  total: number;
  lineas: LineaCompra[];
}

function documento(xml: string): Element {
  if (/<!\s*(DOCTYPE|ENTITY)\b/i.test(xml)) throw new Error('El XML contiene declaraciones no admitidas.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagNameNS('*', 'parsererror').length) throw new Error('El XML de factura no es válido.');
  return doc.documentElement;
}

function hijos(padre: Element, nombre: string): Element[] {
  return Array.from(padre.children).filter(hijo => hijo.localName === nombre && !hijo.namespaceURI);
}

function campo(padre: Element, nombre: string, opcional = false): Element | undefined {
  const lista = hijos(padre, nombre);
  if (lista.length > 1 || (!opcional && !lista.length)) throw new Error('Revisa el campo ' + nombre + ' del XML.');
  return lista[0];
}

function valor(padre: Element, nombre: string): string {
  const texto = campo(padre, nombre)?.textContent?.trim();
  if (!texto) throw new Error('Falta el valor de ' + nombre + ' en el XML.');
  return texto;
}

function importe(nodo: Element, nombre: string): number {
  const texto = valor(nodo, nombre);
  if (!/^\d{1,12}(?:\.\d{1,2}0*)?$/.test(texto)) throw new Error('Importe inválido en ' + nombre + '.');
  return Math.round(Number(texto) * 100);
}

function leerLinea(nodo: Element): LineaCompra {
  const cantidad = valor(nodo, 'cantidad');
  if (!/^\d{1,9}(?:\.\d{1,6})?$/.test(cantidad) || Number(cantidad) <= 0) throw new Error('Cantidad inválida en el XML.');
  const impuestos = campo(nodo, 'impuestos', true);
  const iva = impuestos ? hijos(impuestos, 'impuesto').reduce((acc, impuesto) => {
    const monto = importe(impuesto, 'valor');
    if (valor(impuesto, 'codigo') !== '2' && monto) throw new Error('La importación admite facturas con IVA; otros impuestos con importe requieren revisión.');
    return acc + monto;
  }, 0) : 0;
  return { descripcion: valor(nodo, 'descripcion'), cantidad, base: importe(nodo, 'precioTotalSinImpuesto') / 100, iva: iva / 100 };
}

export function leerFacturaXml(xml: string): FacturaXml {
  let raiz = documento(xml);
  let autorizacion: string | undefined;
  if (raiz.localName === 'autorizacion' && !raiz.namespaceURI) {
    if (valor(raiz, 'estado') !== 'AUTORIZADO') throw new Error('El archivo indica que el comprobante no está autorizado.');
    autorizacion = valor(raiz, 'numeroAutorizacion');
    const cuerpo = campo(raiz, 'comprobante')!;
    raiz = cuerpo.firstElementChild ?? documento(cuerpo.textContent?.trim() ?? '');
  }
  if (raiz.localName !== 'factura' || raiz.namespaceURI || !['1.0.0', '1.1.0', '2.0.0', '2.1.0'].includes(raiz.getAttribute('version') || '')) {
    throw new Error('Selecciona un XML de factura del SRI en una versión compatible.');
  }
  const tributos = campo(raiz, 'infoTributaria')!;
  const info = campo(raiz, 'infoFactura')!;
  const clave = valor(tributos, 'claveAcceso');
  const emisor = valor(tributos, 'ruc');
  const receptor = valor(info, 'identificacionComprador');
  const ambiente = Number(valor(tributos, 'ambiente'));
  const numero = [valor(tributos, 'estab'), valor(tributos, 'ptoEmi'), valor(tributos, 'secuencial')].join('-');
  const fecha = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(valor(info, 'fechaEmision'));
  if (valor(tributos, 'codDoc') !== '01' || !/^\d{49}$/.test(clave) || (autorizacion && clave !== autorizacion)
    || !/^\d{13}$/.test(emisor) || !/^\d{13}$/.test(receptor) || ![1, 2].includes(ambiente)
    || !/^\d{3}-\d{3}-\d{9}$/.test(numero) || !fecha) throw new Error('Revisa la identificación de la factura XML.');
  const [, dia, mes, anio] = fecha;
  if (clave.slice(0, 8) !== dia + mes + anio || clave.slice(8, 10) !== '01' || clave.slice(10, 23) !== emisor ||
    clave[23] !== String(ambiente) || clave.slice(24, 39) !== numero.replaceAll('-', '')) {
    throw new Error('La clave de acceso no coincide con los datos de la factura.');
  }
  const detalles = hijos(campo(raiz, 'detalles')!, 'detalle');
  if (!detalles.length || detalles.length > 200) throw new Error('El XML debe tener entre 1 y 200 líneas.');
  const lineas = detalles.map(leerLinea);
  const subtotal = lineas.reduce((suma, l) => suma + Math.round(l.base * 100), 0);
  const iva = lineas.reduce((suma, l) => suma + Math.round(l.iva * 100), 0);
  const total = importe(info, 'importeTotal');
  if (subtotal !== importe(info, 'totalSinImpuestos') || total !== subtotal + iva) {
    throw new Error('Los totales del XML no coinciden con sus líneas, o incluyen importes adicionales.');
  }
  if (campo(info, 'moneda', true) && !/^(USD|D[ÓO]LAR(?:ES)?)$/i.test(valor(info, 'moneda').replace(/\s+/g, ' '))) {
    throw new Error('La factura debe estar expresada en USD.');
  }
  return { numero, ambiente, autorizacion: clave, fecha: [anio, mes, dia].join('-'), emisor, receptor, total: total / 100, lineas };
}
