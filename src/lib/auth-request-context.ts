import { AsyncLocalStorage } from 'async_hooks'

/** 供 NextAuth 等无显式 Request 参数的回调读取当前入站请求信息 */
export type InboundAuthRequest = {
  headers: Headers
  url?: string
  method?: string
  nextUrl?: { pathname?: string }
}

const inboundAuthRequest = new AsyncLocalStorage<InboundAuthRequest>()

type RequestWithNextUrl = Request & { nextUrl?: { pathname?: string } }

export function runWithInboundAuthRequest<T>(
  request: RequestWithNextUrl,
  fn: () => T | Promise<T>
): T | Promise<T> {
  return inboundAuthRequest.run(
    {
      headers: request.headers,
      url: request.url,
      method: request.method,
      nextUrl: request.nextUrl,
    },
    fn
  )
}

export function getInboundAuthRequest(): InboundAuthRequest | undefined {
  return inboundAuthRequest.getStore()
}
