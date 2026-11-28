import { CurrentWorkspace, RequirePermission, WorkspaceContextGuard, type WorkspaceContext } from '../workspaces/workspace-context.js'
import { allows } from '../workspaces/workspace-permissions.js'
import { Body, Controller, Delete, Get, Header, HttpCode, Param, Patch, Post, Query, Res, UseGuards } from '@nestjs/common'
import {
  ApiBearerAuth, ApiConflictResponse, ApiCreatedResponse, ApiNoContentResponse, ApiNotFoundResponse,
  ApiOkResponse, ApiTags, ApiUnauthorizedResponse,
} from '@nestjs/swagger'
import { CurrentSession, type AuthenticatedSession } from '../auth/auth.context.js'
import { WorkspacePageQuery } from '../workspaces/workspaces.dto.js'
import {
  BulkCustomersInput, ContactDuplicateInput, ContactPageResponse, ContactPath, ContactResponse, CreateContactInput, CreateCustomerInput,
  CustomerPageResponse, CustomerPath, CustomerQuery, CustomerResponse,
  UpdateContactInput, UpdateCustomerInput,
} from './customers.dto.js'
import { CustomersService } from './customers.service.js'

type LocationResponse = { setHeader: (name: string, value: string) => void }

@ApiTags('Customers and contacts')
@ApiBearerAuth()
@ApiUnauthorizedResponse()
@ApiNotFoundResponse({ description: 'The record is unavailable in this workspace' })
@UseGuards(WorkspaceContextGuard)
@Controller('workspaces/:workspaceId/customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: CustomerPageResponse })
  @RequirePermission('customers.read')
  list(@CurrentWorkspace() context: WorkspaceContext, @Query() query: CustomerQuery) {
    return this.customers.list(context.actorId, context.workspaceId, query, false, context)
  }

  @Get('trash')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.restore')
  @ApiOkResponse({ type: CustomerPageResponse })
  trash(@CurrentWorkspace() context: WorkspaceContext, @Query() query: CustomerQuery) {
    return this.customers.list(context.actorId, context.workspaceId, query, true, context)
  }

  @Post('bulk')
  @HttpCode(200)
  @RequirePermission('customers.bulk_update')
  bulk(@CurrentWorkspace() context: WorkspaceContext, @Body() body: BulkCustomersInput) {
    return this.customers.bulk(context, body)
  }

  @Post(':customerId/restore')
  @HttpCode(204)
  @ApiNoContentResponse()
  @RequirePermission('customers.restore')
  restore(@CurrentWorkspace() context: WorkspaceContext, @Param() params: CustomerPath) {
    return this.customers.restore(context, params.customerId)
  }

  @Get(':customerId/overview')
  @Header('Cache-Control', 'no-store')
  @RequirePermission('customers.read')
  overview(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath) {
    return this.customers.overview(context, path.customerId)
  }

  @Get(':customerId')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: CustomerResponse })
  @RequirePermission('customers.read')
  get(@CurrentWorkspace() context: WorkspaceContext, @Param() params: CustomerPath) {
    return this.customers.get(context.actorId, context.workspaceId, params.customerId, allows(context.role, 'contacts.read', context.deniedPermissions))
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @ApiConflictResponse({ description: 'The customer code is already reserved in this workspace' })
  @ApiCreatedResponse({ type: CustomerResponse })
  @RequirePermission('customers.create')
  async create(
    @CurrentWorkspace() workspace: WorkspaceContext,
    @Body() body: CreateCustomerInput, @Res({ passthrough: true }) response: LocationResponse,
  ) {
    const customer = await this.customers.create(workspace, body)
    response.setHeader('Location', `/api/v1/workspaces/${workspace.workspaceId}/customers/${customer.id}`)
    return customer
  }

  @Patch(':customerId')
  @Header('Cache-Control', 'no-store')
  @ApiConflictResponse({ description: 'The customer code is already reserved in this workspace' })
  @ApiOkResponse({ type: CustomerResponse })
  @RequirePermission('customers.update')
  update(@CurrentWorkspace() workspace: WorkspaceContext, @Param() params: CustomerPath, @Body() body: UpdateCustomerInput) {
    return this.customers.update(workspace, params.customerId, body)
  }

  @Delete(':customerId')
  @HttpCode(204)
  @ApiNoContentResponse()
  @RequirePermission('customers.delete')
  archive(@CurrentWorkspace() workspace: WorkspaceContext, @Param() params: CustomerPath) {
    return this.customers.archive(workspace, params.customerId)
  }

  @Get(':customerId/contacts')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ContactPageResponse })
  @RequirePermission('contacts.read')
  listContacts(@CurrentSession() session: AuthenticatedSession, @Param() params: CustomerPath, @Query() query: WorkspacePageQuery) {
    return this.customers.listContacts(session.user.id, params.workspaceId, params.customerId, query.after)
  }

  @Get(':customerId/contacts/trash')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ContactPageResponse })
  @RequirePermission('contacts.restore')
  listArchivedContacts(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Query() query: WorkspacePageQuery) {
    return this.customers.listContacts(context.actorId, context.workspaceId, path.customerId, query.after, true)
  }

  @Post(':customerId/contacts/duplicates')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @RequirePermission('contacts.read')
  duplicates(@CurrentWorkspace() context: WorkspaceContext, @Param() path: CustomerPath, @Body() body: ContactDuplicateInput) {
    return this.customers.contactDuplicates(context, path.customerId, body)
  }

  @Post(':customerId/contacts/:contactId/restore')
  @HttpCode(204)
  @ApiNoContentResponse()
  @RequirePermission('contacts.restore')
  restoreContact(@CurrentWorkspace() context: WorkspaceContext, @Param() path: ContactPath) {
    return this.customers.restoreContact(context, path.customerId, path.contactId)
  }

  @Get(':customerId/contacts/:contactId')
  @Header('Cache-Control', 'no-store')
  @ApiOkResponse({ type: ContactResponse })
  @RequirePermission('contacts.read')
  getContact(@CurrentSession() session: AuthenticatedSession, @Param() params: ContactPath) {
    return this.customers.getContact(session.user.id, params.workspaceId, params.customerId, params.contactId)
  }

  @Post(':customerId/contacts')
  @Header('Cache-Control', 'no-store')
  @ApiConflictResponse({ description: 'The customer already has an active primary contact' })
  @ApiCreatedResponse({ type: ContactResponse })
  @RequirePermission('contacts.create')
  async createContact(
    @CurrentWorkspace() workspace: WorkspaceContext, @Param() params: CustomerPath,
    @Body() body: CreateContactInput, @Res({ passthrough: true }) response: LocationResponse,
  ) {
    const contact = await this.customers.createContact(workspace, params.customerId, body)
    response.setHeader('Location', `/api/v1/workspaces/${params.workspaceId}/customers/${params.customerId}/contacts/${contact.id}`)
    return contact
  }

  @Patch(':customerId/contacts/:contactId')
  @Header('Cache-Control', 'no-store')
  @ApiConflictResponse({ description: 'The customer already has an active primary contact' })
  @ApiOkResponse({ type: ContactResponse })
  @RequirePermission('contacts.update')
  updateContact(@CurrentWorkspace() workspace: WorkspaceContext, @Param() params: ContactPath, @Body() body: UpdateContactInput) {
    return this.customers.updateContact(workspace, params.customerId, params.contactId, body)
  }

  @Delete(':customerId/contacts/:contactId')
  @HttpCode(204)
  @ApiNoContentResponse()
  @RequirePermission('contacts.delete')
  archiveContact(@CurrentWorkspace() workspace: WorkspaceContext, @Param() params: ContactPath) {
    return this.customers.archiveContact(workspace, params.customerId, params.contactId)
  }
}
