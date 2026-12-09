import { describe, expect, it } from 'vitest';
import { leerRetencionXml } from './retencion-xml';

const clave = '1'.repeat(49);
const datos = [
  '<infoTributaria><codDoc>07</codDoc><claveAcceso>', clave, '</claveAcceso>',
  '<ruc>1799991243001</ruc><razonSocial>Emisor ficticio</razonSocial></infoTributaria>',
  '<infoCompRetencion><fechaEmision>09/12/2026</fechaEmision><periodoFiscal>12/2026</periodoFiscal>',
  '<identificacionSujetoRetenido>1799991268001</identificacionSujetoRetenido>',
  '<razonSocialSujetoRetenido>Receptor ficticio</razonSocialSujetoRetenido></infoCompRetencion>',
].join('');
const monto = '<codigo>1</codigo><codigoRetencion>303A</codigoRetencion><baseImponible>100.00</baseImponible>' +
  '<porcentajeRetener>5</porcentajeRetener><valorRetenido>5.00</valorRetenido>';
const sustento = '<codDocSustento>01</codDocSustento><numDocSustento>001001000000001</numDocSustento>' +
  '<fechaEmisionDocSustento>08/12/2026</fechaEmisionDocSustento>';
const v1 = '<comprobanteRetencion version="1.0.0">' + datos + '<impuestos><impuesto>' +
  monto + sustento + '</impuesto></impuestos></comprobanteRetencion>';
const v2 = '<comprobanteRetencion version="2.0.0">' + datos + '<docsSustento><docSustento>' +
  sustento + '<retenciones><retencion>' + monto + '</retencion></retenciones></docSustento></docsSustento></comprobanteRetencion>';

describe('Lectura de comprobantes del SRI', () => {
  it('lee el formato 1.0.0 con el sustento dentro del impuesto', () => {
    const r = leerRetencionXml(v1);
    expect(r).toMatchObject({ fechaEmision: '2026-12-09', periodoFiscal: '2026-12', claveAcceso: clave,
      lineas: [{ impuesto: '1', codigo: '303A', numeroSustento: '001001000000001', valor: '5.00' }] });
  });

  it('lee versión 2.0.0 y comprueba la autorización del envoltorio', () => {
    const autorizacion = '<autorizacion><estado>AUTORIZADO</estado><numeroAutorizacion>' + clave +
      '</numeroAutorizacion><comprobante><![CDATA[' + v2 + ']]></comprobante></autorizacion>';
    expect(leerRetencionXml(autorizacion).lineas[0].fechaSustento).toBe('2026-12-08');
    expect(() => leerRetencionXml(autorizacion.replace('AUTORIZADO', 'NO AUTORIZADO'))).toThrow('no está autorizado');
    expect(() => leerRetencionXml(autorizacion.replace(clave, '2'.repeat(49)))).toThrow('no coincide');
  });

  it('rechaza declaraciones de tipo de documento, XML mal formado y datos repetidos', () => {
    expect(() => leerRetencionXml('<!DOCTYPE comprobanteRetencion>' + v2)).toThrow('declaración');
    expect(() => leerRetencionXml(v2.replace('</docSustento>', ''))).toThrow('bien formado');
    expect(() => leerRetencionXml(v2.replace('<codDoc>07</codDoc>', '<codDoc>07</codDoc><codDoc>01</codDoc>'))).toThrow('codDoc');
  });
});
