import { useCallback, useState } from 'react'
import manifest from '../../../extensions/fb-group-poster/manifest.json'

// The extension's source files, bundled as text so the zip always matches this build.
// Tests stay out of the zip.
const FILES = import.meta.glob(
  ['../../../extensions/fb-group-poster/*.{js,json,html,md}', '!../../../extensions/fb-group-poster/*.test.*'],
  { query: '?raw', import: 'default' },
)

export const EXTENSION_VERSION = manifest.version
export const EXTENSION_FOLDER = 'sps-fb-group-poster'

/** Builds the extension zip in the browser and saves it. */
export function useExtensionDownload() {
  const [status, setStatus] = useState('idle') // idle | building | done | error

  const download = useCallback(async () => {
    setStatus('building')
    try {
      const [{ default: JSZip }, { saveAs }] = await Promise.all([import('jszip'), import('file-saver')])
      const zip = new JSZip()
      const folder = zip.folder(EXTENSION_FOLDER)
      await Promise.all(Object.entries(FILES).map(async ([path, load]) => {
        folder.file(path.split('/').pop(), await load())
      }))
      const blob = await zip.generateAsync({ type: 'blob' })
      saveAs(blob, `${EXTENSION_FOLDER}-v${EXTENSION_VERSION}.zip`)
      setStatus('done')
    } catch (error) {
      console.error('สร้างไฟล์ Extension ไม่สำเร็จ', error)
      setStatus('error')
    }
  }, [])

  return { download, status }
}
