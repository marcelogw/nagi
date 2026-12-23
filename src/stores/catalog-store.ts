import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { immer } from 'zustand/middleware/immer'
import {
  assertCanCreateCategory,
  assertCanRetypeCategory,
  assertMutableCategory,
  DEFAULT_CATEGORIES,
  normalizeCategoryId,
  reorderCategories as reorderCategoriesDomain,
  requireCategory,
} from '@/domain/categories'
import {
  InvalidCardReassignmentError,
  reorderCards as reorderCardsDomain,
  requireCard,
} from '@/domain/creditCards'
import {
  SYSTEM_CATEGORY_IDS,
  type Category,
  type CardId,
  type CategoryId,
  type CategoryType,
  type CreditCard,
  type HexColor,
} from '@/domain/entities'
import { newId } from '@/domain/ids'
import type { Cents } from '@/domain/money'
import { indexedDbAdapter } from '@/persistence/db'
import { migrate } from '@/persistence/migrate'
import { CATALOG_MIGRATIONS } from '@/persistence/migrations'
import { createAdapterStorage } from '@/persistence/storage-adapter'
import { trackHydration } from './hydration'
import { useLedgerStore } from './ledger-store'
import { usePlanningStore } from './planning-store'
import { provideReferenceTargets } from './reference-targets'

export const CATALOG_STORAGE_KEY = 'nagi-catalog'

/** Bumped to 2 by EPIC-005: `Category.type`, and one system category per type. */
export const CATALOG_STORE_VERSION = 2

/** The persisted/exported shape — no actions. What `persistence/export.ts` and `import.ts` read and write. */
export type CatalogData = {
  categories: Category[]
  creditCards: CreditCard[]
}

export type CatalogState = CatalogData & {
  createCategory: (
    name: string,
    options: { type: CategoryType; color: HexColor; icon: string | null },
  ) => Category
  updateCategory: (
    id: CategoryId,
    changes: Partial<Pick<Category, 'type' | 'customLabel' | 'color' | 'icon'>>,
  ) => void
  deleteCategory: (id: CategoryId) => void
  reorderCategories: (orderedIds: CategoryId[]) => void

  createCard: (name: string, options: { color: HexColor; limit: Cents | null }) => CreditCard
  updateCard: (id: CardId, changes: Partial<Pick<CreditCard, 'name' | 'color' | 'limit'>>) => void
  /** `reassignToId` must name a different, existing card — deleting the last remaining card is a UI-level block, not a domain no-op. */
  deleteCard: (id: CardId, reassignToId: CardId) => void
  reorderCards: (orderedIds: CardId[]) => void
}

export const useCatalogStore = create<CatalogState>()(
  persist(
    immer<CatalogState>((set, get) => ({
      // DEFAULT_CATEGORIES already carries the three system categories invariant
      // 4 requires — a fresh store must satisfy it without splicing them in here.
      categories: [...DEFAULT_CATEGORIES],
      creditCards: [],

      createCategory: (name, options) => {
        const id = normalizeCategoryId(name)
        assertCanCreateCategory(get().categories, id)

        const category: Category = {
          id,
          type: options.type,
          customLabel: name,
          color: options.color,
          icon: options.icon,
          isSystem: false,
          order: get().categories.length,
        }

        set((state) => {
          state.categories.push(category)
        })

        return category
      },

      updateCategory: (id, changes) => {
        const category = requireCategory(get().categories, id)
        if (changes.customLabel !== undefined) assertMutableCategory(category)
        if (changes.type !== undefined) {
          assertCanRetypeCategory(category, changes.type, {
            ...useLedgerStore.getState(),
            installments: usePlanningStore.getState().installments,
          })
        }

        set((state) => {
          const target = state.categories.find((c) => c.id === id)
          if (target) Object.assign(target, changes)
        })
      },

      deleteCategory: (id) => {
        const category = requireCategory(get().categories, id)
        assertMutableCategory(category)

        const survivors = get().categories.filter((c) => c.id !== id)
        const remaining = reorderCategoriesDomain(
          survivors,
          survivors.map((c) => c.id),
        )

        set((state) => {
          state.categories = remaining
        })

        // The target is the system category of the *deleted* category's own
        // type: a global one would file every income under an expense category.
        // Installment plans hold an expense category too, so they move with it.
        const fallback = SYSTEM_CATEGORY_IDS[category.type]
        useLedgerStore.getState().reassignCategory(id, fallback)
        usePlanningStore.getState().reassignCategory(id, fallback)
      },

      reorderCategories: (orderedIds) => {
        const reordered = reorderCategoriesDomain(get().categories, orderedIds)
        set((state) => {
          state.categories = reordered
        })
      },

      createCard: (name, options) => {
        const card: CreditCard = {
          id: newId() as unknown as CardId,
          name,
          color: options.color,
          limit: options.limit,
          order: get().creditCards.length,
        }

        set((state) => {
          state.creditCards.push(card)
        })

        return card
      },

      updateCard: (id, changes) => {
        requireCard(get().creditCards, id)

        set((state) => {
          const target = state.creditCards.find((c) => c.id === id)
          if (target) Object.assign(target, changes)
        })
      },

      deleteCard: (id, reassignToId) => {
        requireCard(get().creditCards, id)
        requireCard(get().creditCards, reassignToId)
        if (id === reassignToId) {
          throw new InvalidCardReassignmentError(id)
        }

        const survivors = get().creditCards.filter((c) => c.id !== id)
        const remaining = reorderCardsDomain(
          survivors,
          survivors.map((c) => c.id),
        )

        set((state) => {
          state.creditCards = remaining
        })

        // Both halves: instalments live in planning, expenses and recurrence
        // templates in the ledger. Instalments were once the only holders of a
        // card id, and stopping there is now a dangling reference.
        const { installments, reassignCard } = usePlanningStore.getState()
        reassignCard(id, reassignToId)
        useLedgerStore.getState().reassignCard(id, reassignToId, installments)
      },

      reorderCards: (orderedIds) => {
        const reordered = reorderCardsDomain(get().creditCards, orderedIds)
        set((state) => {
          state.creditCards = reordered
        })
      },
    })),
    {
      name: CATALOG_STORAGE_KEY,
      storage: createAdapterStorage(indexedDbAdapter),
      onRehydrateStorage: trackHydration(CATALOG_STORAGE_KEY),
      version: CATALOG_STORE_VERSION,
      migrate: (persistedState, version) =>
        migrate({
          key: CATALOG_STORAGE_KEY,
          storedVersion: version,
          targetVersion: CATALOG_STORE_VERSION,
          state: persistedState as CatalogState,
          now: Date.now,
          adapter: indexedDbAdapter,
          migrations: CATALOG_MIGRATIONS,
        }),
    },
  ),
)

provideReferenceTargets('catalog', () => useCatalogStore.getState())
