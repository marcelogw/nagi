import { describe, expect, it } from 'vitest'
import { indexedDbAdapter } from './db'
import { migrate, MissingMigrationError, NewerDataError, type Migration } from './migrate'
import { CATALOG_MIGRATIONS, LEDGER_MIGRATIONS, PLANNING_MIGRATIONS } from './migrations'

describe('persistence/migrate', () => {
  // A single global registry keyed by version alone runs the catalogue's
  // `1 -> 2` over ledger state the moment both stores reach v2. Each store owns
  // its own map, and `migrations` is required so none can fall back to a shared
  // one by omission.
  it('each store has its own registry', () => {
    expect(CATALOG_MIGRATIONS).not.toBe(LEDGER_MIGRATIONS)
    expect(LEDGER_MIGRATIONS).not.toBe(PLANNING_MIGRATIONS)
    expect(Object.keys(PLANNING_MIGRATIONS)).toEqual(['1'])
  })

  it('MissingMigrationError has correct name and version properties', () => {
    const error = new MissingMigrationError(2)
    expect(error).toBeInstanceOf(Error)
    expect(error.name).toBe('MissingMigrationError')
    expect(error.version).toBe(2)
    expect(error.message).toContain('2')
  })

  it('returns state unchanged without writing backup when storedVersion === targetVersion', async () => {
    const initialState = { version: 1, theme: 'dark' }
    const clock = () => 1000

    const result = await migrate({
      key: 'test-store',
      storedVersion: 1,
      targetVersion: 1,
      state: initialState,
      now: clock,
      adapter: indexedDbAdapter,
      migrations: {},
    })

    expect(result).toBe(initialState)
    expect(await indexedDbAdapter.listBackups('test-store')).toEqual([])
  })

  it('throws MissingMigrationError if a migration step in the chain is missing', async () => {
    const initialState = { val: 'a' }
    const clock = () => 1000

    await expect(
      migrate({
        key: 'test-missing',
        storedVersion: 1,
        targetVersion: 3,
        state: initialState,
        now: clock,
        adapter: indexedDbAdapter,
        migrations: {},
      }),
    ).rejects.toThrow(MissingMigrationError)

    try {
      await migrate({
        key: 'test-missing',
        storedVersion: 1,
        targetVersion: 3,
        state: initialState,
        now: clock,
        adapter: indexedDbAdapter,
        migrations: {},
      })
    } catch (err) {
      expect(err).toBeInstanceOf(MissingMigrationError)
      expect((err as MissingMigrationError).version).toBe(1)
    }
  })

  it('refuses data from a newer version, and writes nothing', async () => {
    await expect(
      migrate({
        key: 'test-newer',
        storedVersion: 4,
        targetVersion: 3,
        state: { val: 'a' },
        now: () => 1000,
        adapter: indexedDbAdapter,
        migrations: {},
      }),
    ).rejects.toThrow(NewerDataError)
    expect(await indexedDbAdapter.listBackups('test-newer')).toEqual([])
  })

  it('executes migration chain, backs up pre-migration state, prunes backups, and does not mutate input state', async () => {
    const inputState = Object.freeze({ count: 10, items: ['a', 'b'] })
    const snapshotBefore = structuredClone(inputState)

    let nowCallCount = 0
    const clock = () => 1000 + ++nowCallCount * 100

    const v1ToV2: Migration<
      { count: number; items: string[] },
      { count: number; items: string[]; version: number }
    > = (state) => {
      // Pure migration returning a new object
      return {
        ...state,
        version: 2,
        count: state.count * 2,
      }
    }

    const v2ToV3: Migration<
      { count: number; items: string[]; version: number },
      { count: number; items: string[]; version: number; extra: boolean }
    > = (state) => {
      return {
        ...state,
        version: 3,
        extra: true,
      }
    }

    const syntheticMigrations: Record<number, Migration<unknown, unknown>> = {
      1: v1ToV2 as Migration<unknown, unknown>,
      2: v2ToV3 as Migration<unknown, unknown>,
    }

    const result = await migrate({
      key: 'test-chain',
      storedVersion: 1,
      targetVersion: 3,
      state: inputState,
      now: clock,
      adapter: indexedDbAdapter,
      migrations: syntheticMigrations,
    })

    // Input state purity check
    expect(inputState).toEqual(snapshotBefore)

    // Result correctness check
    expect(result).toEqual({
      count: 20,
      items: ['a', 'b'],
      version: 3,
      extra: true,
    })

    // Pre-migration backup check
    const backups = await indexedDbAdapter.listBackups('test-chain')
    expect(backups.length).toBe(1)
    expect(backups[0]).toBe('test-chain__backup__1100')
  })

  it('prunes backups keeping only the 3 most recent backups across multiple migrations', async () => {
    const syntheticMigrations: Record<number, Migration<unknown, unknown>> = {
      1: (s) => s,
    }

    for (let i = 0; i < 5; i++) {
      await migrate({
        key: 'test-prune-chain',
        storedVersion: 1,
        targetVersion: 2,
        state: { run: i },
        now: () => 1000 + i * 10,
        adapter: indexedDbAdapter,
        migrations: syntheticMigrations,
      })
    }

    const backups = await indexedDbAdapter.listBackups('test-prune-chain')
    expect(backups.length).toBe(3)
    expect(backups).toEqual([
      'test-prune-chain__backup__1040',
      'test-prune-chain__backup__1030',
      'test-prune-chain__backup__1020',
    ])
  })
})
