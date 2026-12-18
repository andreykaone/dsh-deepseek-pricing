export const CBR_DAILY_URL = 'https://www.cbr.ru/scripts/XML_daily.asp';

const FETCH_TIMEOUT_MS = 15000;
const MAX_BODY_BYTES = 128 * 1024;

function tag(block, name) {
  const match = block.match(new RegExp('<' + name + '>\\s*([\\s\\S]*?)\\s*</' + name + '>', 'i'));
  return match ? match[1].trim() : null;
}

function numberFromCbr(value) {
  return Number.parseFloat(value.replace(/\s/g, '').replace(',', '.'));
}

function isoDate(value) {
  const match = value.match(/^(\d{2})\.(\d{2})\.(\d{4})$/);
  if (!match) return null;
  return match[3] + '-' + match[2] + '-' + match[1];
}

function valuteBlock(xml, code) {
  for (const match of xml.matchAll(/<Valute\b[^>]*>([\s\S]*?)<\/Valute>/gi)) {
    if (tag(match[1], 'CharCode')?.toUpperCase() === code) return match[1];
  }
  return null;
}

function cbrRate(xml, code) {
  const block = valuteBlock(xml, code);
  if (block === null) throw new Error(code + ' was not found in the CBR exchange-rate feed');
  const nominalText = tag(block, 'Nominal');
  const valueText = tag(block, 'Value');
  if (nominalText === null || valueText === null) {
    throw new Error(code + ' rate in the CBR feed has no Nominal or Value');
  }
  const nominal = numberFromCbr(nominalText);
  const value = numberFromCbr(valueText);
  if (!Number.isFinite(nominal) || nominal <= 0 || !Number.isFinite(value) || value <= 0) {
    throw new Error('CBR returned an invalid ' + code + ' rate');
  }
  return value / nominal;
}

/** Parse the official CBR daily XML and return its USD/RUB and CNY/RUB rates. */
export function parseCbrRatesXml(xml) {
  if (typeof xml !== 'string' || xml.trim() === '') {
    throw new Error('CBR exchange-rate feed is empty');
  }
  const rootDate = xml.match(/<ValCurs\b[^>]*\bDate="([^"]+)"/i);
  if (!rootDate) throw new Error('CBR exchange-rate date was not found');
  const date = isoDate(rootDate[1]);
  if (date === null || !Number.isFinite(Date.parse(date + 'T00:00:00Z'))) {
    throw new Error('CBR returned an invalid exchange-rate date');
  }
  return { usdRub: cbrRate(xml, 'USD'), cnyRub: cbrRate(xml, 'CNY'), date };
}

export async function fetchCbrRates() {
  const response = await fetch(CBR_DAILY_URL, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { accept: 'application/xml, text/xml;q=0.9' },
  });
  if (!response.ok) {
    throw new Error('CBR feed answered HTTP ' + response.status);
  }
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    throw new Error('CBR feed body is too large');
  }
  const body = await response.arrayBuffer();
  if (body.byteLength > MAX_BODY_BYTES) {
    throw new Error('CBR feed body is too large');
  }
  // Every field read below is an ASCII tag, number, or date. Latin-1 keeps
  // those bytes intact without depending on a windows-1251 decoder being
  // available in the Host runtime; Cyrillic currency names are not used.
  const xml = Buffer.from(body).toString('latin1');
  return {
    ...parseCbrRatesXml(xml),
    source: CBR_DAILY_URL,
    fetchedAt: new Date().toISOString(),
  };
}
