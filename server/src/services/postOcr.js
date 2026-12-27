import { hasContact } from './connections.js'
import { ensure } from './domain.js'
import { checkFile } from './verification.js'

export const IMAGE_OCR_STATUSES = new Set(['pending_ocr', 'clean', 'flagged', 'failed', 'rejected'])
export const ALLOWED_POST_IMAGE_MIMES = new Set(['image/jpeg', 'image/png'])
export const MAX_IMAGES_PER_POST = 4
export const MAX_OCR_SNIPPET_LENGTH = 200
const PENDING_OCR_SET = new Set(['pending_ocr', 'flagged', 'failed'])

export function validatePostImageBuffer(buffer) {
  const mime = checkFile(buffer)
  ensure(ALLOWED_POST_IMAGE_MIMES.has(mime), 400, 'Ảnh bài đăng chỉ hỗ trợ định dạng JPG hoặc PNG.')
  return mime
}

export async function runPostImageOcr(buffer, mime, adapter = null) {
  if (!adapter || typeof adapter.extractText !== 'function') {
    return {
      ocrStatus: 'pending_ocr',
      ocrTextSnippet: '',
      ocrError: '',
      checkedAt: null,
      engine: 'unconfigured',
    }
  }

  const engine = typeof adapter.name === 'string' && adapter.name.trim() ? adapter.name.trim() : 'custom'
  try {
    const raw = await adapter.extractText(buffer, mime)
    const extracted = String(raw ?? '').trim()
    if (extracted && hasContact(extracted)) {
      return {
        ocrStatus: 'flagged',
        ocrTextSnippet: extracted.slice(0, MAX_OCR_SNIPPET_LENGTH),
        ocrError: '',
        checkedAt: new Date(),
        engine,
      }
    }
    return {
      ocrStatus: 'clean',
      ocrTextSnippet: '',
      ocrError: '',
      checkedAt: new Date(),
      engine,
    }
  } catch (error) {
    return {
      ocrStatus: 'failed',
      ocrTextSnippet: '',
      ocrError: String(error?.message || 'Lỗi chạy OCR.').slice(0, 300),
      checkedAt: new Date(),
      engine,
    }
  }
}

export function countPendingImages(images = []) {
  if (!Array.isArray(images)) return 0
  return images.filter((img) => img && PENDING_OCR_SET.has(img.ocrStatus)).length
}
