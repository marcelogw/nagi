import { Check, TriangleAlert } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { exportBackup } from '@/stores/backup'
import { useToastStore } from '@/stores/toast-store'

/**
 * Saves the backup file and says how it went. The function returned gives false
 * when the file would not import again, which the toast then says: whoever was
 * about to replace or delete the data stops there.
 */
export function useExportBackup(): () => boolean {
  const t = useTranslations('settings.backup')
  const showToast = useToastStore((state) => state.show)

  return () => {
    const { fileName, restorable } = exportBackup()
    showToast(
      restorable
        ? { message: t('exported'), description: fileName, icon: Check }
        : { message: t('exportFlawed'), description: t('exportFlawedHint'), icon: TriangleAlert },
    )
    return restorable
  }
}
