import { randomUUID } from 'node:crypto'
import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common'
import { extname } from 'node:path'
import { PrismaService } from '../../database/prisma.service.js'
import type { Prisma } from '../../generated/prisma/client.js'
import { recordAudit } from '../audit/audit.service.js'
import { archiveRoles, customerScope, writeRoles } from '../customers/customer-access.js'
import type { WorkspaceContext } from '../workspaces/workspace-context.js'
import { CustomerFileStorage, uploadLimit } from './customer-file-storage.js'

export interface UploadFile { originalname: string; buffer: Buffer; size: number }

const metadata = {
  id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true,
  uploader: { select: { id: true, displayName: true } },
} satisfies Prisma.CustomerAttachmentSelect

function validate(file?: UploadFile) {
  if (!file || file.size === 0 || file.size !== file.buffer.length || file.size > uploadLimit()) {
    throw new BadRequestException()
  }
  const name = file.originalname.normalize('NFC').trim()
  const hasControl = Array.from(name).some((character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127)
  if (!name || name.length > 180 || hasControl || /[\\/]/.test(name)) throw new BadRequestException()
  const ext = extname(name).toLowerCase()
  const b = file.buffer
  if (ext === '.pdf' && b.subarray(0, 5).toString() === '%PDF-') return { name, mime: 'application/pdf' }
  if (ext === '.png' && b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return { name, mime: 'image/png' }
  if (['.jpg', '.jpeg'].includes(ext) && b.subarray(0, 3).toString('hex') === 'ffd8ff') return { name, mime: 'image/jpeg' }
  if (ext === '.webp' && b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') {
    return { name, mime: 'image/webp' }
  }
  throw new BadRequestException()
}

@Injectable()
export class CustomerAttachmentsService {
  private readonly logger = new Logger(CustomerAttachmentsService.name)

  constructor(private readonly prisma: PrismaService, private readonly storage: CustomerFileStorage) {}

  async list(context: WorkspaceContext, customerId: string, after?: string) {
    const parent = await this.prisma.client.customer.findUnique({
      where: { id: customerId, ...customerScope(context.actorId, context.workspaceId) },
      select: { attachments: {
        where: { deletedAt: null, id: after ? { gt: after } : undefined },
        orderBy: { id: 'asc' }, take: 26, select: metadata,
      } },
    })
    if (!parent) throw new NotFoundException()
    return {
      items: parent.attachments.slice(0, 25),
      nextCursor: parent.attachments.length > 25 ? parent.attachments[24].id : null,
      maxBytes: uploadLimit(),
    }
  }

  async upload(context: WorkspaceContext, customerId: string, file?: UploadFile) {
    if (process.env.NODE_ENV === 'production') throw new ServiceUnavailableException()
    const { name, mime } = validate(file)
    if (!file) throw new BadRequestException()

    const scope = { id: customerId, ...customerScope(context.actorId, context.workspaceId, writeRoles) }
    const parent = await this.prisma.client.customer.findUnique({ where: scope, select: { id: true } })
    if (!parent) throw new NotFoundException()
    const storageKey = randomUUID()
    await this.storage.write(storageKey, file.buffer)
    try {
      return await this.prisma.transaction(async (tx) => {
        if (!await tx.customer.findUnique({ where: scope, select: { id: true } })) throw new NotFoundException()
        const result = await tx.customerAttachment.create({
          data: { customerId, uploaderId: context.actorId, storageKey, originalName: name, mimeType: mime, sizeBytes: file.size },
          select: { id: true, originalName: true, mimeType: true, sizeBytes: true, createdAt: true },
        })
        await recordAudit(tx, context, {
          action: 'CREATE', entityType: 'attachment', entityId: result.id, customerId, before: null, after: result,
        })
        return result
      })
    } catch (error) {
      await this.storage.remove(storageKey).catch(() => this.logger.error('Failed to clean up a customer upload'))
      throw error
    }
  }

  async download(context: WorkspaceContext, customerId: string, id: string) {
    const record = await this.prisma.client.customerAttachment.findUnique({
      where: { id, customerId, deletedAt: null, customer: customerScope(context.actorId, context.workspaceId) },
      select: { storageKey: true, originalName: true, mimeType: true, sizeBytes: true },
    })
    if (!record) throw new NotFoundException()
    const stream = await this.storage.read(record.storageKey).catch((error: NodeJS.ErrnoException) => {
      if (error.code === 'ENOENT') throw new NotFoundException()
      throw error
    })
    return { record, stream }
  }

  async archive(context: WorkspaceContext, customerId: string, id: string) {
    await this.prisma.transaction(async (tx) => {
      const where = { id, customerId, deletedAt: null, customer: customerScope(context.actorId, context.workspaceId, archiveRoles) }
      const data = { deletedAt: new Date() }
      if (!(await tx.customerAttachment.updateMany({ where, data })).count) throw new NotFoundException()
      await recordAudit(tx, context, { action: 'SOFT_DELETE', entityType: 'attachment', entityId: id, customerId, before: null, after: data })
    })
  }
}
