import { Controller, Get, Header, Headers, HttpCode, Module, Param, ParseEnumPipe, ParseUUIDPipe, Patch, Put, Query, Body, Sse } from '@nestjs/common'
import { ApiBearerAuth, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger'
import { IsBoolean, IsIn, IsOptional } from 'class-validator'
import { EMPTY, catchError, distinctUntilChanged, exhaustMap, map, take, timer } from 'rxjs'
import { DatabaseModule } from '../../database/database.module.js'
import { NotificationKind } from '../../generated/prisma/enums.js'
import { CurrentSession, type AuthenticatedSession } from '../auth/auth.context.js'
import { AuthModule } from '../auth/auth.module.js'
import { AuthService } from '../auth/auth.service.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'
import { NotificationWorker } from './notification-worker.js'
import { NotificationsService } from './notifications.service.js'

class InboxQuery extends WorkspacePageQuery {
  @ApiPropertyOptional({ enum: ['ALL', 'UNREAD'] })
  @IsOptional()
  @IsIn(['ALL', 'UNREAD'])
  filter?: 'ALL' | 'UNREAD'
}

class PreferenceInput {
  @ApiProperty()
  @IsBoolean()
  inApp!: boolean

  @ApiProperty()
  @IsBoolean()
  email!: boolean
}

@ApiBearerAuth()
@ApiTags('Notifications')
@Controller('notifications')
class NotificationsController {
  constructor(private readonly notifications: NotificationsService, private readonly auth: AuthService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@CurrentSession() session: AuthenticatedSession, @Query() query: InboxQuery) {
    return this.notifications.list(session.user.id, query.after, query.filter)
  }

  @Get('summary')
  @Header('Cache-Control', 'no-store')
  summary(@CurrentSession() session: AuthenticatedSession) { return this.notifications.summary(session.user.id) }

  @Sse('stream')
  @Header('X-Accel-Buffering', 'no')
  stream(@Headers('authorization') authorization: string) {
    // The guard validates the initial request; validate again before each push.
    const token = authorization.slice(7)
    return timer(0, 2500).pipe(
      take(16),
      exhaustMap(async () => this.notifications.summary((await this.auth.authenticate(token)).user.id)),
      distinctUntilChanged((a, b) => JSON.stringify(a) === JSON.stringify(b)),
      map((data) => ({ data })),
      catchError(() => EMPTY),
    )
  }

  @Patch('read-all')
  @HttpCode(204)
  readAll(@CurrentSession() session: AuthenticatedSession) { return this.notifications.read(session.user.id) }

  @Patch(':id/read')
  @HttpCode(204)
  read(@CurrentSession() session: AuthenticatedSession, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.read(session.user.id, id)
  }

  @Get('preferences')
  @Header('Cache-Control', 'no-store')
  preferences(@CurrentSession() session: AuthenticatedSession) { return this.notifications.preferences(session.user.id) }

  @Put('preferences/:kind')
  @HttpCode(204)
  save(@CurrentSession() session: AuthenticatedSession, @Param('kind', new ParseEnumPipe(NotificationKind)) kind: NotificationKind,
    @Body() input: PreferenceInput) {
    return this.notifications.savePreference(session.user.id, kind, input)
  }

  @Get(':id')
  @Header('Cache-Control', 'no-store')
  detail(@CurrentSession() session: AuthenticatedSession, @Param('id', ParseUUIDPipe) id: string) {
    return this.notifications.detail(session.user.id, id)
  }
}

@Module({ imports: [DatabaseModule, AuthModule], controllers: [NotificationsController], providers: [NotificationsService, NotificationWorker] })
export class NotificationsModule {}
