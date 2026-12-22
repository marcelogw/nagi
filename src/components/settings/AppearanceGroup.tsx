import { Monitor, Moon, Palette, Sun } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { SegmentedControl, type SegmentedOption } from '@/components/forms/SegmentedControl'
import type { Theme } from '@/lib/theme'
import { useSettingsStore } from '@/stores/settings-store'
import { SettingsGroup, SettingsRow } from './SettingsGroup'

/**
 * "Você" without the account: the theme, with the `system` choice the shell's
 * two-state toggle cannot offer.
 */
export function AppearanceGroup() {
  const t = useTranslations('settings.appearance')
  const theme = useSettingsStore((state) => state.theme)
  const setTheme = useSettingsStore((state) => state.setTheme)

  const options: SegmentedOption<Theme>[] = [
    { value: 'light', label: t('light'), icon: Sun },
    { value: 'dark', label: t('dark'), icon: Moon },
    { value: 'system', label: t('system'), icon: Monitor },
  ]

  return (
    <SettingsGroup title={t('group')}>
      <SettingsRow
        icon={Palette}
        title={t('theme')}
        action={
          <SegmentedControl
            options={options}
            value={theme}
            onChange={setTheme}
            label={t('theme')}
            data-testid="settings-theme"
          />
        }
      />
    </SettingsGroup>
  )
}
