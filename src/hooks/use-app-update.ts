import { useEffect, useRef } from 'react'
import { RefreshCw } from 'lucide-react'
import { useTranslations } from 'use-intl'
import type { Uuid } from '@/domain/ids'
import { useAppUpdateStore } from '@/stores/app-update-store'
import { useToastStore } from '@/stores/toast-store'

/**
 * Says when a new version is ready. Leaving the toast alone is a fine answer:
 * the version is offered again later, and takes over by itself once every Nagi
 * tab has been closed. Mounted once, at the shell.
 */
export function useAppUpdate(): void {
  const t = useTranslations('appUpdate')
  const offers = useAppUpdateStore((state) => state.offers)
  const answered = useRef(0)
  const shown = useRef<Uuid | null>(null)

  useEffect(() => {
    if (offers === answered.current) return
    answered.current = offers
    const { show, dismiss } = useToastStore.getState()
    if (shown.current) dismiss(shown.current)
    shown.current = show({
      message: t('ready'),
      icon: RefreshCw,
      action: { label: t('reload'), run: () => useAppUpdateStore.getState().apply() },
    })
  }, [offers, t])
}
