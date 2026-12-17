import { useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { m, useMotionValue, useReducedMotion, useSpring, useTransform, type MotionValue } from 'framer-motion'
import { Home, FileText, Wrench, Moon, Sun, BookOpen, Search, type LucideIcon } from 'lucide-react'
import { useTheme } from '@/providers/theme'
import { useSiteUI } from '@/providers/site-ui'
import { cn } from '@/lib/utils'

const NAV: { to: string; label: string; icon: LucideIcon }[] = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/articles', label: 'Articles', icon: FileText },
  { to: '/books', label: 'Books', icon: BookOpen },
  { to: '/projects', label: 'Projects', icon: Wrench },
]

const BASE = 36
const MAX = 48
const RANGE = 120 // px proximity falloff

function DockItem({
  mouseX,
  icon: Icon,
  label,
  showTooltip = true,
  active,
  onClick,
}: {
  mouseX: MotionValue<number>
  icon: LucideIcon
  label: string
  showTooltip?: boolean
  active?: boolean
  onClick: () => void
}) {
  const ref = useRef<HTMLButtonElement>(null)

  const distance = useTransform(mouseX, (val) => {
    const b = ref.current?.getBoundingClientRect() ?? { x: 0, width: BASE }
    return val - b.x - b.width / 2
  })
  const widthTarget = useTransform(distance, [-RANGE, 0, RANGE], [BASE, MAX, BASE])
  const width = useSpring(widthTarget, { mass: 0.1, stiffness: 170, damping: 14 })
  // Icon scales from the bottom — the bar's height stays fixed; magnified
  // icons rise above the bar and push neighbours apart horizontally.
  const scale = useTransform(width, [BASE, MAX], [1, MAX / BASE])

  return (
    <m.button
      ref={ref}
      type="button"
      style={{ width, height: BASE }}
      onClick={onClick}
      aria-label={label}
      aria-current={active ? 'page' : undefined}
      className="group/item relative flex shrink-0 items-end justify-center focus-visible:outline-none"
    >
      {/* tooltip */}
      {showTooltip && <span className="pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground opacity-0 shadow-md transition-opacity group-hover/item:opacity-100 group-focus-visible/item:opacity-100">
        {label}
      </span>}
      {/* icon tile — fixed box, scaled via transform from the bottom */}
      <m.span
        style={{ width: BASE, height: BASE, scale, transformOrigin: 'bottom center' }}
        className={cn(
          'grid place-items-center rounded-full border border-border/70 transition-colors group-focus-visible/item:ring-2 group-focus-visible/item:ring-foreground/20 group-focus-visible/item:ring-offset-2 group-focus-visible/item:ring-offset-background [&>svg]:size-[40%]',
          active
            ? 'bg-accent text-accent-foreground'
            : 'bg-background/70 text-muted-foreground group-hover/item:bg-accent group-hover/item:text-accent-foreground'
        )}
      >
        <Icon />
      </m.span>
      {/* active dot */}
      <span
        className={cn(
          'absolute -bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-foreground transition-opacity',
          active ? 'opacity-100' : 'opacity-0'
        )}
      />
    </m.button>
  )
}

export function Dock() {
  const navigate = useNavigate()
  const location = useLocation()
  const { theme, toggle } = useTheme()
  const { setSearchOpen } = useSiteUI()
  const reduceMotion = useReducedMotion()
  const mouseX = useMotionValue(Infinity)

  const isActive = (to: string) => (to === '/' ? location.pathname === '/' : location.pathname.startsWith(to))

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <m.div
        data-dock-bar
        onMouseMove={(event) => !reduceMotion && mouseX.set(event.clientX)}
        onMouseLeave={() => mouseX.set(Infinity)}
        className="pointer-events-auto flex items-end gap-1.5 rounded-[1.4rem] border border-border/80 bg-background/72 px-2.5 pb-1.5 pt-1 shadow-[0_12px_40px_hsl(var(--foreground)/0.08)] backdrop-blur-2xl"
      >
        {NAV.map((n) => (
          <DockItem key={n.to} mouseX={mouseX} icon={n.icon} label={n.label} active={isActive(n.to)} onClick={() => navigate(n.to)} />
        ))}

        <span className="mx-1 mb-2 w-px self-stretch bg-border" />

        {/* Phones have no ⌘K: search sits in the Dock there. */}
        <span className="contents md:hidden">
          <DockItem mouseX={mouseX} icon={Search} showTooltip={false} label="搜索" onClick={() => setSearchOpen(true)} />
        </span>

        <DockItem
          mouseX={mouseX}
          icon={theme === 'dark' ? Sun : Moon}
          showTooltip={false}
          label={theme === 'dark' ? '切换为浅色' : '切换为深色'}
          onClick={toggle}
        />
      </m.div>
    </div>
  )
}
