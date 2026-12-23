import { Check } from 'lucide-react'
import { Select as SelectPrimitive } from 'radix-ui'

export type SelectMenuOption = {
  value: string
  label: string
  /** The label's own language, when it is not the app's. */
  lang?: string
}

/**
 * The open half of a Radix Select over a plain list: the menu, and the check on
 * what is selected (`components/forms/Select.prompt.md`). Whoever renders it
 * owns the `Select.Root` and draws the trigger, which is what differs.
 */
export function SelectMenu({ options }: { options: readonly SelectMenuOption[] }) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Content
        position="popper"
        sideOffset={8}
        align="end"
        // The item has taken the key by now. Without this, a dialog the choice
        // opens gets the rest of the same Enter on the button it focuses.
        onKeyDown={(event) => {
          if (event.key === 'Enter') event.preventDefault()
        }}
        className="z-50 max-h-80 min-w-(--radix-select-trigger-width) overflow-hidden rounded-md border border-border bg-surface shadow-lg state-open:animate-fade-in state-closed:animate-fade-out motion-reduce:state-open:animate-fade-in-fast motion-reduce:state-closed:animate-fade-out-fast"
      >
        <SelectPrimitive.Viewport className="p-1">
          {options.map(({ value, label, lang }) => (
            <SelectPrimitive.Item
              key={value}
              value={value}
              lang={lang}
              className="flex cursor-pointer items-center gap-2 rounded-sm px-2.5 py-2 text-body text-foreground outline-none transition-colors duration-fast ease-settle select-none data-highlighted:bg-surface-muted state-checked:bg-surface-muted motion-reduce:transition-none"
            >
              <SelectPrimitive.ItemText>{label}</SelectPrimitive.ItemText>
              <SelectPrimitive.ItemIndicator className="ml-auto">
                <Check aria-hidden className="size-icon-sm text-primary-text" />
              </SelectPrimitive.ItemIndicator>
            </SelectPrimitive.Item>
          ))}
        </SelectPrimitive.Viewport>
      </SelectPrimitive.Content>
    </SelectPrimitive.Portal>
  )
}
