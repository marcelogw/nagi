import { beforeEach, describe, expect, it } from 'vitest'
import type { IsoDate } from '@/domain/date'
import type { Month } from '@/domain/month'
import { render, screen } from '@/test/render'
import { useSettingsStore } from '@/stores/settings-store'
import { useFormatters } from './formatters'

// `<output>` carries the status role, so these read like any other component
// test: query by role, never by class or test id.

function Currency({ cents }: { cents: number }) {
  const format = useFormatters()

  return <output>{format.currency(cents)}</output>
}

function CurrencyParts({ cents, signed }: { cents: number; signed?: boolean }) {
  const format = useFormatters()
  const { main, fraction, trailing } = format.currencyParts(cents, { signed })

  return <output>{`${main} | ${fraction} | ${trailing}`}</output>
}

function MonthName({ month }: { month: Month }) {
  const format = useFormatters()

  return <output>{format.month(month)}</output>
}

function Day({ date }: { date: IsoDate }) {
  const format = useFormatters()

  return (
    <output>{`${format.date(date)} | ${format.dateFull(date)} | ${format.weekdayShort(date)} | ${format.weekdayLong(date)}`}</output>
  )
}

function CurrencyName({ code }: { code: string }) {
  const format = useFormatters()

  return <output>{format.currencyName(code)}</output>
}

const formatted = () => screen.getByRole('status')

describe('format.currency', () => {
  beforeEach(() => {
    useSettingsStore.setState({ currency: 'BRL' })
  })

  it('reads its input as integer cents', () => {
    render(<Currency cents={123_456} />, { locale: 'pt-BR' })

    expect(formatted()).toHaveTextContent('R$ 1.234,56')
  })

  it('groups and places the symbol the way the locale does', () => {
    render(<Currency cents={123_456} />)

    expect(formatted()).toHaveTextContent('R$1,234.56')
  })

  it('takes the currency from the setting, not from the language', () => {
    // The conflict this card exists to settle: reading the app in English does
    // not mean being paid in dollars, and choosing dollars does not translate
    // the app. The two settings move independently.
    useSettingsStore.setState({ currency: 'USD' })
    render(<Currency cents={123_456} />, { locale: 'pt-BR' })

    expect(formatted()).toHaveTextContent('US$ 1.234,56')
  })
})

describe('format.currencyParts', () => {
  beforeEach(() => {
    useSettingsStore.setState({ currency: 'BRL' })
  })

  it('splits the amount where the locale puts its decimal separator', () => {
    render(<CurrencyParts cents={123_456} />, { locale: 'pt-BR' })

    // The separator travels with the cents: `MoneyText` sets that half quieter,
    // and a `main` ending in a lone comma would read as a typo.
    expect(formatted()).toHaveTextContent('R$ 1.234 | ,56 |')
  })

  it('splits at the same place when the locale moves the separator', () => {
    render(<CurrencyParts cents={123_456} />)

    expect(formatted()).toHaveTextContent('R$1,234 | .56 |')
  })

  it('shows the sign of a positive amount only when asked', () => {
    render(<CurrencyParts cents={123_456} signed />)

    expect(formatted()).toHaveTextContent('+R$1,234 | .56 |')
  })

  it('keeps a symbol the locale writes after the number out of the cents', () => {
    useSettingsStore.setState({ currency: 'EUR' })
    // No registered locale writes the symbol last yet; German does.
    render(<CurrencyParts cents={123_456} />, { locale: 'de' as 'en' })

    expect(formatted()).toHaveTextContent('1.234 | ,56 | €')
  })

  it('returns the whole amount as main for a currency with no cents', () => {
    useSettingsStore.setState({ currency: 'JPY' })
    render(<CurrencyParts cents={123_400} />)

    expect(formatted()).toHaveTextContent('¥1,234 | |')
  })
})

describe('format.amountCompact', () => {
  function Compact({ cents }: { cents: number }) {
    return <output>{useFormatters().amountCompact(cents)}</output>
  }

  it.each([
    [250_000, '2.5K', '2,5 mil'],
    [125_000, '1.25K', '1,25 mil'],
    [0, '0', '0'],
    [-200_000, '-2K', '-2 mil'],
    [120_000_000, '1.2M', '1,2 mi'],
  ])('writes %i cents short, without the symbol', (cents, en, pt) => {
    const { unmount } = render(<Compact cents={cents} />)
    expect(formatted()).toHaveTextContent(en)
    unmount()
    render(<Compact cents={cents} />, { locale: 'pt-BR' })
    expect(formatted()).toHaveTextContent(pt)
  })
})

describe('format.percentChange and format.currencyWholeChange', () => {
  function Change({ whole, cents }: { whole: number; cents: number }) {
    const format = useFormatters()
    return (
      <output>{`${format.percentChange(whole)} | ${format.currencyWholeChange(cents)}`}</output>
    )
  }

  it.each([
    [12, 50_000, '+12% | +R$500', '+12% | +R$ 500'],
    [-8, -123_456, '-8% | -R$1,235', '-8% | -R$ 1.235'],
    [0, -49, '0% | R$0', '0% | R$ 0'],
  ])('signs a change of %i%% and %i cents, but not a zero', (whole, cents, en, pt) => {
    useSettingsStore.setState({ currency: 'BRL' })
    const { unmount } = render(<Change whole={whole} cents={cents} />)
    expect(formatted()).toHaveTextContent(en)
    unmount()
    render(<Change whole={whole} cents={cents} />, { locale: 'pt-BR' })
    expect(formatted()).toHaveTextContent(pt)
  })
})

describe('format.month', () => {
  it('names the month the string actually denotes', () => {
    // The regression guard, and it only bites because the suite runs in São
    // Paulo: constructing the Date from the month string parses as UTC
    // midnight, which is 21:00 on 30 June here, so a naive implementation
    // prints June. Going through `monthToDate` prints July.
    render(<MonthName month={'2026-07' as Month} />)

    expect(formatted()).toHaveTextContent('July 2026')
  })

  it('translates the month name', () => {
    render(<MonthName month={'2026-07' as Month} />, { locale: 'pt-BR' })

    expect(formatted()).toHaveTextContent('julho de 2026')
  })
})

describe('format.monthRange', () => {
  function Range({ first, last }: { first: string; last: string }) {
    const format = useFormatters()
    return <output>{format.monthRange(first as Month, last as Month)}</output>
  }

  it.each([
    ['pt-BR', '2026-02', '2026-07', 'fev–jul 2026'],
    ['en', '2026-02', '2026-07', 'Feb–Jul 2026'],
    ['en', '2025-08', '2026-07', 'Aug 2025–Jul 2026'],
    ['en', '2026-07', '2026-07', 'Jul 2026'],
  ] as const)('in %s, %s to %s reads %s', (locale, first, last, text) => {
    render(<Range first={first} last={last} />, { locale })

    expect(formatted().textContent).toBe(text)
  })
})

describe('format.monthShort / monthName', () => {
  function Short({ month }: { month: Month }) {
    const format = useFormatters()
    return <output>{`${format.monthShort(month)} | ${format.monthName(month)}`}</output>
  }

  it('abbreviates the month beside its year, without the joining word or the dot', () => {
    render(<Short month={'2026-12' as Month} />, { locale: 'pt-BR' })

    expect(formatted()).toHaveTextContent('dez 2026 | dezembro')
  })

  it('abbreviates the month alone, without the dot', () => {
    function Abbr() {
      const format = useFormatters()
      return <output>{format.monthAbbr('2026-12' as Month)}</output>
    }
    render(<Abbr />, { locale: 'pt-BR' })

    expect(formatted()).toHaveTextContent(/^dez$/)
  })

  it('capitalises the month name where a label opens with it', () => {
    function Start() {
      const format = useFormatters()
      return <output>{format.monthName('2026-12' as Month, { sentenceStart: true })}</output>
    }
    render(<Start />, { locale: 'pt-BR' })

    expect(formatted()).toHaveTextContent('Dezembro')
  })

  it('names the month the string denotes, in English', () => {
    render(<Short month={'2026-07' as Month} />)

    expect(formatted()).toHaveTextContent('Jul 2026 | July')
  })
})

describe('format.date / dateFull / weekdayShort / weekdayLong', () => {
  it('names the day the string actually denotes, in the reader locale', () => {
    // 1 July: a UTC parse would print 30 June in São Paulo.
    render(<Day date={'2026-07-01' as IsoDate} />)

    expect(formatted()).toHaveTextContent(
      'Jul 01, 2026 | Wednesday, July 1, 2026 | Wed | Wednesday',
    )
  })

  it('translates, and drops the abbreviation dot from the weekday', () => {
    render(<Day date={'2026-07-01' as IsoDate} />, { locale: 'pt-BR' })

    expect(formatted()).toHaveTextContent(
      '01 de jul. de 2026 | quarta-feira, 1 de julho de 2026 | qua | quarta-feira',
    )
  })
})

describe('format.dayShort', () => {
  function DayShort({ date }: { date: IsoDate }) {
    const format = useFormatters()
    return <output>{format.dayShort(date)}</output>
  }

  it('gives the day and the abbreviated month, as a row’s meta line draws it', () => {
    render(<DayShort date={'2026-12-05' as IsoDate} />, { locale: 'pt-BR' })

    expect(formatted()).toHaveTextContent(/^05 dez$/)
  })

  it('keeps the locale’s order, in English', () => {
    render(<DayShort date={'2026-07-01' as IsoDate} />)

    expect(formatted()).toHaveTextContent(/^Jul 01$/)
  })
})

describe('the module surface', () => {
  it('exports nothing that formats outside a bound context', async () => {
    // A `formatCurrency(value, locale = 'pt-BR')` is what made the predecessor
    // render Brazilian currency to every user in every language. The defence is
    // that no such export exists — one hook, reachable only under the provider.
    expect(Object.keys(await import('./formatters'))).toEqual(['useFormatters'])
  })
})

describe('format.currencyName', () => {
  it('names any currency in the app language, whatever the current one is', () => {
    useSettingsStore.setState({ currency: 'BRL' })
    render(<CurrencyName code="USD" />)
    expect(formatted()).toHaveTextContent('US Dollar — $ (USD)')
  })

  it('opens with a capital where the language writes currencies in lower case', () => {
    render(<CurrencyName code="USD" />, { locale: 'pt-BR' })
    expect(formatted()).toHaveTextContent('Dólar americano — US$ (USD)')
  })
})
