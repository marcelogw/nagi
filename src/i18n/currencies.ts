/**
 * The currencies offered, as ISO 4217 codes, in the order the picker lists them.
 *
 * All three have two decimals, which is what `Cents` holds. One without them
 * (JPY) or with three (KWD) needs that looked at before it joins the list.
 */
export const CURRENCIES = ['BRL', 'USD', 'EUR'] as const
