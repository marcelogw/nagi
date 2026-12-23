import { Check, TriangleAlert } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { exportBackup } from '@/stores/backup'
import { useToastStore } from '@/stores/toast-store'

/**
 * Saves the backup file and says how it went. The function returned gives false
 * when the file would not import again, which the toast then says: an import
 * stops there, and a deletion asks for its confirmation again.
 *
 * `flawedToast: false` is for a dialog that shows the problem itself.
 */
export function useExportBackup({
  flawedToast = true,
}: { flawedToast?: boolean } = {}): () => boolean {
  const t = useTranslations('settings.backup')
  const showToast = useToastStore((state) => state.show)

  return () => {
    const { fileName, restorable } = exportBackup()
    if (!restorable && !flawedToast) return false
    showToast(
      restorable
        ? { message: t('exported'), description: fileName, icon: Check }
        : { message: t('exportFlawed'), description: t('exportFlawedHint'), icon: TriangleAlert },
    )
    return restorable
  }
}
