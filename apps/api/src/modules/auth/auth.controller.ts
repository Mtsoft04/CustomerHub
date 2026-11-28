import { Body, Controller, Get, Header, HttpCode, Post, UseGuards } from '@nestjs/common'
import {
  ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags,
  ApiTooManyRequestsResponse, ApiUnauthorizedResponse,
} from '@nestjs/swagger'
import { ThrottlerGuard } from '@nestjs/throttler'
import { AllowPasswordSetup, CurrentSession, PublicRoute, type AuthenticatedSession } from './auth.context.js'
import { AuthProfile, ChangePasswordRequest, LoginRequest, LoginResponse, RegisterRequest } from './auth.dto.js'
import { AuthService } from './auth.service.js'

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @PublicRoute()
  @UseGuards(ThrottlerGuard)
  @Header('Cache-Control', 'no-store')
  @ApiCreatedResponse({ type: LoginResponse })
  @ApiConflictResponse({ description: 'Registration could not be completed for this email' })
  @ApiTooManyRequestsResponse({ description: 'Registration rate limit exceeded' })
  register(@Body() input: RegisterRequest): Promise<LoginResponse> {
    return this.auth.register(input)
  }

  @Post('login')
  @PublicRoute()
  @UseGuards(ThrottlerGuard)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: LoginResponse })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials or unavailable account' })
  @ApiTooManyRequestsResponse({ description: 'Login rate limit exceeded' })
  login(@Body() input: LoginRequest): Promise<LoginResponse> {
    return this.auth.login(input.email, input.password)
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @ApiOkResponse({ type: AuthProfile })
  @ApiUnauthorizedResponse()
  me(@CurrentSession() session: AuthenticatedSession): AuthProfile {
    return session.user
  }

  @Post('logout')
  @AllowPasswordSetup()
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  @ApiNoContentResponse()
  @ApiUnauthorizedResponse()
  logout(@CurrentSession() session: AuthenticatedSession): Promise<void> {
    return this.auth.revokeSession(session, session.id, true)
  }

  @Post('password')
  @AllowPasswordSetup()
  @UseGuards(ThrottlerGuard)
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  @ApiBearerAuth()
  changePassword(@CurrentSession() session: AuthenticatedSession, @Body() input: ChangePasswordRequest) {
    return this.auth.changePassword(session, input.currentPassword, input.newPassword)
  }
}
