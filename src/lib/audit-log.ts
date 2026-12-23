import { prisma } from '@/lib/prisma'
import { isTrustProxyEnabled, resolveClientIp } from '@/lib/client-ip'
import { getInboundAuthRequest } from '@/lib/auth-request-context'

type IdLike = bigint | number | string | null | undefined

const normalizeId = (value: IdLike) => {
  if (value === null || value === undefined || value === '') {
    return null
  }
  try {
    return BigInt(value)
  } catch {
    return null
  }
}

const getHeaderValue = (headers: Headers, name: string) => {
  const value = headers.get(name)
  return value?.trim() || null
}

const toSafeJson = (value: unknown) =>
  JSON.parse(
    JSON.stringify(value, (_, item) => (typeof item === 'bigint' ? item.toString() : item))
  )

type RequestLike = {
  headers: Headers
  method?: string
  nextUrl?: { pathname?: string }
  url?: string
}

const getRequestMeta = (request?: RequestLike) => {
  const resolved = request ?? getInboundAuthRequest()
  if (!resolved) {
    return {
      ipAddress: null,
      userAgent: null,
      requestMethod: null,
      requestPath: null,
      ipTrusted: false,
      ipForwardedFor: null as string | null,
    }
  }

  const requestPath = resolved.nextUrl?.pathname
    ? resolved.nextUrl.pathname
    : resolved.url
      ? new URL(resolved.url).pathname
      : null

  const ip = resolveClientIp(resolved.headers)

  return {
    ipAddress: ip.address,
    ipTrusted: ip.trusted,
    ipForwardedFor: ip.forwardedFor,
    userAgent: getHeaderValue(resolved.headers, 'user-agent'),
    requestMethod: resolved.method || null,
    requestPath,
  }
}

/** 邮箱密码登录/注册：统一 channel 与 request 解析（含 NextAuth 入站上下文） */
export async function writeCredentialsAuthLog(input: {
  userId?: IdLike
  authType: 'sign_in' | 'sign_up' | string
  authStatus?: string
  metadata?: Record<string, unknown>
  request?: RequestLike
}) {
  await writeAuthLog({
    userId: input.userId,
    authType: input.authType,
    authChannel: 'credentials',
    authStatus: input.authStatus ?? 'success',
    metadata: input.metadata,
    request: input.request,
  })
}

export { isTrustProxyEnabled }

type AuthLogInput = {
  userId?: IdLike
  authType: string
  authChannel?: string | null
  authStatus?: string
  metadata?: unknown
  request?: RequestLike
}

export async function writeAuthLog(input: AuthLogInput) {
  try {
    const meta = getRequestMeta(input.request)
    await prisma.sysAuthLog.create({
      data: {
        userId: normalizeId(input.userId),
        authType: input.authType,
        authChannel: input.authChannel || 'credentials',
        authStatus: input.authStatus || 'success',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        metadata: toSafeJson({
          ...(input.metadata && typeof input.metadata === 'object' ? input.metadata : {}),
          ...(input.metadata && typeof input.metadata !== 'object' ? { detail: input.metadata } : {}),
          ipTrustProxy: meta.ipTrusted,
          ...(meta.ipForwardedFor ? { ipForwardedFor: meta.ipForwardedFor } : {}),
        })
      }
    })
  } catch (error) {
    console.error('[AuditLog] Failed to write auth log:', error)
  }
}

type OperationLogInput = {
  operatorId?: IdLike
  module: string
  action: string
  targetType?: string | null
  targetId?: string | number | bigint | null
  success?: boolean
  errorMessage?: string | null
  payload?: unknown
  request?: RequestLike
}

export async function writeOperationLog(input: OperationLogInput) {
  try {
    const meta = getRequestMeta(input.request)
    await prisma.sysOperationLog.create({
      data: {
        operatorId: normalizeId(input.operatorId),
        module: input.module,
        action: input.action,
        targetType: input.targetType || null,
        targetId:
          input.targetId === null || input.targetId === undefined
            ? null
            : String(input.targetId),
        success: input.success ?? true,
        errorMessage: input.errorMessage || null,
        requestMethod: meta.requestMethod,
        requestPath: meta.requestPath,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        payload: input.payload ? toSafeJson(input.payload) : undefined
      }
    })
  } catch (error) {
    console.error('[AuditLog] Failed to write operation log:', error)
  }
}
