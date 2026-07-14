export type Method =
  | 'get'
  | 'post'
  | 'put'
  | 'patch'
  | 'delete'
  | 'head'
  | 'options'

export type OpenapiPaths<Paths> = {
  [P in keyof Paths]: {
    [M in Method]?: unknown
  }
}

type Prune<T> = {
  [K in keyof T as [T[K]] extends [never | undefined] ? never : K]: T[K]
}

// map openapi parameters into { path, query, header, body }
// cookie is dropped (fetch can't set it); openapi2 body wrapper is unwrapped
type OpParams<P> = Prune<{
  path?: P extends { path: infer X } ? X : never
  query?: P extends { query: infer X } ? X : never
  header?: P extends { header: infer X } ? X : never
  // required to match openapi3 requestBody; pruned when absent
  body: P extends { body: infer B }
    ? B extends Record<string, unknown>
      ? B[keyof B]
      : B
    : never
}>

export type OpArgType<OP> = OP extends {
  parameters?: {
    path?: unknown
    query?: unknown
    body?: unknown
    header?: unknown
    cookie?: unknown // ignore
  }
  // openapi 3
  requestBody?: {
    content: {
      'application/json': infer RB
    }
  }
}
  ? (OP['parameters'] extends undefined
      ? unknown
      : OpParams<Exclude<OP['parameters'], undefined>>) &
      (OP['requestBody'] extends undefined
        ? unknown
        : undefined extends OP['requestBody']
          ? { body?: RB }
          : { body: RB })
  : Record<string, never>

type OpResponseTypes<OP> = OP extends {
  responses: infer R
}
  ? {
      [S in keyof R]: R[S] extends { schema?: infer S } // openapi 2
        ? S
        : R[S] extends { content: { 'application/json': infer C } } // openapi 3
          ? C
          : S extends 'default'
            ? R[S]
            : unknown
    }
  : never

type _OpReturnType<T> = 200 extends keyof T
  ? T[200]
  : 201 extends keyof T
    ? T[201]
    : 204 extends keyof T
      ? T[204]
      : 'default' extends keyof T
        ? T['default']
        : unknown

export type OpReturnType<OP> = _OpReturnType<OpResponseTypes<OP>>

type _OpDefaultReturnType<T> = 'default' extends keyof T
  ? T['default']
  : unknown

export type OpDefaultReturnType<OP> = _OpDefaultReturnType<OpResponseTypes<OP>>

// private symbol to prevent narrowing on "default" error status
const never: unique symbol = Symbol()

type _OpErrorType<T> = {
  [S in Exclude<keyof T, 200 | 201 | 204>]: {
    status: S extends 'default' ? typeof never : S
    data: T[S]
  }
}[Exclude<keyof T, 200 | 201 | 204>]

type Coalesce<T, D> = [T] extends [never] ? D : T

// coalesce default error type
export type OpErrorType<OP> = Coalesce<
  _OpErrorType<OpResponseTypes<OP>>,
  { status: number; data: any }
>

export type CustomRequestInit = Omit<RequestInit, 'headers'> & {
  readonly headers: Headers
}

export type Fetch = (
  url: string,
  init: CustomRequestInit,
) => Promise<ApiResponse>

// low-level transport used by configure({ fetch }); defaults to global fetch
export type FetchImpl = (
  url: string,
  init: RequestInit,
) => Promise<Response>

export type _TypedFetch<OP> = (
  arg: OpArgType<OP>,
  init?: RequestInit & { baseUrl?: string },
) => Promise<ApiResponse<OpReturnType<OP>>>

export type TypedFetch<OP> = _TypedFetch<OP> & {
  Error: new (error: ApiError) => ApiError & {
    getActualType: () => OpErrorType<OP>
  }
}

export type FetchArgType<F> =
  F extends TypedFetch<infer OP> ? OpArgType<OP> : never

export type FetchReturnType<F> =
  F extends TypedFetch<infer OP> ? OpReturnType<OP> : never

export type FetchErrorType<F> =
  F extends TypedFetch<infer OP> ? OpErrorType<OP> : never

type _CreateFetch<OP, Q = never> = [Q] extends [never]
  ? () => TypedFetch<OP>
  : (query: Q) => TypedFetch<OP>

export type CreateFetch<M, OP> = M extends 'post' | 'put' | 'patch' | 'delete'
  ? OP extends { parameters: { query: infer Q } }
    ? _CreateFetch<OP, { [K in keyof Q]: true | 1 }>
    : _CreateFetch<OP>
  : _CreateFetch<OP>

export type Middleware = (
  url: string,
  init: CustomRequestInit,
  next: Fetch,
) => Promise<ApiResponse>

export type FetchConfig = {
  baseUrl?: string | (() => string)
  init?: RequestInit
  use?: Middleware[]
  fetch?: FetchImpl
}

export type Request = {
  baseUrl: string
  method: Method
  path: string
  queryParams: string[] // even if a post these will be sent in query
  payload: any
  init?: RequestInit
  fetch: Fetch
}

export type ApiResponse<R = any> = {
  readonly headers: Headers
  readonly url: string
  readonly ok: boolean
  readonly status: number
  readonly statusText: string
  readonly data: R
}

export class ApiError extends Error {
  readonly headers: Headers
  readonly url: string
  readonly status: number
  readonly statusText: string
  readonly data: any

  constructor(response: Omit<ApiResponse, 'ok'>) {
    super(response.statusText)
    Object.setPrototypeOf(this, new.target.prototype)

    this.headers = response.headers
    this.url = response.url
    this.status = response.status
    this.statusText = response.statusText
    this.data = response.data
  }
}
