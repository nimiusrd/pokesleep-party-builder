const chooseFile = '「スクショを選ぶ」からも取り込めます。'

export async function readClipboardScreenshot(): Promise<File> {
  if (typeof navigator.clipboard?.read !== 'function') {
    throw new Error('この環境では画像を貼り付けられません。「スクショを選ぶ」を使ってください。')
  }

  // iOS ではタップの直後に read() を呼び出す。テキストなど他の形式は取得しない。
  try {
    const items = await navigator.clipboard.read()
    const images = items.filter((item) => item.types.includes('image/png') || item.types.includes('image/jpeg'))
    if (images.length === 1) {
      const type = images[0].types.includes('image/png') ? 'image/png' : 'image/jpeg'
      const blob = await images[0].getType(type)
      if (blob.size) return new File([blob], type === 'image/png' ? 'スクショ.png' : 'スクショ.jpg', { type })
    }
  } catch {
    throw new Error(`貼り付けできませんでした。もう一度タップしてペーストを許可してください。${chooseFile}`)
  }
  throw new Error(`PNG または JPEG のスクショを1枚コピーしてから貼り付けてください。${chooseFile}`)
}

export async function takeSharedScreenshot(id: string): Promise<File> {
  if (id === 'invalid') {
    throw new Error('共有画像を読み取れませんでした。「スクショを選ぶ」から PNG または JPEG を1枚選んでください。')
  }
  const worker = navigator.serviceWorker?.controller
  const failed = new Error('共有画像を受け取れませんでした。「スクショを選ぶ」から取り込んでください。')
  if (!worker || !id || typeof MessageChannel === 'undefined') throw failed

  const { port1, port2 } = new MessageChannel()
  let timer: number | undefined
  try {
    return await new Promise<File>((resolve, reject) => {
      timer = window.setTimeout(() => reject(failed), 8000)
      port1.onmessage = ({ data }) => data instanceof File ? resolve(data) : reject(failed)
      port1.onmessageerror = () => reject(failed)
      worker.postMessage({ type: 'TAKE_SCREENSHOT', id }, [port2])
    })
  } catch {
    throw failed
  } finally {
    window.clearTimeout(timer)
    port1.close()
  }
}
