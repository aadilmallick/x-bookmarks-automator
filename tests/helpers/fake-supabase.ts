/**
 * A chainable, awaitable Supabase stand-in.
 *
 * The real PostgREST builder is a thenable, so tests call the same code path as
 * production. Each test supplies a handler that receives the table name and a
 * description of the operation and returns `{ data, error, count }`.
 */

export interface CallContext {
  table: string;
  op: "select" | "insert" | "update" | "upsert" | "delete" | null;
  payload: unknown;
  options: unknown;
  args: unknown[];
  filters: Array<{ kind: string; column: string; value: unknown }>;
  terminal: "single" | "maybeSingle" | "then" | null;
}

export interface FakeResult<T = unknown> {
  data?: T | null;
  error?: { message: string; code?: string } | null;
  count?: number | null;
}

export type Handler = (ctx: CallContext) => FakeResult | Promise<FakeResult>;

export interface FakeSupabase {
  from(table: string): FakeBuilder;
  storage: {
    from(bucket: string): {
      upload: (...args: unknown[]) => Promise<{ error: { message: string } | null }>;
      createSignedUrl: (...args: unknown[]) => Promise<{ data: { signedUrl: string } | null; error: unknown }>;
      list: (...args: unknown[]) => Promise<{ data: unknown[] }>;
      remove: (...args: unknown[]) => Promise<{ error: unknown }>;
    };
  };
  calls: CallContext[];
}

export interface FakeBuilder extends PromiseLike<FakeResult> {
  select(...args: unknown[]): FakeBuilder;
  insert(payload: unknown): FakeBuilder;
  update(payload: unknown): FakeBuilder;
  upsert(payload: unknown, options?: unknown): FakeBuilder;
  delete(): FakeBuilder;
  eq(column: string, value: unknown): FakeBuilder;
  neq(column: string, value: unknown): FakeBuilder;
  in(column: string, values: unknown[]): FakeBuilder;
  is(column: string, value: unknown): FakeBuilder;
  not(column: string, operator: string, value: unknown): FakeBuilder;
  textSearch(column: string, query: string): FakeBuilder;
  order(...args: unknown[]): FakeBuilder;
  range(...args: unknown[]): FakeBuilder;
  limit(...args: unknown[]): FakeBuilder;
  single(): Promise<FakeResult>;
  maybeSingle(): Promise<FakeResult>;
}

export function createFakeSupabase(handler: Handler = () => ({ data: null, error: null })): FakeSupabase {
  const calls: CallContext[] = [];

  const from = (table: string): FakeBuilder => {
    const ctx: CallContext = {
      table,
      op: null,
      payload: null,
      options: null,
      args: [],
      filters: [],
      terminal: null,
    };
    calls.push(ctx);

    const builder: FakeBuilder = {
      select(...args) {
        ctx.op = ctx.op ?? "select";
        ctx.args = args;
        return builder;
      },
      insert(payload) {
        ctx.op = "insert";
        ctx.payload = payload;
        return builder;
      },
      update(payload) {
        ctx.op = "update";
        ctx.payload = payload;
        return builder;
      },
      upsert(payload, options) {
        ctx.op = "upsert";
        ctx.payload = payload;
        ctx.options = options;
        return builder;
      },
      delete() {
        ctx.op = "delete";
        return builder;
      },
      eq(column, value) {
        ctx.filters.push({ kind: "eq", column, value });
        return builder;
      },
      neq(column, value) {
        ctx.filters.push({ kind: "neq", column, value });
        return builder;
      },
      in(column, values) {
        ctx.filters.push({ kind: "in", column, value: values });
        return builder;
      },
      is(column, value) {
        ctx.filters.push({ kind: "is", column, value });
        return builder;
      },
      not(column, operator, value) {
        ctx.filters.push({ kind: "not", column, value: { operator, value } });
        return builder;
      },
      textSearch(column, query) {
        ctx.filters.push({ kind: "textSearch", column, value: query });
        return builder;
      },
      order(...args) {
        ctx.args = args;
        return builder;
      },
      range(...args) {
        ctx.args = args;
        return builder;
      },
      limit(...args) {
        ctx.args = args;
        return builder;
      },
      single() {
        ctx.terminal = "single";
        return Promise.resolve(handler(ctx));
      },
      maybeSingle() {
        ctx.terminal = "maybeSingle";
        return Promise.resolve(handler(ctx));
      },
      then(onFulfilled, onRejected) {
        ctx.terminal = "then";
        return Promise.resolve(handler(ctx)).then(onFulfilled, onRejected);
      },
    };

    return builder;
  };

  const storageBucket = () => ({
    upload: async () => ({ error: null }),
    createSignedUrl: async () => ({ data: { signedUrl: "https://example.test/signed" }, error: null }),
    list: async () => ({ data: [] }),
    remove: async () => ({ error: null }),
  });

  return {
    from,
    storage: { from: storageBucket },
    calls,
  };
}

/** Convenience: find the first recorded call for a table + operation. */
export function findCall(
  calls: CallContext[],
  table: string,
  op: CallContext["op"],
): CallContext | undefined {
  return calls.find((call) => call.table === table && call.op === op);
}
