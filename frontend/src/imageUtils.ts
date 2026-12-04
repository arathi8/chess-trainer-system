import i18n from './i18n'

const PHOTO_SIZE = 256

// Crops the image to a centred square and shrinks it to 256x256 JPEG, so the upload stays small
// whatever the original (a phone photo can be several MB).
export async function resizeToAvatar(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error(i18n.t('image.notAnImage'))

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(i18n.t('image.unreadable'))
  }

  try {
    const side = Math.min(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    canvas.width = PHOTO_SIZE
    canvas.height = PHOTO_SIZE
    const context = canvas.getContext('2d')
    if (!context) throw new Error(i18n.t('image.unprocessable'))

    // JPEG has no transparency: paint a background first.
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE)
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      PHOTO_SIZE,
      PHOTO_SIZE
    )

    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        blob => (blob ? resolve(blob) : reject(new Error(i18n.t('image.unprocessable')))),
        'image/jpeg',
        0.85
      )
    })
  } finally {
    bitmap.close()
  }
}
