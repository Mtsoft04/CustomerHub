import { Injectable } from '@nestjs/common'
import { mkdir, open, unlink } from 'node:fs/promises'
import { isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Readable } from 'node:stream'
import { isUUID } from 'class-validator'

export function uploadLimit() {
  const bytes = Number(process.env.CUSTOMER_UPLOAD_MAX_BYTES ?? 20 * 1024 * 1024)
  if (!Number.isSafeInteger(bytes) || bytes < 1 || bytes > 100 * 1024 * 1024) {
    throw new Error('CUSTOMER_UPLOAD_MAX_BYTES must be between 1 and 104857600')
  }
  return bytes
}

export abstract class CustomerFileStorage {
  abstract write(key: string, bytes: Buffer): Promise<void>
  abstract read(key: string): Promise<Readable>
  abstract remove(key: string): Promise<void>
}

@Injectable()
export class PrivateLocalFileStorage extends CustomerFileStorage {
  private readonly root = resolve(process.env.CUSTOMER_UPLOAD_DIRECTORY ??
    fileURLToPath(new URL('../../../.storage/customer-files/', import.meta.url)))

  private path(key: string) {
    if (!isUUID(key, '4')) throw new Error('Invalid storage key')
    const webRoot = fileURLToPath(new URL('../../../../web/', import.meta.url))
    const fromWebRoot = relative(webRoot, this.root)
    if (fromWebRoot === '' || (!fromWebRoot.startsWith('..') && !isAbsolute(fromWebRoot))) {
      throw new Error('Customer upload storage must be outside the frontend')
    }
    return resolve(this.root, key)
  }

  async write(key: string, bytes: Buffer) {
    const target = this.path(key)
    await mkdir(this.root, { recursive: true, mode: 0o700 })
    const file = await open(target, 'wx', 0o600)
    try {
      await file.writeFile(bytes)
      await file.close()
    } catch (error) {
      await file.close().catch(() => {})
      await unlink(target).catch(() => {})
      throw error
    }
  }

  async read(key: string): Promise<Readable> {
    const file = await open(this.path(key), 'r')
    return file.createReadStream()
  }

  async remove(key: string) {
    await unlink(this.path(key))
  }
}
