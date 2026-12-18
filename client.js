window.__ModuleLoader__.load({
  id: '@local/deepseek-pricing',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const NS = 'deepseekPricing';
    const ROUTE_PATH = '/dsh-deepseek-pricing/pricing';
    const SOURCE_PAGE_URL = 'https://api-docs.deepseek.com/quick_start/pricing/';
    const REFRESH_INTERVAL_MS = 10 * 60 * 1000;
    const COST_PROJECTION_KEY = 'deepseekPricing.cost';
    const SUBAGENT_ROW_LIMIT = 5;

    const ROW_KEYS = ['hit', 'miss', 'out'];

    function dateRange(start, end) {
      const out = [];
      const endTime = Date.parse(end + 'T00:00:00Z');
      for (let time = Date.parse(start + 'T00:00:00Z'); time <= endTime; time += 86400000) {
        out.push(new Date(time).toISOString().slice(0, 10));
      }
      return out;
    }

    // Chinese public holidays published by the State Council for 2026 and 2027.
    const HOLIDAYS = new Set([
      ...dateRange('2026-01-01', '2026-01-03'),
      ...dateRange('2026-02-15', '2026-02-23'),
      ...dateRange('2026-04-04', '2026-04-06'),
      ...dateRange('2026-05-01', '2026-05-05'),
      ...dateRange('2026-06-19', '2026-06-21'),
      ...dateRange('2026-09-25', '2026-09-27'),
      ...dateRange('2026-10-01', '2026-10-07'),
      ...dateRange('2027-01-01', '2027-01-03'),
      ...dateRange('2027-02-05', '2027-02-13'),
      ...dateRange('2027-04-03', '2027-04-05'),
      ...dateRange('2027-05-01', '2027-05-05'),
      '2027-06-09',
      '2027-09-15',
      ...dateRange('2027-10-01', '2027-10-07'),
    ]);

    function holidayDataCovers(time) {
      const year = new Date(time).getUTCFullYear();
      return year >= 2026 && year <= 2027;
    }

    function isPeak(time, windows) {
      if (!Array.isArray(windows) || windows.length === 0) return null;
      const date = new Date(time);
      const day = date.getUTCDay();
      if (day === 0 || day === 6) return false;
      if (HOLIDAYS.has(date.toISOString().slice(0, 10))) return false;
      const minutes = date.getUTCHours() * 60 + date.getUTCMinutes();
      return windows.some(
        (range) =>
          Array.isArray(range)
          && range.length === 2
          && minutes >= range[0]
          && minutes < range[1]
      );
    }

    function nextSwitch(time, windows) {
      const current = isPeak(time, windows);
      if (current === null) return null;
      const baseDate = new Date(time);
      baseDate.setUTCHours(0, 0, 0, 0);
      const base = baseDate.getTime();
      for (let day = 0; day < 15; day++) {
        const dayBase = base + day * 86400000;
        const candidates = [dayBase];
        for (const range of windows) {
          if (!Array.isArray(range) || range.length !== 2) continue;
          candidates.push(dayBase + range[0] * 60000, dayBase + range[1] * 60000);
        }
        candidates.sort((left, right) => left - right);
        for (const candidate of candidates) {
          if (candidate > time && isPeak(candidate + 1000, windows) !== current) {
            return candidate;
          }
        }
      }
      return null;
    }

    function formatDuration(ms, t) {
      const total = Math.max(0, Math.ceil(ms / 60000));
      const days = Math.floor(total / 1440);
      const hours = Math.floor((total % 1440) / 60);
      const minutes = total % 60;
      const parts = [];
      if (days > 0) parts.push(days + ' ' + t('unit.d'));
      if (hours > 0) parts.push(hours + ' ' + t('unit.h'));
      if (days === 0 && minutes > 0) parts.push(minutes + ' ' + t('unit.m'));
      if (parts.length === 0) parts.push('0 ' + t('unit.m'));
      return parts.join(' ');
    }

    function formatSwitchTime(time, localeId) {
      try {
        return new Intl.DateTimeFormat(localeId || undefined, {
          timeZone: 'Europe/Moscow',
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(new Date(time));
      } catch {
        const date = new Date(time + 3 * 3600000);
        const pad = (value) => String(value).padStart(2, '0');
        return pad(date.getUTCDate()) + '.' + pad(date.getUTCMonth() + 1)
          + ' ' + pad(date.getUTCHours()) + ':' + pad(date.getUTCMinutes());
      }
    }

    function formatDate(value, localeId) {
      if (!value) return null;
      const time = Date.parse(value);
      if (!Number.isFinite(time)) return null;
      try {
        return new Intl.DateTimeFormat(localeId || undefined, {
          timeZone: 'Europe/Moscow',
          day: 'numeric',
          month: 'short',
          year: 'numeric',
        }).format(new Date(time));
      } catch {
        return new Date(time).toISOString().slice(0, 10);
      }
    }

    function formatPrice(value) {
      const number = Number(value);
      if (!Number.isFinite(number)) return '—';
      const decimals = number < 0.01 ? 3 : 2;
      return '$' + number.toFixed(decimals);
    }

    function formatMskRange(range) {
      const shift = (minutes) => ((minutes + 180) % 1440 + 1440) % 1440;
      const format = (minutes) => {
        const normalized = shift(minutes);
        return String(Math.floor(normalized / 60)).padStart(2, '0')
          + ':' + String(normalized % 60).padStart(2, '0');
      };
      return format(range[0]) + '-' + format(range[1]);
    }

    function buildScheduleText(windows, t) {
      const ranges = windows.map(formatMskRange);
      let list = ranges[0] || '';
      for (let index = 1; index < ranges.length; index++) {
        const separator = index === ranges.length - 1 ? ' ' + t('schedule.and') + ' ' : ', ';
        list += separator + ranges[index];
      }
      return t('schedule.prefix') + ' ' + list + ' ' + t('schedule.suffix');
    }

    function computePanelPosition(rect) {
      const margin = 12;
      const gap = 8;
      const width = Math.min(360, window.innerWidth - margin * 2);
      const left = Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin));
      const above = Math.max(0, rect.top - gap - margin);
      const below = Math.max(0, window.innerHeight - rect.bottom - gap - margin);
      if (above >= 200 || above >= below) {
        return {
          left,
          width,
          bottom: window.innerHeight - rect.top + gap,
          maxHeight: above,
        };
      }
      return {
        left,
        width,
        top: rect.bottom + gap,
        maxHeight: below,
      };
    }

    async function fetchPricing(force) {
      const response = await fetch(ROUTE_PATH + (force ? '?refresh=1' : ''), {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { accept: 'application/json' },
      });
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }
      if (!response.ok || payload === null || payload.ok !== true) {
        throw new Error(
          payload && typeof payload.error === 'string' && payload.error
            ? payload.error
            : 'HTTP ' + response.status
        );
      }
      const models = Array.isArray(payload.models) ? payload.models : [];
      const flash = models.find((model) => model && model.id === 'deepseek-flash')
        || models.find((model) => model && typeof model.id === 'string' && /flash/i.test(model.id));
      if (flash === undefined) {
        throw new Error('deepseek-flash was not found on the pricing page');
      }
      return { ...payload, flash };
    }

    function usageBilledInputTokens(usage) {
      return (usage.uncachedInputTokens || 0) + (usage.cacheReadTokens || 0) + (usage.cacheWriteTokens || 0);
    }

    function formatUsageTokens(value, tChat) {
      const scaled = (candidate) =>
        candidate >= 100 ? String(Math.round(candidate)) : String(Math.round(candidate * 10) / 10);
      if (value < 1000) return String(value);
      if (value < 1000000) return tChat('number.thousand', { value: scaled(value / 1000) });
      return tChat('number.million', { value: scaled(value / 1000000) });
    }

    function formatUsageExactTokens(value, tChat) {
      const digits = String(value);
      const groups = [];
      for (let end = digits.length; end > 0; end -= 3) {
        groups.unshift(digits.slice(Math.max(0, end - 3), end));
      }
      return groups.join(tChat('number.groupSeparator'));
    }

    function roundedPercentUnits(cacheReadTokens, denominator, decimalPlaces) {
      const unitsPerPercent = decimalPlaces === 0 ? 1 : 10;
      const scale = unitsPerPercent * 100;
      const doubledScale = scale * 2;
      const denominatorQuotient = Math.floor(denominator / doubledScale);
      const denominatorRemainder = denominator % doubledScale;
      let lower = 0;
      let upper = scale;
      while (lower < upper) {
        const candidate = Math.floor((lower + upper + 1) / 2);
        const factor = candidate * 2 - 1;
        const threshold = factor * denominatorQuotient
          + Math.ceil(factor * denominatorRemainder / doubledScale);
        if (cacheReadTokens >= threshold) lower = candidate;
        else upper = candidate - 1;
      }
      return lower;
    }

    function displayPercentUnits(units, decimalPlaces) {
      if (decimalPlaces === 0) return String(units);
      const whole = Math.floor(units / 10);
      const tenths = units % 10;
      return tenths === 0 ? String(whole) : whole + '.' + tenths;
    }

    function formatUsageCacheHitPercent(cacheReadTokens, promptTokens) {
      if (promptTokens === 0) return null;
      const missedInputTokens = promptTokens - cacheReadTokens;
      if (missedInputTokens === 0) return '100';
      const roundedUnits = roundedPercentUnits(cacheReadTokens, promptTokens, 0);
      if (roundedUnits < 100) return displayPercentUnits(roundedUnits, 0);
      let distinguishingPlaces = 1;
      let scaledDoubleGap = missedInputTokens * 200;
      const denominatorTens = Math.floor(promptTokens / 10);
      while (scaledDoubleGap <= denominatorTens) {
        scaledDoubleGap *= 10;
        distinguishingPlaces += 1;
      }
      const denominatorOnes = promptTokens % 10;
      let roundedLoss = 5;
      for (let loss = 1; loss < 5; loss += 1) {
        const factor = loss * 2 + 1;
        const threshold = factor * denominatorTens + Math.floor(factor * denominatorOnes / 10);
        if (scaledDoubleGap <= threshold) {
          roundedLoss = loss;
          break;
        }
      }
      return '99.' + '9'.repeat(distinguishingPlaces - 1) + (10 - roundedLoss);
    }

    function computeChatCostUsd(costByModel, windows, models) {
      if (costByModel === null || typeof costByModel !== 'object') return null;
      if (!Array.isArray(windows) || windows.length === 0 || !Array.isArray(models)) return null;
      const modelsById = new Map(models.map((model) => [model.id, model]));
      let total = 0;
      let found = false;
      for (const [modelId, minutes] of Object.entries(costByModel)) {
        const model = modelsById.get(modelId);
        if (!model || !model.prices) return null;
        for (const [minute, buckets] of Object.entries(minutes)) {
          const startedAt = Number(minute) * 60000;
          if (!Number.isFinite(startedAt)) return null;
          const peak = isPeak(startedAt, windows);
          if (peak === null) return null;
          const phase = peak ? 'peak' : 'off';
          const hit = Number(model.prices.hit && model.prices.hit[phase]);
          const miss = Number(model.prices.miss && model.prices.miss[phase]);
          const out = Number(model.prices.out && model.prices.out[phase]);
          if (![hit, miss, out].every(Number.isFinite)) return null;
          const cachedInput = Number(buckets.cacheReadTokens) || 0;
          const uncachedInput = (Number(buckets.uncachedInputTokens) || 0) + (Number(buckets.cacheWriteTokens) || 0);
          const output = Number(buckets.outputTokens) || 0;
          total += (cachedInput * hit + uncachedInput * miss + output * out) / 1000000;
          found = true;
        }
      }
      return found ? total : null;
    }

    function localizedNumber(value, digits, localeId) {
      try {
        return new Intl.NumberFormat(localeId || undefined, {
          minimumFractionDigits: digits,
          maximumFractionDigits: digits,
        }).format(value);
      } catch {
        return value.toFixed(digits);
      }
    }

    function usdCostDigits(value) {
      if (value === 0 || value >= 1) return 2;
      if (value >= 0.001) return 3;
      return Math.min(8, Math.ceil(-Math.log10(value)) + 1);
    }

    function rubCostDigits(value) {
      if (value === 0 || value >= 0.01) return 2;
      return Math.min(8, Math.ceil(-Math.log10(value)) + 1);
    }

    function formatChatCost(costUsd, usdRub, cnyRub, localeId) {
      const usd = '$' + localizedNumber(costUsd, usdCostDigits(costUsd), localeId);
      if (!(Number.isFinite(usdRub) && usdRub > 0)) return usd + ' / — ₽ / — ¥';
      const rub = costUsd * usdRub;
      let text = usd + ' / ' + localizedNumber(rub, rubCostDigits(rub), localeId) + ' ₽';
      if (Number.isFinite(cnyRub) && cnyRub > 0) {
        const yuan = rub / cnyRub;
        text += ' / ¥' + localizedNumber(yuan, rubCostDigits(yuan), localeId);
      } else {
        text += ' / — ¥';
      }
      return text;
    }

    function formatChatCostRub(costUsd, usdRub, localeId) {
      if (!Number.isFinite(costUsd) || !(Number.isFinite(usdRub) && usdRub > 0)) return null;
      const rub = costUsd * usdRub;
      return localizedNumber(rub, rubCostDigits(rub), localeId) + ' ₽';
    }

    /**
     * Flatten every known subagent descendant in parent-catalog pre-order.
     * The names and labels come from each parent's `subagentCatalog` projection;
     * the cost is that child session's `deepseekPricing.cost` view, when loaded.
     */
    function collectSubagentRows(projectionsBySession, rootSessionId) {
      const rows = [];
      if (!projectionsBySession || typeof projectionsBySession !== 'object') return rows;
      const visited = new Set([rootSessionId]);
      const visit = (parentId, parentPath) => {
        const parent = projectionsBySession[parentId];
        const catalog = parent && parent.values && Array.isArray(parent.values.subagentCatalog)
          ? parent.values.subagentCatalog
          : null;
        if (catalog === null) return;
        for (const entry of catalog) {
          if (!entry || typeof entry.id !== 'string' || entry.id === '' || visited.has(entry.id)) continue;
          visited.add(entry.id);
          // External provider runs have no local Session cost projection.
          if (entry.mode === 'external') continue;
          const name = typeof entry.name === 'string' && entry.name !== '' ? entry.name : null;
          const path = name === null || parentPath === null
            ? null
            : parentPath === ''
              ? name
              : parentPath + '/' + name;
          const label = typeof entry.label === 'string' && entry.label !== '' ? entry.label : null;
          const child = projectionsBySession[entry.id];
          const childValues = child && child.values ? child.values : null;
          rows.push({
            id: entry.id,
            displayName: label || path || name || entry.id,
            costByModel: childValues ? childValues[COST_PROJECTION_KEY] : undefined,
          });
          visit(entry.id, path);
        }
      };
      visit(rootSessionId, '');
      return rows;
    }

    /**
     * A subagent's cost view is an empty object before its first usage sample.
     * That is a real zero cost, unlike an absent projection or an unknown model.
     */
    function subagentCostUsd(costByModel, windows, models) {
      if (costByModel === null || typeof costByModel !== 'object') return null;
      if (!Array.isArray(windows) || windows.length === 0 || !Array.isArray(models) || models.length === 0) {
        return null;
      }
      if (Object.keys(costByModel).length === 0) return 0;
      return computeChatCostUsd(costByModel, windows, models);
    }

    function databaseGlyph() {
      return h(
        'svg',
        {
          className: 'dsu-glyph',
          viewBox: '0 0 16 16',
          width: 14,
          height: 14,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1,
          'aria-hidden': true,
        },
        h('path', {
          d: 'M13.1967 5.1869C13.7232 4.77378 14.0003 4.30517 14.0001 3.82819C14.0003 3.3512 13.7232 2.88259 13.1967 2.46947C12.6702 2.05635 11.9128 1.71328 11.0006 1.47475C10.0885 1.23621 9.05371 1.11062 8.00039 1.1106C6.94707 1.11057 5.9123 1.23612 5.00009 1.47461C4.08742 1.71301 3.32948 2.05604 2.80249 2.46919C2.2755 2.88235 1.99805 3.35106 1.99805 3.82819C1.99805 4.30531 2.2755 4.77402 2.80249 5.18718C3.32948 5.60033 4.08742 5.94336 5.00009 6.18176C5.9123 6.42025 6.94707 6.5458 8.00039 6.54578C9.05371 6.54575 10.0885 6.42016 11.0006 6.18163C11.9128 5.94309 12.6702 5.60002 13.1967 5.1869Z',
          vectorEffect: 'non-scaling-stroke',
        }),
        h('path', { d: 'M2 3.80371V11.7848', vectorEffect: 'non-scaling-stroke' }),
        h('path', { d: 'M14 3.80371V11.7848', vectorEffect: 'non-scaling-stroke' }),
        h('path', {
          d: 'M2 7.81396C2 8.60524 2.63214 9.36411 3.75736 9.92363C4.88258 10.4832 6.4087 10.7975 8 10.7975C9.5913 10.7975 11.1174 10.4832 12.2426 9.92363C13.3679 9.36411 14 8.60524 14 7.81396',
          vectorEffect: 'non-scaling-stroke',
        }),
        h('path', {
          d: 'M2 11.7847C2 12.6081 2.63214 13.3977 3.75736 13.98C4.88258 14.5622 6.4087 14.8893 8 14.8893C9.5913 14.8893 11.1174 14.5622 12.2426 13.98C13.3679 13.3977 14 12.6081 14 11.7847',
          vectorEffect: 'non-scaling-stroke',
        })
      );
    }

    const EN = {
      title: 'DeepSeek API pricing',
      'status.peak': 'Peak',
      'status.off': 'Off-peak',
      'status.unknown': 'Checking…',
      loading: 'Loading…',
      error: 'No data',
      'until.off': 'to off-peak',
      'until.peak': 'to peak',
      'column.item': 'Item',
      'column.peak': 'Peak',
      'column.off': 'Off-peak',
      'row.hit': 'Input (cache hit)',
      'row.miss': 'Input (cache miss)',
      'row.out': 'Output',
      caption: 'Official DeepSeek API prices in US dollars per one million tokens',
      'panel.next': 'Next switch',
      'panel.timezone': 'MSK (GMT+3)',
      'panel.updated': 'Updated',
      'panel.retry': 'Retry',
      'panel.loading': 'Loading the official pricing page…',
      'panel.error': 'Could not load data from the official pricing page.',
      'panel.stale': 'Could not refresh the data; showing the last successful load.',
      'table.unit': 'USD per 1M tokens',
      'schedule.prefix': 'Peak: Mon-Fri',
      'schedule.and': 'and',
      'schedule.suffix': 'MSK (GMT+3). All other hours, including weekends and Chinese public holidays, are off-peak.',
      'warning.holidays': 'Chinese public holiday dates are known only for 2026-2027; the countdown may be off on later holidays.',
      'note.holidays': 'Chinese public holidays: 2026-2027.',
      tooltip: 'Official DeepSeek API prices · click for details',
      source: 'Official pricing page',
      'unit.d': 'd',
      'unit.h': 'h',
      'unit.m': 'min',
      'usage.cost': 'Chat cost',
      'usage.costNote': 'Request-time peak/off-peak rates · CBR: $1 = {usdRate} ₽, CNY 1 = {cnyRate} ₽ · {date}',
      'usage.costNoteNoRate': 'Request-time peak/off-peak rates · CBR rates are unavailable.',
      'usage.costUnavailable': 'Cost is unavailable for this session.',
      'usage.chats': 'Chats',
      'usage.mainChat': 'Main chat',
      'usage.otherSubagents': 'Other subagents ({count})',
      'usage.total': 'Total',
      'usage.costPair': 'Chat cost {main} / with subagents {total}',
    };

    const RU = {
      title: 'Тарифы DeepSeek API',
      'status.peak': 'Peak',
      'status.off': 'Off-peak',
      'status.unknown': 'Проверка…',
      loading: 'Загрузка…',
      error: 'Нет данных',
      'until.off': 'до офф-пика',
      'until.peak': 'до пика',
      'column.item': 'Статья',
      'column.peak': 'Пик',
      'column.off': 'Офф-пик',
      'row.hit': 'Вход (кэш-хит)',
      'row.miss': 'Вход (кэш-мисс)',
      'row.out': 'Выход',
      caption: 'Официальные цены DeepSeek API в долларах США за один миллион токенов',
      'panel.next': 'Следующее переключение',
      'panel.timezone': 'MSK (GMT+3)',
      'panel.updated': 'Обновлено',
      'panel.retry': 'Повторить',
      'panel.loading': 'Загружаем официальную страницу цен…',
      'panel.error': 'Не удалось загрузить данные с официальной страницы цен.',
      'panel.stale': 'Не удалось обновить данные; показана последняя удачная загрузка.',
      'table.unit': 'USD за 1 млн токенов',
      'schedule.prefix': 'Пик: Пн-Пт',
      'schedule.and': 'и',
      'schedule.suffix': 'MSK (GMT+3). В остальное время, включая выходные и праздники КНР, — офф-пик.',
      'warning.holidays': 'Праздники КНР учтены только на 2026-2027 годы; после 2027 года таймер может ошибаться в праздничные дни.',
      'note.holidays': 'Праздники КНР: 2026-2027.',
      tooltip: 'Официальные тарифы DeepSeek API · нажмите для подробностей',
      source: 'Официальная страница цен',
      'unit.d': 'д',
      'unit.h': 'ч',
      'unit.m': 'мин',
      'usage.cost': 'Стоимость чата',
      'usage.costNote': 'Тариф на момент начала запроса · ЦБ РФ: $1 = {usdRate} ₽, 1 CNY = {cnyRate} ₽ · {date}',
      'usage.costNoteNoRate': 'Тариф на момент начала запроса · Курсы ЦБ РФ недоступны.',
      'usage.costUnavailable': 'Стоимость для этого чата недоступна.',
      'usage.chats': 'Чаты',
      'usage.mainChat': 'Основной чат',
      'usage.otherSubagents': 'Остальные субагенты ({count})',
      'usage.total': 'Итого',
      'usage.costPair': 'Стоимость чата {main} / с субагентами {total}',
    };

    const CSS = `
      .dsp-anchor {
        display: inline-flex;
        min-width: 0;
        font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
        line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));
      }
      .dsp-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        box-sizing: border-box;
        max-width: 100%;
        padding: 1px 8px;
        border: none;
        border-radius: var(--dsw-radius-sm);
        background: transparent;
        color: var(--dsw-alias-label-tertiary);
        font: inherit;
        font-variant-numeric: tabular-nums;
        line-height: inherit;
        white-space: nowrap;
        cursor: pointer;
      }
      button.dsp-pill[aria-expanded='true'] {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-secondary);
      }
      @media (hover: hover) {
        button.dsp-pill:hover {
          background: var(--dsw-alias-interactive-bg-hover);
          color: var(--dsw-alias-label-secondary);
        }
      }
      .dsp-pill:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 1px;
      }
      .dsp-glyph {
        width: 14px;
        height: 14px;
        flex: none;
      }
      .dsp-glyph-peak { color: var(--dsw-alias-state-error-primary); }
      .dsp-glyph-off { color: var(--dsw-alias-state-success-primary); }
      .dsp-label {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .dsp-sep {
        color: var(--dsw-alias-separator-primary);
        margin: 0 6px;
      }
      .dsp-warn {
        margin-left: 1px;
        color: var(--dsw-alias-state-warn-primary);
        cursor: help;
      }
      .dsp-panel {
        position: fixed;
        z-index: 1100;
        box-sizing: border-box;
        padding: 16px;
        border: 0;
        border-radius: var(--dsw-radius-lg);
        background: var(--dsw-specific-menu);
        backdrop-filter: var(--dsw-menu-backdrop-filter);
        --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
        box-shadow: var(--dsw-elevation-prominent);
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 18px;
        cursor: default;
        overflow-x: hidden;
        overflow-y: auto;
        --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
        --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
      }
      .dsp-panel-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 8px;
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
      }
      .dsp-panel-title-label {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .dsp-panel-title-label svg {
        width: 14px;
        height: 14px;
        flex: none;
      }
      .dsp-panel-title-value {
        flex: none;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .dsp-panel-rule {
        margin-bottom: 10px;
        border-top: 0.5px solid var(--dsw-alias-border-l2);
      }
      .dsp-panel-model {
        margin-bottom: 10px;
        color: var(--dsw-alias-label-tertiary);
        font-weight: 400;
      }
      .dsp-panel-state {
        margin-bottom: 10px;
        color: var(--dsw-alias-label-secondary);
        font-variant-numeric: tabular-nums;
      }
      .dsp-panel-next {
        margin-bottom: 12px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsp-panel-message {
        margin-bottom: 10px;
        color: var(--dsw-alias-label-secondary);
      }
      .dsp-panel-stale,
      .dsp-panel-warning {
        margin-bottom: 10px;
        color: var(--dsw-alias-state-warn-primary);
        font-size: 11px;
      }
      .dsp-retry {
        appearance: none;
        align-self: flex-start;
        margin-bottom: 10px;
        padding: 4px 10px;
        border: 1px solid var(--dsw-alias-border-l2);
        border-radius: 6px;
        background: transparent;
        color: var(--dsw-alias-brand-primary);
        font: inherit;
        cursor: pointer;
      }
      .dsp-retry:hover { background: var(--dsw-alias-bg-layer-2); }
      .dsp-retry:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 1px;
      }
      .dsp-table-unit {
        margin-bottom: 2px;
        color: var(--dsw-alias-label-tertiary);
        font-size: 12px;
      }
      .dsp-table-wrap { overflow-x: auto; }
      .dsp-table {
        width: 100%;
        border-collapse: collapse;
        font-variant-numeric: tabular-nums;
      }
      .dsp-table th,
      .dsp-table td {
        padding: 2px 0 2px 12px;
        text-align: right;
        white-space: nowrap;
      }
      .dsp-table th:first-child,
      .dsp-table td:first-child {
        padding-left: 0;
        text-align: left;
      }
      .dsp-table thead th {
        color: var(--dsw-alias-label-tertiary);
        font-weight: 500;
      }
      .dsp-table tbody th {
        color: var(--dsw-alias-label-tertiary);
        font-weight: 400;
        white-space: normal;
      }
      .dsp-table .dsp-current {
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
      }
      .dsp-table .dsp-muted { color: var(--dsw-alias-label-secondary); }
      .dsp-panel-note {
        display: flex;
        flex-direction: column;
        gap: 2px;
        margin-top: 12px;
        color: var(--dsw-alias-label-tertiary);
        font-size: 11px;
      }
      .dsp-link {
        color: var(--dsw-alias-brand-primary);
        text-decoration: none;
      }
      .dsp-link:hover { text-decoration: underline; }
      .dsp-link:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 1px;
        border-radius: 2px;
      }
      .dsp-sr {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip: rect(0, 0, 0, 0);
        white-space: nowrap;
        border: 0;
      }
    `;

    const USAGE_CSS = `
      .dsu-anchor {
        display: inline-flex;
        min-width: 0;
        font-size: calc(var(--dsh-content-font-size-secondary, 13px) - 1px);
        line-height: calc(20px + var(--dsh-content-font-delta-secondary, 0px));
      }
      .dsu-pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        box-sizing: border-box;
        max-width: 100%;
        padding: 1px 8px;
        border: none;
        border-radius: var(--dsw-radius-sm);
        background: transparent;
        color: var(--dsw-alias-label-tertiary);
        font: inherit;
        font-variant-numeric: tabular-nums;
        line-height: inherit;
        white-space: nowrap;
        cursor: pointer;
      }
      button.dsu-pill[aria-expanded='true'] {
        background: var(--dsw-alias-interactive-bg-hover);
        color: var(--dsw-alias-label-secondary);
      }
      @media (hover: hover) {
        button.dsu-pill:hover {
          background: var(--dsw-alias-interactive-bg-hover);
          color: var(--dsw-alias-label-secondary);
        }
      }
      .dsu-pill:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 1px;
      }
      .dsu-glyph {
        width: 14px;
        height: 14px;
        flex: none;
      }
      .dsu-label {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .dsu-sep {
        color: var(--dsw-alias-separator-primary);
        margin: 0 6px;
      }
      .dsu-panel {
        position: fixed;
        z-index: 1100;
        box-sizing: border-box;
        padding: 16px;
        border: 0;
        border-radius: var(--dsw-radius-lg);
        background: var(--dsw-specific-menu);
        backdrop-filter: var(--dsw-menu-backdrop-filter);
        --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
        box-shadow: var(--dsw-elevation-prominent);
        color: var(--dsw-alias-label-secondary);
        font-size: 12px;
        line-height: 18px;
        cursor: default;
        overflow-x: hidden;
        overflow-y: auto;
        --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
        --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
      }
      .dsu-panel-head {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        margin-bottom: 8px;
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
      }
      .dsu-panel-title-label {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        min-width: 0;
      }
      .dsu-panel-title-value {
        flex: none;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .dsu-rule {
        margin-bottom: 10px;
        border-top: 0.5px solid var(--dsw-alias-border-l2);
      }
      .dsu-details {
        display: grid;
        grid-template-columns: minmax(76px, auto) minmax(0, 1fr);
        gap: 6px 16px;
        margin: 0;
        color: var(--dsw-alias-label-tertiary);
      }
      .dsu-details dt,
      .dsu-details dd {
        min-width: 0;
        margin: 0;
      }
      .dsu-details dd {
        color: var(--dsw-alias-label-secondary);
        font-variant-numeric: tabular-nums;
        text-align: right;
      }
      .dsu-cost-slash { color: var(--dsw-alias-separator-primary); }
      .dsu-chats {
        margin-top: 10px;
        padding-top: 8px;
        border-top: 0.5px solid var(--dsw-alias-border-l2);
      }
      .dsu-chats-title {
        margin: 0 0 6px;
        color: var(--dsw-alias-label-tertiary);
        font-size: 11px;
        font-weight: 500;
        line-height: 16px;
      }
      .dsu-chat-details {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        gap: 4px 16px;
        margin: 0;
        color: var(--dsw-alias-label-tertiary);
      }
      .dsu-chat-details dt,
      .dsu-chat-details dd {
        min-width: 0;
        margin: 0;
      }
      .dsu-chat-details dt { overflow-wrap: anywhere; }
      .dsu-chat-details dd {
        color: var(--dsw-alias-label-secondary);
        font-variant-numeric: tabular-nums;
        text-align: right;
        white-space: nowrap;
      }
      .dsu-chat-total {
        display: flex;
        justify-content: space-between;
        gap: 16px;
        margin-top: 2px;
        padding-top: 6px;
        color: var(--dsw-alias-label-primary);
        font-weight: 500;
        font-variant-numeric: tabular-nums;
      }
      .dsu-note {
        margin-top: 10px;
        padding-top: 8px;
        border-top: 0.5px solid var(--dsw-alias-border-l2);
        color: var(--dsw-alias-label-tertiary);
        font-size: 11px;
        line-height: 16px;
      }
    `;

    function peakGlyph() {
      return h(
        'svg',
        {
          className: 'dsp-glyph dsp-glyph-peak',
          viewBox: '0 0 14 14',
          width: 14,
          height: 14,
          'aria-hidden': true,
        },
        h('circle', { cx: 7, cy: 7, r: 2.6, fill: 'currentColor' }),
        h('path', {
          d: 'M7 1v1.8M7 11.2V13M1 7h1.8M11.2 7H13M2.76 2.76l1.27 1.27M9.97 9.97l1.27 1.27M11.24 2.76L9.97 4.03M4.03 9.97L2.76 11.24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.2,
          strokeLinecap: 'round',
        })
      );
    }

    function offPeakGlyph() {
      return h(
        'svg',
        {
          className: 'dsp-glyph dsp-glyph-off',
          viewBox: '0 0 14 14',
          width: 14,
          height: 14,
          'aria-hidden': true,
        },
        h('path', {
          d: 'M11.6 8.6A5 5 0 0 1 5.4 2.4 5 5 0 1 0 11.6 8.6Z',
          fill: 'currentColor',
        })
      );
    }

    function neutralGlyph() {
      return h(
        'svg',
        {
          className: 'dsp-glyph dsp-glyph-neutral',
          viewBox: '0 0 14 14',
          width: 14,
          height: 14,
          'aria-hidden': true,
        },
        h('circle', {
          cx: 7,
          cy: 7,
          r: 5.2,
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.3,
        }),
        h('path', {
          d: 'M7 4.1V7l2 1.4',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.3,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        })
      );
    }

    function createWidget(ctx) {
      return function DeepSeekPricingWidget(props) {
        const Portal = props.useDocumentPortal();
        const [now, setNow] = React.useState(() => Date.now());
        const [open, setOpen] = React.useState(false);
        const [position, setPosition] = React.useState(null);
        const [, bumpLocale] = React.useState(0);
        const [pricing, setPricing] = React.useState(null);
        const [fetchError, setFetchError] = React.useState(null);
        const [reloadKey, setReloadKey] = React.useState(0);
        const t = React.useState(() => ctx.locale.bind(NS))[0];
        const rootRef = React.useRef(null);
        const triggerRef = React.useRef(null);
        const panelRef = React.useRef(null);

        React.useEffect(() => {
          const timer = setInterval(() => setNow(Date.now()), 1000);
          return () => clearInterval(timer);
        }, []);

        React.useEffect(
          () => ctx.locale.subscribe(() => bumpLocale((value) => (value + 1) % 1000000)),
          []
        );

        React.useEffect(() => {
          let cancelled = false;
          const run = async (force) => {
            try {
              const next = await fetchPricing(force);
              if (!cancelled) {
                setPricing(next);
                setFetchError(null);
              }
            } catch (error) {
              if (!cancelled) {
                setFetchError(error instanceof Error ? error.message : String(error));
              }
            }
          };
          run(reloadKey > 0);
          const timer = setInterval(() => {
            run(false);
          }, REFRESH_INTERVAL_MS);
          return () => {
            cancelled = true;
            clearInterval(timer);
          };
        }, [reloadKey]);

        const updatePosition = React.useCallback(() => {
          const node = rootRef.current;
          if (!node) return;
          const next = computePanelPosition(node.getBoundingClientRect());
          setPosition((previous) => {
            if (
              previous
              && previous.left === next.left
              && previous.width === next.width
              && previous.top === next.top
              && previous.bottom === next.bottom
              && previous.maxHeight === next.maxHeight
            ) {
              return previous;
            }
            return next;
          });
        }, []);

        React.useEffect(() => {
          if (!open) return;
          const onResize = () => updatePosition();
          const onScroll = (event) => {
            const target = event.target;
            if (panelRef.current && target instanceof Node && panelRef.current.contains(target)) return;
            updatePosition();
          };
          updatePosition();
          window.addEventListener('resize', onResize);
          window.addEventListener('scroll', onScroll, true);
          return () => {
            window.removeEventListener('resize', onResize);
            window.removeEventListener('scroll', onScroll, true);
          };
        }, [open, updatePosition]);

        React.useEffect(() => {
          if (!open) return;
          const onPointerDown = (event) => {
            const target = event.target;
            if (!(target instanceof Node)) return;
            if (rootRef.current && rootRef.current.contains(target)) return;
            if (panelRef.current && panelRef.current.contains(target)) return;
            setOpen(false);
          };
          document.addEventListener('pointerdown', onPointerDown, true);
          return () => document.removeEventListener('pointerdown', onPointerDown, true);
        }, [open]);

        const closeOnEscape = React.useCallback((event) => {
          if (event.key !== 'Escape') return;
          setOpen(false);
          if (triggerRef.current) triggerRef.current.focus();
        }, []);

        const flash = pricing && pricing.flash ? pricing.flash : null;
        const windows = pricing && pricing.schedule && Array.isArray(pricing.schedule.utcWindows)
          ? pricing.schedule.utcWindows
          : null;
        const ready = flash !== null && windows !== null && windows.length > 0;
        const peak = ready ? isPeak(now, windows) : null;
        const upcoming = ready ? nextSwitch(now, windows) : null;
        const remaining = upcoming === null ? null : formatDuration(upcoming - now, t);
        const until = peak === true ? t('until.off') : peak === false ? t('until.peak') : null;
        const barSuffix = remaining !== null && until !== null ? remaining + ' ' + until : null;
        const localeId = ctx.locale.getLocale().active;
        const switchText = upcoming === null ? null : formatSwitchTime(upcoming, localeId);
        const updatedText = pricing === null
          ? null
          : formatDate(pricing.lastModified || pricing.fetchedAt, localeId);
        const outOfRange = ready && !holidayDataCovers(now);
        const stale = pricing !== null && (pricing.stale === true || fetchError !== null);
        const statusText = pricing === null
          ? (fetchError === null ? t('loading') : t('error'))
          : peak === null
            ? t('status.unknown')
            : t(peak ? 'status.peak' : 'status.off');
        const glyph = peak === true
          ? peakGlyph()
          : peak === false
            ? offPeakGlyph()
            : neutralGlyph();
        const scheduleText = ready ? buildScheduleText(windows, t) : null;
        const tooltipParts = [];
        if (flash !== null) tooltipParts.push(flash.version || flash.id);
        tooltipParts.push(t('tooltip'));
        if (updatedText !== null) tooltipParts.push(t('panel.updated') + ' ' + updatedText);
        const buttonTitle = tooltipParts.join(' · ');

        const toggle = () => {
          if (open) {
            setOpen(false);
            return;
          }
          const node = rootRef.current;
          if (node) setPosition(computePanelPosition(node.getBoundingClientRect()));
          setOpen(true);
        };

        const retry = () => setReloadKey((value) => value + 1);
        const factsText = pricing === null
          ? null
          : t('note.holidays')
            + (updatedText === null ? '' : ' · ' + t('panel.updated') + ' ' + updatedText);

        let panelContent = null;
        if (pricing === null) {
          panelContent = [
            h(
              'div',
              { key: 'message', className: 'dsp-panel-message' },
              fetchError === null ? t('panel.loading') : t('panel.error')
            ),
          ];
          if (fetchError !== null) {
            panelContent.push(
              h(
                'button',
                { key: 'retry', type: 'button', className: 'dsp-retry', onClick: retry },
                t('panel.retry')
              )
            );
          }
        } else if (!ready) {
          panelContent = [
            h('div', { key: 'message', className: 'dsp-panel-message' }, t('panel.error')),
            h(
              'button',
              { key: 'retry', type: 'button', className: 'dsp-retry', onClick: retry },
              t('panel.retry')
            ),
          ];
        } else {
          const peakClass = peak === true ? 'dsp-current' : peak === false ? 'dsp-muted' : undefined;
          const offClass = peak === false ? 'dsp-current' : peak === true ? 'dsp-muted' : undefined;
          panelContent = [
            barSuffix === null
              ? null
              : h(
                  'div',
                  { key: 'state', className: 'dsp-panel-state' },
                  h('span', { className: 'dsp-countdown' }, barSuffix)
                ),
            switchText === null
              ? null
              : h(
                  'div',
                  { key: 'next', className: 'dsp-panel-next' },
                  t('panel.next') + ': ' + switchText + ' ' + t('panel.timezone')
                ),
            h('div', { key: 'unit', className: 'dsp-table-unit' }, t('table.unit')),
            h(
              'div',
              { key: 'table', className: 'dsp-table-wrap' },
              h(
                'table',
                { className: 'dsp-table' },
                h('caption', { className: 'dsp-sr' }, t('caption')),
                h(
                  'thead',
                  null,
                  h(
                    'tr',
                    null,
                    h('th', { scope: 'col' }, t('column.item')),
                    h('th', { scope: 'col', className: peakClass }, t('column.peak')),
                    h('th', { scope: 'col', className: offClass }, t('column.off'))
                  )
                ),
                h(
                  'tbody',
                  null,
                  ROW_KEYS.map((key) => {
                    const row = flash.prices[key];
                    return h(
                      'tr',
                      { key },
                      h('th', { scope: 'row' }, t('row.' + key)),
                      h('td', { className: peakClass }, formatPrice(row.peak)),
                      h('td', { className: offClass }, formatPrice(row.off))
                    );
                  })
                )
              )
            ),
            h(
              'div',
              { key: 'note', className: 'dsp-panel-note' },
              h('div', null, scheduleText),
              factsText === null ? null : h('div', null, factsText),
              h(
                'div',
                null,
                h(
                  'a',
                  {
                    className: 'dsp-link',
                    href: pricing.source || SOURCE_PAGE_URL,
                    target: '_blank',
                    rel: 'noopener noreferrer',
                  },
                  t('source'),
                  h('span', { 'aria-hidden': true }, ' ↗')
                )
              )
            ),
          ];
        }

        return h(
          'span',
          { ref: rootRef, className: 'dsp-anchor' },
          h('style', null, CSS),
          h(
            'button',
            {
              ref: triggerRef,
              type: 'button',
              className: 'dsp-pill',
              'aria-haspopup': 'dialog',
              'aria-expanded': open,
              title: buttonTitle,
              onClick: toggle,
            },
            glyph,
            h(
              'span',
              { className: 'dsp-label' },
              h('span', { className: 'dsp-status' }, statusText),
              barSuffix === null ? null : h('span', { className: 'dsp-sep', 'aria-hidden': true }, '·'),
              barSuffix === null ? null : h('span', { className: 'dsp-countdown' }, barSuffix),
              outOfRange
                ? h('span', { className: 'dsp-warn', title: t('warning.holidays') }, '*')
                : null
            )
          ),
          open && position !== null
            ? h(
                Portal,
                { onKeyDown: closeOnEscape },
                h(
                  'div',
                  {
                    ref: panelRef,
                    className: 'dsp-panel',
                    role: 'dialog',
                    'aria-label': t('title'),
                    style: position,
                  },
                  h(
                    'div',
                    { className: 'dsp-panel-head' },
                    h(
                      'span',
                      { className: 'dsp-panel-title-label' },
                      glyph,
                      h('span', null, t('title'))
                    ),
                    h('span', { className: 'dsp-panel-title-value' }, statusText)
                  ),
                  h('div', { className: 'dsp-panel-rule', 'aria-hidden': true }),
                  flash === null
                    ? null
                    : h(
                        'div',
                        { className: 'dsp-panel-model' },
                        flash.version + ' · ' + flash.id
                      ),
                  outOfRange
                    ? h('div', { className: 'dsp-panel-warning' }, t('warning.holidays'))
                    : null,
                  stale
                    ? h('div', { className: 'dsp-panel-stale' }, t('panel.stale'))
                    : null,
                  panelContent
                )
              )
            : null
        );
      };
    }

    function useUsagePricing() {
      const [pricing, setPricing] = React.useState(null);
      const [fetchError, setFetchError] = React.useState(null);

      React.useEffect(() => {
        let cancelled = false;
        const run = async () => {
          try {
            const next = await fetchPricing(false);
            if (!cancelled) {
              setPricing(next);
              setFetchError(null);
            }
          } catch (error) {
            if (!cancelled) setFetchError(error instanceof Error ? error.message : String(error));
          }
        };
        run();
        const timer = setInterval(run, REFRESH_INTERVAL_MS);
        return () => {
          cancelled = true;
          clearInterval(timer);
        };
      }, []);

      return { pricing, fetchError };
    }

    function createUsageWidget(ctx) {
      const tChat = ctx.locale.bind('chat');
      const t = ctx.locale.bind(NS);

      function UsagePill(props) {
        const { usage, costByModel } = props;
        const Portal = props.useDocumentPortal();
        const { pricing } = useUsagePricing();
        const [open, setOpen] = React.useState(false);
        const [position, setPosition] = React.useState(null);
        const [, bumpLocale] = React.useState(0);
        const rootRef = React.useRef(null);
        const triggerRef = React.useRef(null);
        const panelRef = React.useRef(null);
        const projectionsBySession = props.useSessions((state) => state.projectionsBySession);
        const projectionRequests = React.useRef({ sessionId: null, ids: new Set(), failed: new Set() });
        const projectionPanelWasOpen = React.useRef(false);

        React.useEffect(
          () => ctx.locale.subscribe(() => bumpLocale((value) => (value + 1) % 1000000)),
          []
        );

        React.useEffect(() => {
          if (typeof props.sessionId !== 'string' || props.sessionId === '') return;
          if (!projectionsBySession) return;
          const sessionsService = ctx.sessions;
          if (!sessionsService || typeof sessionsService.refreshProjections !== 'function') return;
          const requests = projectionRequests.current;
          if (requests.sessionId !== props.sessionId) {
            requests.sessionId = props.sessionId;
            requests.ids = new Set();
            requests.failed = new Set();
          }
          const panelWasOpen = projectionPanelWasOpen.current;
          projectionPanelWasOpen.current = open;
          if (open && !panelWasOpen) {
            for (const id of [...requests.ids]) {
              const snapshot = projectionsBySession[id];
              if (requests.failed.has(id) || (snapshot && snapshot.state === 'error')) {
                requests.ids.delete(id);
                requests.failed.delete(id);
              }
            }
          }
          const request = (id) => {
            if (requests.ids.has(id)) return;
            requests.ids.add(id);
            Promise.resolve(sessionsService.refreshProjections(id)).catch((error) => {
              requests.failed.add(id);
              console.warn('[deepseek-pricing] could not load projections for child session ' + id, error);
            });
          };
          const seen = new Set([props.sessionId]);
          const queue = [props.sessionId];
          while (queue.length > 0) {
            const parentId = queue.shift();
            const snapshot = projectionsBySession[parentId];
            const values = snapshot && snapshot.values ? snapshot.values : null;
            const catalog = values && Array.isArray(values.subagentCatalog) ? values.subagentCatalog : null;
            if (catalog === null) {
              request(parentId);
              continue;
            }
            if (parentId !== props.sessionId && (!values || !Object.prototype.hasOwnProperty.call(values, COST_PROJECTION_KEY))) {
              request(parentId);
            }
            for (const entry of catalog) {
              if (!entry || typeof entry.id !== 'string' || entry.id === '' || seen.has(entry.id)) continue;
              seen.add(entry.id);
              if (entry.mode === 'external') continue;
              queue.push(entry.id);
            }
          }
        }, [projectionsBySession, props.sessionId, open]);

        const updatePosition = React.useCallback(() => {
          const node = rootRef.current;
          if (!node) return;
          const next = computePanelPosition(node.getBoundingClientRect());
          setPosition((previous) => {
            if (
              previous
              && previous.left === next.left
              && previous.width === next.width
              && previous.top === next.top
              && previous.bottom === next.bottom
              && previous.maxHeight === next.maxHeight
            ) {
              return previous;
            }
            return next;
          });
        }, []);

        React.useEffect(() => {
          if (!open) return;
          const onPointerDown = (event) => {
            const target = event.target;
            if (!(target instanceof Node)) return;
            if (rootRef.current && rootRef.current.contains(target)) return;
            if (panelRef.current && panelRef.current.contains(target)) return;
            setOpen(false);
          };
          const onKeyDown = (event) => {
            if (event.key !== 'Escape') return;
            setOpen(false);
            if (triggerRef.current) triggerRef.current.focus();
          };
          const onResize = () => updatePosition();
          const onScroll = (event) => {
            const target = event.target;
            if (panelRef.current && target instanceof Node && panelRef.current.contains(target)) return;
            updatePosition();
          };
          updatePosition();
          document.addEventListener('pointerdown', onPointerDown, true);
          document.addEventListener('keydown', onKeyDown);
          window.addEventListener('resize', onResize);
          window.addEventListener('scroll', onScroll, true);
          return () => {
            document.removeEventListener('pointerdown', onPointerDown, true);
            document.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('resize', onResize);
            window.removeEventListener('scroll', onScroll, true);
          };
        }, [open, updatePosition]);

        const billedInput = usageBilledInputTokens(usage);
        const total = billedInput + (usage.outputTokens || 0);
        const cacheHit = formatUsageCacheHitPercent(usage.cacheReadTokens || 0, billedInput);
        const cacheHitText = cacheHit === null ? null : tChat('stats.cacheHit', { percent: cacheHit });
        const totalText = tChat('message.turnUsage.count', {
          count: formatUsageTokens(total, tChat),
        });
        const exactTotal = tChat('message.turnUsage.count', {
          count: formatUsageExactTokens(total, tChat),
        });
        const title = tChat('stats.dialog.usageTitle');
        const localeId = ctx.locale.getLocale().active;
        const windows = pricing && pricing.schedule && Array.isArray(pricing.schedule.utcWindows)
          ? pricing.schedule.utcWindows
          : null;
        const costUsd = pricing === null
          ? null
          : computeChatCostUsd(costByModel, windows, pricing.models);
        const usdRate = pricing && pricing.fx && Number.isFinite(pricing.fx.usdRub)
          ? pricing.fx.usdRub
          : null;
        const cnyRate = pricing && pricing.fx && Number.isFinite(pricing.fx.cnyRub)
          ? pricing.fx.cnyRub
          : null;
        const costRubText = formatChatCostRub(costUsd, usdRate, localeId) ?? '— ₽';
        const subagentRows = collectSubagentRows(projectionsBySession, props.sessionId)
          .map((row) => ({
            ...row,
            costUsd: pricing === null
              ? null
              : subagentCostUsd(row.costByModel, windows, pricing.models),
          }));
        const subagentsTotalUsd = subagentRows.every((row) => row.costUsd !== null)
          ? subagentRows.reduce((sum, row) => sum + row.costUsd, 0)
          : null;
        const totalUsd = costUsd !== null && subagentsTotalUsd !== null
          ? costUsd + subagentsTotalUsd
          : null;
        const totalCostRubText = formatChatCostRub(totalUsd, usdRate, localeId) ?? '— ₽';
        const costPairLabel = t('usage.costPair', { main: costRubText, total: totalCostRubText });
        const fullReading = [totalText, cacheHitText, costPairLabel].filter(Boolean).join(' · ');
        const costText = costUsd === null ? '—' : formatChatCost(costUsd, usdRate, cnyRate, localeId);

        let costNote = null;
        if (costUsd !== null && pricing !== null) {
          if (usdRate !== null && cnyRate !== null && pricing.fx && typeof pricing.fx.date === 'string') {
            costNote = t('usage.costNote', {
              usdRate: localizedNumber(usdRate, 4, localeId),
              cnyRate: localizedNumber(cnyRate, 4, localeId),
              date: pricing.fx.date,
            });
          } else {
            costNote = t('usage.costNoteNoRate');
          }
        } else if (costUsd === null && pricing !== null) {
          costNote = t('usage.costUnavailable');
        }

        const detailRows = [];
        if (cacheHit !== null) {
          detailRows.push(
            h(React.Fragment, { key: 'cache-hit' },
              h('dt', null, tChat('message.turnUsage.cacheHit')),
              h('dd', null, cacheHit + '%')
            )
          );
        }
        detailRows.push(
          h(React.Fragment, { key: 'input' },
            h('dt', null, tChat('message.turnUsage.input')),
            h('dd', null, tChat('message.turnUsage.count', {
              count: formatUsageExactTokens(usage.uncachedInputTokens || 0, tChat),
            }))
          )
        );
        detailRows.push(
          h(React.Fragment, { key: 'cache-read' },
            h('dt', null, tChat('message.turnUsage.cacheRead')),
            h('dd', null, tChat('message.turnUsage.count', {
              count: formatUsageExactTokens(usage.cacheReadTokens || 0, tChat),
            }))
          )
        );
        if (usage.cacheWriteTokens) {
          detailRows.push(
            h(React.Fragment, { key: 'cache-write' },
              h('dt', null, tChat('message.turnUsage.cacheWrite')),
              h('dd', null, tChat('message.turnUsage.count', {
                count: formatUsageExactTokens(usage.cacheWriteTokens, tChat),
              }))
            )
          );
        }
        detailRows.push(
          h(React.Fragment, { key: 'output' },
            h('dt', null, tChat('message.turnUsage.output')),
            h('dd', null, tChat('message.turnUsage.count', {
              count: formatUsageExactTokens(usage.outputTokens || 0, tChat),
            }))
          )
        );
        detailRows.push(
          h(React.Fragment, { key: 'chat-cost' },
            h('dt', null, t('usage.cost')),
            h('dd', { title: costUsd === null ? t('usage.costUnavailable') : undefined }, costText)
          )
        );

        const shownSubagentRows = subagentRows.slice(0, SUBAGENT_ROW_LIMIT);
        const remainingSubagentRows = subagentRows.slice(SUBAGENT_ROW_LIMIT);
        const remainingSubagentsUsd = remainingSubagentRows.length === 0
          ? 0
          : remainingSubagentRows.every((row) => row.costUsd !== null)
            ? remainingSubagentRows.reduce((sum, row) => sum + row.costUsd, 0)
            : null;
        const remainingSubagentsRubText = formatChatCostRub(remainingSubagentsUsd, usdRate, localeId) ?? '— ₽';
        const chatRows = [
          h(React.Fragment, { key: 'chat-main' },
            h('dt', null, t('usage.mainChat')),
            h('dd', { title: costUsd === null ? t('usage.costUnavailable') : undefined }, costRubText)
          ),
        ];
        for (const row of shownSubagentRows) {
          chatRows.push(
            h(React.Fragment, { key: 'chat-' + row.id },
              h(
                'dt',
                { title: row.displayName },
                row.displayName
              ),
              h('dd', null, formatChatCostRub(row.costUsd, usdRate, localeId) ?? '— ₽')
            )
          );
        }
        if (remainingSubagentRows.length > 0) {
          chatRows.push(
            h(React.Fragment, { key: 'chat-remaining' },
              h('dt', null, t('usage.otherSubagents', { count: remainingSubagentRows.length })),
              h('dd', null, remainingSubagentsRubText)
            )
          );
        }

        const toggle = () => {
          if (open) {
            setOpen(false);
            return;
          }
          const node = rootRef.current;
          if (node) setPosition(computePanelPosition(node.getBoundingClientRect()));
          setOpen(true);
        };

        return h(
          'span',
          { ref: rootRef, className: 'dsu-anchor', 'data-composer-stat': 'usage' },
          h('style', null, USAGE_CSS),
          h(
            'button',
            {
              ref: triggerRef,
              type: 'button',
              className: 'dsu-pill',
              'aria-haspopup': 'dialog',
              'aria-expanded': open,
              'aria-label': fullReading,
              title: fullReading,
              onClick: toggle,
            },
            databaseGlyph(),
            h(
              'span',
              { className: 'dsu-label' },
              totalText,
              cacheHitText === null
                ? null
                : h('span', { className: 'dsu-sep', 'aria-hidden': true }, '·'),
              cacheHitText,
              h('span', { className: 'dsu-sep', 'aria-hidden': true }, '·'),
              h(
                'span',
                { className: 'dsu-chat-cost' },
                costRubText,
                h('span', { className: 'dsu-cost-slash', 'aria-hidden': true }, ' / '),
                totalCostRubText
              )
            )
          ),
          open && position !== null
            ? h(
                Portal,
                null,
                h(
                  'div',
                  {
                    ref: panelRef,
                    className: 'dsu-panel',
                    role: 'dialog',
                    'aria-label': title,
                    style: position,
                  },
                  h(
                    'div',
                    { className: 'dsu-panel-head' },
                    h(
                      'span',
                      { className: 'dsu-panel-title-label' },
                      databaseGlyph(),
                      h('span', null, title)
                    ),
                    h('span', { className: 'dsu-panel-title-value' }, exactTotal)
                  ),
                  h('div', { className: 'dsu-rule', 'aria-hidden': true }),
                  h(
                    'dl',
                    { className: 'dsu-details', 'data-session-stats-usage': true },
                    detailRows
                  ),
                  h(
                    'section',
                    { className: 'dsu-chats' },
                    h('h3', { className: 'dsu-chats-title' }, t('usage.chats')),
                    h('dl', { className: 'dsu-chat-details', 'data-chat-costs': true }, chatRows),
                    h(
                      'div',
                      { className: 'dsu-chat-total' },
                      h('span', null, t('usage.total')),
                      h('span', null, totalCostRubText)
                    )
                  ),
                  costNote === null ? null : h('div', { className: 'dsu-note' }, costNote)
                )
              )
            : null
        );
      }

      return function DeepSeekUsageWidget(props) {
        const usage = props.useProjection('tokenUsage');
        const costByModel = props.useProjection(COST_PROJECTION_KEY);
        if (usage === undefined || usage === null) return null;
        if (usageBilledInputTokens(usage) === 0 && !usage.outputTokens) return null;
        return h(UsagePill, { ...props, usage, costByModel });
      };
    }

    return {
      inject: ['slots', 'locale', 'sessions'],
      apply(ctx) {
        ctx.effect(() => {
          const disposeEn = ctx.locale.register(NS, 'en', EN);
          const disposeRu = ctx.locale.register(NS, 'ru', RU);
          return () => {
            disposeEn();
            disposeRu();
          };
        });

        const Widget = createWidget(ctx);
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            {
              name: 'conversation.composer.dock',
              id: 'deepseek-pricing',
              order: 2,
            },
            Widget
          )
        );

        const UsageWidget = createUsageWidget(ctx);
        ctx.slots.inject('conversation.composer.dock', () =>
          ctx.slots.register(
            {
              name: 'conversation.composer.dock',
              id: 'usage',
              order: 1,
              priority: -1,
            },
            UsageWidget
          )
        );
      },
    };
  },
});
