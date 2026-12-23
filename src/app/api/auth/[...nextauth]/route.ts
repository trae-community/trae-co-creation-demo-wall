import type { NextRequest } from 'next/server'
import { handlers } from '@/lib/auth-nextauth'
import { runWithInboundAuthRequest } from '@/lib/auth-request-context'

export async function GET(request: NextRequest) {
  return runWithInboundAuthRequest(request, () => handlers.GET(request))
}

export async function POST(request: NextRequest) {
  return runWithInboundAuthRequest(request, () => handlers.POST(request))
}
