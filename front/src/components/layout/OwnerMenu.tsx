import { lazy, Suspense, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { LogOut, Pencil, PenLine, UserRound } from 'lucide-react'
import { useAdminAuth } from '@/providers/admin-auth'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

const AboutEditDialog = lazy(() => import('@/components/owner/AboutEditDialog'))

/** The signed-in owner's menu on the home avatar: write, edit the profile, sign out. */
export default function OwnerMenu({ email, children, onProfileSaved }: { email: string; children: ReactNode; onProfileSaved: () => void }) {
  const { signOut } = useAdminAuth()
  const navigate = useNavigate()
  const [profileOpen, setProfileOpen] = useState(false)

  return (
    <>
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <button type="button" className="owner-avatar-trigger is-signed-in" aria-label={`编辑模式：${email}`} title="编辑模式">
          {children}
          {/* Signed in means "you can edit here": a pencil, not an online dot. */}
          <span className="owner-avatar-badge" aria-hidden="true"><Pencil /></span>
        </button>
      </DropdownMenuTrigger>
      {/* Opens beside the avatar, over empty space, so the name and bio stay visible. */}
      <DropdownMenuContent side="right" align="start" sideOffset={22} className="w-48">
        <DropdownMenuItem onSelect={() => navigate('/article/new')}>
          <PenLine /> 写新文章
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setProfileOpen(true)}>
          <UserRound /> 编辑个人资料
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="truncate py-1 text-xs font-normal text-muted-foreground" title={email}>{email}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOut /> 退出登录
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {profileOpen && (
      <Suspense fallback={null}>
        <AboutEditDialog open={profileOpen} onOpenChange={setProfileOpen} onSaved={onProfileSaved} />
      </Suspense>
    )}
    </>
  )
}
