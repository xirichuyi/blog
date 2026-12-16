import { useEffect } from 'react'
import { toast } from 'sonner'
import { Toaster } from '@/components/ui/sonner'

const SIGN_IN_ERRORS: Record<string, string> = {
  not_configured: '服务器还没有配置 Google 登录。',
  access_denied: 'Google 登录已取消。',
  invalid_state: '登录请求已过期，请重新开始。',
  token_exchange: 'Google 暂时无法完成授权，请稍后再试。',
  user_info: '无法读取 Google 账号信息，请稍后再试。',
  unverified_email: '该 Google 账号的邮箱尚未验证。',
  account_not_allowed: '这个 Google 账号没有编辑权限。',
  session_failed: '登录成功，但无法建立会话。',
}

/** Notifications for the owner's editing, loaded only once someone signs in or tries to. */
export default function OwnerToaster({ authError }: { authError: string | null }) {
  useEffect(() => {
    if (authError) toast.error(SIGN_IN_ERRORS[authError] ?? 'Google 登录失败，请重新尝试。')
  }, [authError])

  return <Toaster richColors closeButton mobileOffset={{ bottom: 'calc(5.5rem + env(safe-area-inset-bottom, 0px))' }} offset={{ bottom: '5.5rem' }} />
}
