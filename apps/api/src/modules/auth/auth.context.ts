import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common'

export const PUBLIC_ROUTE = Symbol('publicRoute')
export const PublicRoute = () => SetMetadata(PUBLIC_ROUTE, true)
export const PASSWORD_SETUP_ROUTE = Symbol('passwordSetupRoute')
export const AllowPasswordSetup = () => SetMetadata(PASSWORD_SETUP_ROUTE, true)

export interface AuthenticatedSession {
  id: string
  mustChangePassword: boolean
  user: {
    id: string
    email: string
    displayName: string
    avatarUrl: string | null
  }
}

export interface AuthenticatedRequest {
  headers: { authorization?: string }
  session?: AuthenticatedSession
}

export const CurrentSession = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedSession =>
    context.switchToHttp().getRequest<AuthenticatedRequest>().session!,
)
