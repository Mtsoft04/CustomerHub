import { ForbiddenException, Injectable, UnauthorizedException, type CanActivate, type ExecutionContext } from '@nestjs/common'
import { Reflector } from '@nestjs/core'
import { PASSWORD_SETUP_ROUTE, PUBLIC_ROUTE, type AuthenticatedRequest } from './auth.context.js'
import { AuthService } from './auth.service.js'

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly auth: AuthService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [context.getHandler(), context.getClass()])) {
      return true
    }

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>()
    const bearer = request.headers.authorization?.match(/^Bearer ([A-Za-z0-9_-]{43})$/i)
    if (!bearer) throw new UnauthorizedException()

    request.session = await this.auth.authenticate(bearer[1])
    if (request.session.mustChangePassword && !this.reflector.get<boolean>(PASSWORD_SETUP_ROUTE, context.getHandler())) {
      throw new ForbiddenException()
    }
    return true
  }
}
