export const PRICING_MARKDOWN_URL = 'https://api-docs.deepseek.com/quick_start/pricing.md';
export const PRICING_PAGE_URL = 'https://api-docs.deepseek.com/quick_start/pricing/';

const FETCH_TIMEOUT_MS = 15000;
const MAX_BODY_BYTES = 256 * 1024;
const PRICE_ITEMS = ['hit', 'miss', 'out'];
const PRICE_PHASES = ['peak', 'off'];

function splitTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function cleanModelId(cell) {
  return cell.replace(/[`*]/g, '').replace(/\(\d+\)\s*$/, '').trim();
}

function parsePrice(cell) {
  const digits = cell.replace(/[^\d.]/g, '');
  const value = Number.parseFloat(digits);
  if (!Number.isFinite(value) || value < 0) {
    throw new Error('Could not parse price cell: ' + JSON.stringify(cell));
  }
  return value;
}

function parseLastModified(value) {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function parsePricingMarkdown(markdown, meta = {}) {
  if (typeof markdown !== 'string' || markdown.trim() === '') {
    throw new Error('Pricing page is empty');
  }

  const lines = markdown.split(/\r?\n/);
  const rows = lines
    .map((line) => line.trim())
    .filter((line) => line.startsWith('|'))
    .map(splitTableRow);

  const header = rows.find(
    (cells) => cells.some((cell) => cell === 'MODEL') && cells.some((cell) => /deepseek/i.test(cell))
  );
  if (!header) throw new Error('Model table header was not found');

  const modelColumns = [];
  header.forEach((cell, index) => {
    const id = cleanModelId(cell);
    if (!id || id.toUpperCase() === 'MODEL') return;
    if (!/^[a-z0-9][a-z0-9._-]*$/i.test(id)) return;
    if (id.toLowerCase().startsWith('deepseek')) modelColumns.push({ id, index });
  });
  if (modelColumns.length === 0) throw new Error('No DeepSeek models were found in the pricing table');

  const models = modelColumns.map(({ id }) => ({
    id,
    version: null,
    prices: {},
  }));
  const byId = new Map(models.map((model) => [model.id, model]));

  const versionRow = rows.find((cells) => cells[0] === 'MODEL VERSION');
  if (versionRow) {
    for (const column of modelColumns) {
      const version = (versionRow[column.index] || '').replace(/\s+/g, ' ').trim();
      if (version) byId.get(column.id).version = version;
    }
  }

  for (const cells of rows) {
    if (!cells[0] || !cells[0].toUpperCase().startsWith('PRICING')) continue;
    const upper = cells.map((cell) => cell.toUpperCase());
    const phase = upper.includes('OFF-PEAK') ? 'off' : upper.includes('PEAK') ? 'peak' : null;
    if (!phase) continue;
    const label = upper.slice(1).join(' ');
    const item = label.includes('CACHE HIT')
      ? 'hit'
      : label.includes('CACHE MISS')
        ? 'miss'
        : label.includes('OUTPUT')
          ? 'out'
          : null;
    if (!item) continue;

    for (const column of modelColumns) {
      const cell = cells[column.index];
      if (cell === undefined) {
        throw new Error('Missing price column for ' + column.id);
      }
      const model = byId.get(column.id);
      if (!model.prices[item]) model.prices[item] = {};
      model.prices[item][phase] = parsePrice(cell);
    }
  }

  for (const model of models) {
    for (const item of PRICE_ITEMS) {
      for (const phase of PRICE_PHASES) {
        if (!model.prices[item] || typeof model.prices[item][phase] !== 'number') {
          throw new Error('Missing ' + phase + ' ' + item + ' price for ' + model.id);
        }
      }
    }
    if (!model.version) model.version = model.id;
  }

  const scheduleLine = lines.find((line) => /Peak hours are/i.test(line));
  if (!scheduleLine) throw new Error('Peak-hours text was not found');

  const windows = [];
  const rangePattern = /(\d{1,2}):(\d{2})\s*[-\u2013\u2014]\s*(\d{1,2}):(\d{2})/g;
  for (let match; (match = rangePattern.exec(scheduleLine)) !== null; ) {
    const start = Number(match[1]) * 60 + Number(match[2]);
    const end = Number(match[3]) * 60 + Number(match[4]);
    if (end > start) windows.push([start, end]);
  }
  if (windows.length === 0) throw new Error('Peak-hour windows were not found');

  return {
    source: PRICING_PAGE_URL,
    sourceMarkdown: PRICING_MARKDOWN_URL,
    lastModified: parseLastModified(meta.lastModified),
    schedule: { utcWindows: windows },
    models,
  };
}

export async function fetchPricing() {
  const response = await fetch(PRICING_MARKDOWN_URL, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    headers: { accept: 'text/markdown, text/plain;q=0.9' },
  });
  if (!response.ok) {
    throw new Error('Pricing page answered HTTP ' + response.status);
  }
  const declaredLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_BODY_BYTES) {
    throw new Error('Pricing page body is too large');
  }
  const markdown = await response.text();
  if (markdown.length > MAX_BODY_BYTES) {
    throw new Error('Pricing page body is too large');
  }
  const parsed = parsePricingMarkdown(markdown, {
    lastModified: response.headers.get('last-modified'),
  });
  return { ...parsed, fetchedAt: new Date().toISOString() };
}
