import type { LucideIcon } from 'lucide-react'
import { useMemo } from 'react'
import { categoryLabel, useDefaultCategoryLabels } from './categoryLabels'
import type { CategoryId } from '@/domain/entities'
import { resolveIcon } from '@/lib/resolve-icon'
import { useCatalogStore } from '@/stores/catalog-store'

/**
 * How a category reads on screen: its label and, when it has them, its icon
 * and its colour — a system category has none of its own, it is neutral.
 */
type CategoryDisplay = (id: CategoryId) => {
  label: string
  Icon: LucideIcon | undefined
  color: string | undefined
}

/** Looks a category up in the catalogue; an id that is not in it reads as itself. */
export function useCategoryDisplay(): CategoryDisplay {
  const categories = useCatalogStore((state) => state.categories)
  const defaults = useDefaultCategoryLabels()
  const byId = useMemo(
    () => new Map(categories.map((category) => [category.id, category])),
    [categories],
  )
  return (id) => {
    const category = byId.get(id)
    return {
      label: category ? categoryLabel(category, defaults) : id,
      Icon: category?.icon ? resolveIcon(category.icon) : undefined,
      color: category && !category.isSystem ? category.color : undefined,
    }
  }
}
