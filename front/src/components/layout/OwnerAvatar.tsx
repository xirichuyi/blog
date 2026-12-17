import { lazy, Suspense, type ReactNode } from 'react'
import { useAdminAuth } from '@/providers/admin-auth'

// Only the signed-in owner gets the menu, so visitors are not sent its code.
const OwnerMenu = lazy(() => import('./OwnerMenu'))

/**
 * The home avatar doubles as the owner's sign-in: no extra button on the page.
 * Signed out it goes to Google; signed in it opens a small menu.
 */
export function OwnerAvatar({ children, onProfileSaved }: { children: ReactNode; onProfileSaved: () => void }) {
  const { loading, session, signIn } = useAdminAuth()

  const signInButton = (
    <button
      type="button"
      className="owner-avatar-trigger"
      onClick={signIn}
      disabled={loading}
      aria-label="登录以编辑"
      title="登录以编辑"
    >
      {children}
    </button>
  )

  if (!session) return signInButton

  return (
    // The avatar stays in place while the menu's code arrives.
    <Suspense fallback={<span className="owner-avatar-trigger is-signed-in">{children}</span>}>
      <OwnerMenu email={session.email} onProfileSaved={onProfileSaved}>{children}</OwnerMenu>
    </Suspense>
  )
}
