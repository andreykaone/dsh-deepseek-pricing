# DeepSeek API pricing

Adds a compact pill below the message composer. The pill shows a peak/off-peak icon, the current status, and the time until the next change. Click it to open a detail window with the current peak/off-peak price table, the schedule in MSK (GMT+3), and the source link. Close the window with Escape, the pill, or a click outside.

## Where the data comes from

The Client half never reads hard-coded prices. Its Host half fetches the official DeepSeek pricing page at <https://api-docs.deepseek.com/quick_start/pricing.md> and parses:

- the `deepseek-flash` model version (for example `DeepSeek-V4.1-Flash-1214`);
- the six peak/off-peak prices for the input cache-hit, input cache-miss, and output rows;
- the peak-hour windows in UTC.

The parsed result is exposed to the page through the local route `/dsh-deepseek-pricing/pricing` and cached in the Host process for five minutes. The Client refreshes it every ten minutes; a failed refresh keeps the last successful result and shows a warning, while a first load without any data shows a retry button.

The official page does not expose separate holiday dates, so Chinese public holidays for 2026-2027 are still built into the Client. After 2027 the pill marks the state with an asterisk and the detail window explains that the holiday-based countdown may be off.

## Chat cost in Token usage

The plugin replaces the built-in `usage` dock entry by registering the same `id` and `order` with a lower priority. The replacement renders the detailed statistics control. Its **Token usage** window keeps the built-in rows and adds **Chat cost** below **Output**, showing the cumulative cost in USD, RUB, and CNY, for example `$0.630 / 52.73 ₽ / ¥4.24`. The dock pill itself shows the main-chat cost in rubles after the token count and cache-hit share, separated by a dot, then a slash and the total for this chat together with all of its subagents, for example `12,34 ₽ / 15,67 ₽`.

Below the token rows, the **Chats** section lists the main chat and its subagents: up to five subagent rows in catalog pre-order, an **Other subagents (N)** row with the sum of the rest when there are more than five, and a **Total** row for the main chat plus every descendant. Subagent costs come from each child session's own `deepseekPricing.cost` projection; the Client reads the descendant list from the `subagentCatalog` projections and loads missing child projections through the session service. A forked subagent's inherited parent history is context, not its own usage, so the cost fold skips events before the child's `inheritedEventCount`. External provider runs have no local DSH session projection and are not included in the totals.

The cost is calculated from provider-reported usage events, not from a hard-coded token total. A Host session projection tracks usage per model and request attempt. Each attempt gets the tariff phase of its start time (`step/start`, or `llm/retry-started` for a retry), including the same replacement accounting as DSH's built-in `tokenUsage` projection. Cache-hit input uses the cache-hit price; uncached input and cache writes use the cache-miss price; output uses the output price.

Exchange rates come from the official CBR daily feed at <https://www.cbr.ru/scripts/XML_daily.asp> (USD/RUB and CNY/RUB), cached in the Host process for one hour. The note under the cost row shows the CBR rates and their date. The amount is estimated at the currently loaded DeepSeek price table and the holiday calendar limitations above; it is not a bill from the provider.

| Per 1M tokens | Peak | Off-peak |
| --- | --- | --- |
| Input (cache hit) | $0.006 | $0.003 |
| Input (cache miss) | $0.30 | $0.15 |
| Output | $1.20 | $0.60 |

The values above illustrate the currently published rates; the running plugin obtains them from the official page at runtime.

## По-русски

Плагин добавляет компактный индикатор под полем ввода: иконка пика или офф-пика, текущий статус и время до следующего переключения. По нажатию открывается окно с таблицей цен пик/офф-пик, расписанием по MSK (GMT+3) и ссылкой на источник.

Данные не зашиты в клиент: Host-часть плагина запрашивает официальную страницу <https://api-docs.deepseek.com/quick_start/pricing.md>, разбирает версию модели `deepseek-flash`, шесть цен и окна пиковых часов в UTC, отдаёт их странице через локальный маршрут `/dsh-deepseek-pricing/pricing` и кеширует на пять минут. Клиент обновляет данные каждые десять минут. Если обновление не удалось, показывается последняя удачная загрузка и предупреждение; если данных ещё нет — кнопка «Повторить».

Праздники КНР на 2026-2027 годы всё ещё встроены в клиент: на официальной странице цен отдельных дат праздников нет. После 2027 года индикатор помечает состояние звёздочкой, а окно деталей поясняет, что таймер может ошибаться в праздничные дни.

### Стоимость чата в Token usage

Плагин заменяет встроенный элемент дока `usage`: тот же `id` и `order`, но более низкий приоритет. Замена рисует подробный вариант контрола. В окне **Token usage** остаются встроенные строки, а под **Output** добавляется строка **Chat cost** — суммарная стоимость чата в долларах, рублях и юанях, например `$0.630 / 52.73 ₽ / ¥4.24`. Сама пилюля в доке показывает стоимость основного чата в рублях после количества токенов и доли кэш-хита, через точку, а затем через слэш — общую стоимость этого чата вместе со всеми его субагентами, например `12,34 ₽ / 15,67 ₽`.

Ниже строк токенов расположена секция **Чаты**: основной чат и его субагенты — до пяти строк субагентов в порядке каталога, строка **Остальные субагенты (N)** с суммой остальных, если их больше пяти, и итоговая строка **Итого** для основного чата и всех потомков. Стоимость субагентов берётся из их собственных проекций `deepseekPricing.cost`: клиент читает дерево потомков из проекций `subagentCatalog` и догружает недостающие проекции дочерних сессий через сервис сессий. Унаследованная история fork-субагента — это контекст, а не его расход, поэтому свёртка стоимости пропускает события до `inheritedEventCount` ребёнка. Внешние провайдерские запуски без локальной DSH-сессии в итог не входят.

Стоимость считается по событиям фактического расхода токенов. Host-проекция сессии хранит расход по модели и попытке запроса. Фаза тарифа определяется по времени начала попытки (`step/start`, для повтора — `llm/retry-started`); повторные и заменяющие сообщения учитываются так же, как во встроенной проекции `tokenUsage`. Кэш-хит входа считается по цене cache hit, некэшированный вход и cache write — по цене cache miss, выход — по цене output.

Курсы берутся из официальной ежедневной ленты ЦБ РФ <https://www.cbr.ru/scripts/XML_daily.asp> (USD/RUB и CNY/RUB) и кешируются в Host на один час. В примечании под суммой указаны курсы и их дата. Сумма — оценка по текущей загруженной таблице DeepSeek с теми же оговорками про праздники; это не счёт провайдера.
