import { Loader2 } from 'lucide-react'

export function PageLoading() {
  return (
    <div className="container flex items-center justify-center gap-2 py-24 text-muted-foreground">
      <Loader2 className="size-5 animate-spin" /> Loading…
    </div>
  )
}
