const maxImageBytes = 512 * 1024
const maxImageDataLength = Math.ceil(maxImageBytes / 3) * 4 + 64

export function normalizeImage(input, label) {
  if (input !== undefined && input !== null && typeof input !== 'string') {
    return { error: `${label} must be a supported image file.` }
  }

  const image = typeof input === 'string' ? input.trim() : ''
  if (image.length > maxImageDataLength) {
    return { error: `${label}s must be 512 KB or smaller.`, status: 413 }
  }
  if (!image) return { image }

  let validHttpsUrl = false
  if (image.startsWith('https://')) {
    try {
      const imageUrl = new URL(image)
      validHttpsUrl = imageUrl.protocol === 'https:'
        && Boolean(imageUrl.hostname)
        && !imageUrl.username
        && !imageUrl.password
    } catch {
      validHttpsUrl = false
    }
  }
  if (validHttpsUrl) return { image }

  const match = image.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/)
  if (!match) {
    return { error: 'Choose a JPEG, PNG, or WebP image, or use a valid HTTPS image URL.' }
  }

  const [, mime, base64] = match
  const buffer = Buffer.from(base64, 'base64')
  if (buffer.length > maxImageBytes) {
    return { error: `${label}s must be 512 KB or smaller.`, status: 413 }
  }
  if (buffer.toString('base64') !== base64) {
    return { error: 'The selected image data is invalid.' }
  }
  const isJpeg = mime === 'image/jpeg'
    && buffer.length >= 3
    && buffer[0] === 255
    && buffer[1] === 216
    && buffer[2] === 255
  const isPng = mime === 'image/png'
    && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
  const isWebp = mime === 'image/webp'
    && buffer.length >= 12
    && buffer.toString('ascii', 0, 4) === 'RIFF'
    && buffer.toString('ascii', 8, 12) === 'WEBP'
  if (!isJpeg && !isPng && !isWebp) {
    return { error: 'The selected file does not match a supported image format.' }
  }
  return { image }
}
