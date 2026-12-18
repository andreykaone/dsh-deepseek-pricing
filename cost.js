import { z } from 'zod';

export const COST_PROJECTION_KEY = 'deepseekPricing.cost';

const tokenCount = z.number().int().nonnegative();

const bucketSchema = z.object({
  uncachedInputTokens: tokenCount,
  cacheReadTokens: tokenCount,
  cacheWriteTokens: tokenCount,
  outputTokens: tokenCount,
}).strict();

const attemptSchema = z.object({
  turn: z.number().int().nonnegative(),
  step: z.number().int().nonnegative(),
  at: z.number().finite(),
}).strict();

const lastSampleSchema = z.object({
  turn: z.number().int().nonnegative(),
  step: z.number().int().nonnegative(),
  model: z.string(),
  minute: z.string(),
  buckets: bucketSchema,
}).strict();

const stateSchema = z.object({
  inheritedEventCount: z.number().int().nonnegative(),
  currentModel: z.string().nullable(),
  attempt: attemptSchema.nullable(),
  last: lastSampleSchema.nullable(),
  models: z.record(z.string(), z.record(z.string(), bucketSchema)),
}).strict();

const viewSchema = z.record(z.string(), z.record(z.string(), bucketSchema));

const ZERO_BUCKETS = Object.freeze({
  uncachedInputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  outputTokens: 0,
});

function zeroBuckets() {
  return { ...ZERO_BUCKETS };
}

function bucketsFrom(usage) {
  const count = (value) => (Number.isFinite(value) && value > 0 ? value : 0);
  return {
    uncachedInputTokens: count(usage.inputTokens),
    cacheReadTokens: count(usage.cacheReadTokens),
    cacheWriteTokens: count(usage.cacheWriteTokens),
    outputTokens: count(usage.outputTokens),
  };
}

function bucketsEqual(left, right) {
  return left.uncachedInputTokens === right.uncachedInputTokens
    && left.cacheReadTokens === right.cacheReadTokens
    && left.cacheWriteTokens === right.cacheWriteTokens
    && left.outputTokens === right.outputTokens;
}

function emptyBuckets(buckets) {
  return buckets.uncachedInputTokens === 0
    && buckets.cacheReadTokens === 0
    && buckets.cacheWriteTokens === 0
    && buckets.outputTokens === 0;
}

/** Last usage chunk embedded in an assistant stream, if the attempt reported one. */
function streamUsage(stream) {
  if (!Array.isArray(stream)) return undefined;
  for (let index = stream.length - 1; index >= 0; index--) {
    const record = stream[index];
    if (record === null || typeof record !== 'object') continue;
    const chunk = record.chunk && typeof record.chunk === 'object' ? record.chunk : record;
    if (chunk.type === 'usage' && chunk.usage && typeof chunk.usage === 'object') {
      return chunk.usage;
    }
  }
  return undefined;
}

function usageOf(event) {
  if (event.type === 'assistant/message') {
    return event.data.usage ?? streamUsage(event.data.stream);
  }
  if (event.type === 'assistant/attempt') {
    return streamUsage(event.data.stream);
  }
  return undefined;
}

function withDelta(models, model, minute, buckets, sign) {
  const nextModels = { ...models };
  const modelMinutes = nextModels[model] ?? {};
  const nextMinutes = { ...modelMinutes };
  const previous = nextMinutes[minute] ?? zeroBuckets();
  const next = {};
  for (const key of Object.keys(ZERO_BUCKETS)) {
    next[key] = previous[key] + sign * buckets[key];
  }
  if (emptyBuckets(next)) delete nextMinutes[minute];
  else nextMinutes[minute] = next;

  if (Object.keys(nextMinutes).length === 0) delete nextModels[model];
  else nextModels[model] = nextMinutes;
  return nextModels;
}

function addSample(models, sample) {
  return withDelta(models, sample.model, sample.minute, sample.buckets, 1);
}

function removeSample(models, sample) {
  return withDelta(models, sample.model, sample.minute, sample.buckets, -1);
}

function sameSample(left, right) {
  return left.turn === right.turn
    && left.step === right.step
    && left.model === right.model
    && left.minute === right.minute
    && bucketsEqual(left.buckets, right.buckets);
}

/**
 * Session projection that records provider-reported usage by request attempt
 * and request time. Prices stay out of the projection: the Client combines
 * these buckets with the current official price table and peak windows.
 */
export const deepseekCostProjection = {
  key: COST_PROJECTION_KEY,
  stateVersion: 2,
  stateSchema,
  init: (_header, inheritedEventCount = 0) => ({
    inheritedEventCount,
    currentModel: null,
    attempt: null,
    last: null,
    models: {},
  }),
  apply: (state, event) => {
    // A fork subagent inherits its parent's completed turns as context. Those
    // seeded events are not usage of the child and must not be counted again.
    if (event.seq < state.inheritedEventCount) return state;

    if (event.type === 'request/header') {
      const model = event.data?.header?.config?.model;
      if (typeof model === 'string' && model !== '' && model !== state.currentModel) {
        return { ...state, currentModel: model };
      }
      return state;
    }

    if (event.type === 'request/context') {
      const model = event.data?.model;
      if (typeof model === 'string' && model !== '' && model !== state.currentModel) {
        return { ...state, currentModel: model };
      }
      return state;
    }

    if (event.type === 'step/start') {
      const attempt = { turn: event.data.turn, step: event.data.step, at: event.time };
      const current = state.attempt;
      if (current !== null && current.turn === attempt.turn && current.step === attempt.step && current.at === attempt.at) {
        return state;
      }
      return { ...state, attempt };
    }

    if (event.type === 'llm/retry-started') {
      const { turn, step } = event.data;
      const clearsLast = state.last !== null && state.last.turn === turn && state.last.step === step;
      const movesAttempt = state.attempt !== null && state.attempt.turn === turn && state.attempt.step === step;
      if (!clearsLast && !movesAttempt) return state;
      return {
        ...state,
        last: clearsLast ? null : state.last,
        attempt: movesAttempt ? { ...state.attempt, at: event.time } : state.attempt,
      };
    }

    if (event.type !== 'assistant/message' && event.type !== 'assistant/attempt') return state;

    const usage = usageOf(event);
    if (usage === undefined) return state;

    const { turn, step } = event.data;
    const model = event.type === 'assistant/message' && typeof event.data.message?.source?.model === 'string'
      ? event.data.message.source.model
      : state.currentModel ?? 'unknown';
    const startedAt = state.attempt !== null && state.attempt.turn === turn && state.attempt.step === step
      ? state.attempt.at
      : event.time;
    const sample = {
      turn,
      step,
      model,
      minute: String(Math.floor(startedAt / 60000)),
      buckets: bucketsFrom(usage),
    };
    const previous = state.last !== null && state.last.turn === turn && state.last.step === step
      ? state.last
      : null;

    if (previous !== null && sameSample(previous, sample)) {
      return state.currentModel === model ? state : { ...state, currentModel: model };
    }

    let models = state.models;
    if (previous !== null) models = removeSample(models, previous);
    models = addSample(models, sample);

    return {
      ...state,
      currentModel: model,
      last: sample,
      models,
    };
  },
  wire: {
    viewSchema,
    view: (state) => state.models,
    summary: false,
  },
};
