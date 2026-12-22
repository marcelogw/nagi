import { Coins, Languages } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { CURRENCIES } from '@/i18n/currencies'
import { useFormatters } from '@/i18n/formatters'
import { LOCALES, type Locale } from '@/i18n/locales'
import { useSettingsStore } from '@/stores/settings-store'
import { SettingsGroup, SettingsSelectRow } from './SettingsGroup'

/** "Preferências": two settings that never decide each other. */
export function PreferencesGroup() {
  const t = useTranslations('settings.preferences')
  const format = useFormatters()
  const { locale, currency, setLocale, setCurrency } = useSettingsStore()

  return (
    <SettingsGroup title={t('group')}>
      <SettingsSelectRow
        icon={Languages}
        title={t('language')}
        value={locale}
        options={LOCALES.map(({ code, name }) => ({ value: code, label: name, lang: code }))}
        onChange={(code) => setLocale(code as Locale)}
        testId="settings-language"
      />
      <SettingsSelectRow
        icon={Coins}
        title={t('currency')}
        value={currency}
        options={CURRENCIES.map((code) => ({ value: code, label: format.currencyName(code) }))}
        onChange={setCurrency}
        testId="settings-currency"
      />
    </SettingsGroup>
  )
}
