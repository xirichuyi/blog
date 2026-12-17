// Dragging an image file onto the page and dropping it on the cover.
import { useEffect, useState } from 'react'

function draggingImage(dataTransfer: DataTransfer | null): boolean {
  return Array.from(dataTransfer?.items ?? []).some((item) => item.kind === 'file' && item.type.startsWith('image/'))
}

/**
 * Whether an image file is being dragged over the page. While it is, a
 * dropped image that misses every target is caught, so the browser does not
 * navigate away to the file and lose the edit.
 */
export function usePageImageDrag(): boolean {
  const [active, setActive] = useState(false)
  useEffect(() => {
    let depth = 0
    const enter = (event: DragEvent) => {
      if (!draggingImage(event.dataTransfer)) return
      depth += 1
      setActive(true)
    }
    const leave = () => {
      depth = Math.max(0, depth - 1)
      if (depth === 0) setActive(false)
    }
    const over = (event: DragEvent) => {
      if (draggingImage(event.dataTransfer)) event.preventDefault()
    }
    const end = (event: DragEvent) => {
      if (event.type === 'drop' && draggingImage(event.dataTransfer)) event.preventDefault()
      depth = 0
      setActive(false)
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragleave', leave)
    window.addEventListener('dragover', over)
    window.addEventListener('drop', end)
    window.addEventListener('dragend', end)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', end)
      window.removeEventListener('dragend', end)
    }
  }, [])
  return active
}

/** Drop handlers that hand the first dropped image to `onImage`. */
export function coverDropProps(onImage: (file: File) => void, setOver: (over: boolean) => void) {
  return {
    onDragOver: (event: React.DragEvent) => {
      if (!draggingImage(event.dataTransfer)) return
      event.preventDefault()
      event.dataTransfer.dropEffect = 'copy'
      setOver(true)
    },
    onDragLeave: (event: React.DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false)
    },
    onDrop: (event: React.DragEvent) => {
      const file = Array.from(event.dataTransfer.files).find((item) => item.type.startsWith('image/'))
      setOver(false)
      if (!file) return
      event.preventDefault()
      onImage(file)
    },
  }
}
