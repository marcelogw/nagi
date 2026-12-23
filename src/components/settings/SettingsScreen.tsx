import { useTranslations } from 'use-intl'
import { AppearanceGroup } from './AppearanceGroup'
import { BackupGroup } from './BackupGroup'
import { DangerGroup } from './DangerGroup'
import { PreferencesGroup } from './PreferencesGroup'

/**
 * /settings — `ui-kit/perfil.card.html`, variant 1a: one reading column of
 * grouped rows, without the account and sync parts (`docs/decisions.md`, "The
 * settings screen is `perfil.card.html`, without account or sync"). A group is
 * added here when it is built, never as a placeholder.
 */
export function SettingsScreen() {
  const t = useTranslations('settings')

  return (
    <div className="flex flex-col gap-5" data-testid="settings-screen">
      <div className="flex flex-col gap-1">
        <h2 className="font-heading text-title font-extrabold tracking-tight text-foreground">
          {t('title')}
        </h2>
        <p className="text-body text-foreground-muted">{t('subtitle')}</p>
      </div>

      <div className="mx-auto flex w-full max-w-(--settings-width) flex-col gap-6">
        <AppearanceGroup />
        <PreferencesGroup />
        <BackupGroup />
        <DangerGroup />
      </div>
    </div>
  )
}
