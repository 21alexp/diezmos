// Lee el dólar oficial en https://www.bcv.org.ve/ y lo guarda en tasas-bcv.json
// Sin dependencias. Requiere Node 18 o superior.
import https from 'node:https';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const URL_BCV = 'https://www.bcv.org.ve/';
const ARCHIVO = new URL('../tasas-bcv.json', import.meta.url);
const MESES = { enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6, julio: 7, agosto: 8, septiembre: 9, setiembre: 9, octubre: 10, noviembre: 11, diciembre: 12 };

// El sitio del BCV suele traer la cadena de certificados incompleta, por eso
// esta única consulta (solo lectura, sin datos privados) no valida el certificado.
function descargar(url, saltos = 0) {
  return new Promise((ok, fallo) => {
    const req = https.get(url, {
      rejectUnauthorized: false,
      timeout: 30000,
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; TasaBCV/1.0)', 'Accept-Language': 'es-VE,es;q=0.9' }
    }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && saltos < 5) {
        res.resume();
        return descargar(new URL(res.headers.location, url).href, saltos + 1).then(ok, fallo);
      }
      if (res.statusCode !== 200) { res.resume(); return fallo(new Error('El BCV respondió HTTP ' + res.statusCode)); }
      const partes = [];
      res.on('data', d => partes.push(d));
      res.on('end', () => ok(Buffer.concat(partes).toString('utf8')));
    });
    req.on('timeout', () => req.destroy(new Error('Tiempo de espera agotado')));
    req.on('error', fallo);
  });
}

const NUM = /(\d{1,3}(?:\.\d{3})+|\d+),(\d{2,})/;
const aTexto = h => h
  .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>/gi, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
const aNumero = t => Math.round(parseFloat(t.replace(/\./g, '').replace(',', '.')) * 1e8) / 1e8;

export function leerTasa(html) {
  let usd = null, visto = '';
  // 1) Bloque id="dolar": se toma hasta el siguiente bloque de otra moneda.
  for (const m of html.matchAll(/id=["']dolar["']/gi)) {
    let trozo = html.slice(m.index + 1, m.index + 30000);
    const fin = trozo.search(/id=["'](?:euro|yuan|lira|rublo|libra|yen)["']/i);
    if (fin > 0) trozo = trozo.slice(0, fin);
    const t = aTexto(trozo);
    visto = visto || t.slice(0, 300);
    const n = t.match(NUM);
    if (n) { usd = aNumero(n[0]); break; }
  }
  // 2) Respaldo: en el texto de toda la página, el número que sigue a "USD".
  if (usd === null) {
    const t = aTexto(html);
    const n = t.match(new RegExp('\\bUSD\\b\\s*' + NUM.source));
    if (n) usd = aNumero(n[0].replace(/^USD\s*/i, ''));
    else visto = visto || t.slice(0, 300);
  }
  if (usd === null) throw new Error('No se encontró el número del dólar. Texto visto: "' + visto + '"');
  if (!(usd > 0 && usd < 1e6)) throw new Error('Valor de dólar no válido: ' + usd);

  let fecha = (html.match(/date-display-single[^>]*content=["'](\d{4}-\d{2}-\d{2})/i) || [])[1];
  if (!fecha) {
    const t = aTexto(html).match(/Fecha\s+Valor:?\s*[A-Za-zÁÉÍÓÚáéíóúñÑ]+,?\s*(\d{1,2})\s+(?:de\s+)?([A-Za-zñÑ]+)\s+(?:de\s+)?(\d{4})/i);
    const mes = t && MESES[t[2].toLowerCase()];
    if (mes) fecha = `${t[3]}-${String(mes).padStart(2, '0')}-${String(t[1]).padStart(2, '0')}`;
  }
  if (!fecha) throw new Error('No se encontró la "Fecha Valor" en la página del BCV');
  return { fecha, usd };
}

async function principal() {
  const { fecha, usd } = leerTasa(await descargar(URL_BCV));
  const dif = (new Date(fecha) - Date.now()) / 864e5;
  if (dif > 10 || dif < -15) throw new Error(`La fecha valor ${fecha} es sospechosa; no se guardó nada`);

  let datos = { historial: {} };
  try { datos = JSON.parse(await readFile(ARCHIVO, 'utf8')); } catch { /* primera ejecución */ }
  datos.historial = datos.historial && typeof datos.historial === 'object' ? datos.historial : {};
  datos.historial[fecha] = usd;
  const claves = Object.keys(datos.historial).sort();
  for (const k of claves.slice(0, Math.max(0, claves.length - 800))) delete datos.historial[k];

  const salida = {
    actualizado: new Date().toISOString(),
    fuente: URL_BCV,
    actual: { fecha, usd },
    historial: Object.fromEntries(Object.entries(datos.historial).sort())
  };
  await writeFile(ARCHIVO, JSON.stringify(salida, null, 2) + '\n');
  console.log(`Dólar BCV: ${usd} Bs · fecha valor ${fecha}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  principal().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
}
