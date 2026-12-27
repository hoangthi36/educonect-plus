import sharp from 'sharp'
import { copyFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createWorker } from 'tesseract.js'
import vie from '@tesseract.js-data/vie'
import eng from '@tesseract.js-data/eng'

let active = 0

async function recognize(buffer) {
  const langPath = await mkdtemp(join(tmpdir(), 'edu-ocr-'))
  let worker
  let timer
  try {
    for (const lang of [vie, eng]) {
      const file = lang.code + '.traineddata.gz'
      await copyFile(join(lang.langPath + '_best_int', file), join(langPath, file))
    }
    worker = await createWorker('vie+eng', 1, { langPath, cacheMethod: 'none', errorHandler: () => {} })
    const result = await Promise.race([
      worker.recognize(buffer),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('OCR timeout')), 20000)
      }),
    ])
    return result.data.text
  } finally {
    clearTimeout(timer)
    await worker?.terminate()
    await rm(langPath, { recursive: true, force: true })
  }
}

export const localOcr = {
  name: 'tesseract-vie-eng',
  async extractText(buffer) {
    if (active >= 2) throw new Error('OCR đang bận. Hãy thử lại.')
    active += 1
    try {
      const image = await sharp(buffer, { limitInputPixels: 24000000 }).rotate()
        .flatten({ background: '#fff' })
        .resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).png().toBuffer()
      return await recognize(image)
    } catch {
      throw new Error('Không đọc được ảnh. Cần kiểm duyệt thủ công.')
    } finally {
      active -= 1
    }
  },
}
