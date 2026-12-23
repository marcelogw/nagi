import { useRef, useState } from 'react'
import { CircleAlert, Coins, Languages } from 'lucide-react'
import { useTranslations } from 'use-intl'
import { CURRENCIES } from '@/i18n/currencies'
import { useFormatters } from '@/i18n/formatters'
import { LOCALES, loadMessages, type Locale } from '@/i18n/locales'
import { useSettingsStore } from '@/stores/settings-store'
import { useToastStore } from '@/stores/toast-store'
import { SettingsGroup, SettingsSelectRow } from './SettingsGroup'

/** "Preferências": two settings that never decide each other. */
export function PreferencesGroup() {
  const t = useTranslations('settings.preferences')
  const format = useFormatters()
  const { locale, currency, setLocale, setCurrency } = useSettingsStore()
  const showToast = useToastStore((state) => state.show)
  const lastChosen = useRef(locale)
  // The row shows the choice while its messages download, so going back to the
  // language on screen is a choice too, and calls the switch off.
  const [pending, setPending] = useState<Locale | null>(null)

  // Stored only once its messages are here, so a choice made on this screen
  // never leaves the setting on a language the screen could not change to.
  async function changeLanguage(code: Locale) {
    lastChosen.current = code
    setPending(code)
    try {
      await loadMessages(code)
    } catch {
      if (lastChosen.current !== code) return
      setPending(null)
      showToast({
        icon: CircleAlert,
        message: t('languageFailed'),
        description: t('languageFailedHint'),
      })
      return
    }
    // A slower download must not land over a later choice.
    if (lastChosen.current !== code) return
    setPending(null)
    setLocale(code)
  }

  return (
    <SettingsGroup title={t('group')}>
      <SettingsSelectRow
        icon={Languages}
        title={t('language')}
        value={pending ?? locale}
        options={LOCALES.map(({ code, name }) => ({ value: code, label: name, lang: code }))}
        onChange={(code) => void changeLanguage(code as Locale)}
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
