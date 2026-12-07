import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  createPanelSlot,
  mergeSlotsIntoProviderOrder,
  normalizeMultiPanelSlots,
  preserveForeignCustomSlots,
  resolveInitialPanelSlots,
  syncSlotsWithSettingsChange,
} from '../modules/panel-slots.js';
import { exportSettings, importSettings, resetSettings } from '../modules/settings.js';

describe('panel-slots SSOT helpers', () => {
  it('creates compact slots and omits accountIndex unless Gemini has an explicit /u/<n> index', () => {
    expect(createPanelSlot('chatgpt')).toEqual({ providerId: 'chatgpt' });
    expect(createPanelSlot('chatgpt', 2)).toEqual({ providerId: 'chatgpt' });
    expect(createPanelSlot('gemini', null)).toEqual({ providerId: 'gemini' });
    expect(createPanelSlot('gemini', undefined)).toEqual({ providerId: 'gemini' });
    expect(createPanelSlot('gemini', 0)).toEqual({ providerId: 'gemini', accountIndex: 0 });
    expect(createPanelSlot('gemini', 9)).toEqual({ providerId: 'gemini', accountIndex: 9 });
    expect(createPanelSlot('gemini', 10)).toEqual({ providerId: 'gemini' });
  });

  it('normalizes raw multiPanelSlots, preserves duplicate Gemini slots, and caps at maxSlots', () => {
    const normalized = normalizeMultiPanelSlots(
      [
        { providerId: 'gemini', accountIndex: 0 },
        { providerId: 'chatgpt', accountIndex: 3 },
        { providerId: 'gemini', accountIndex: 7 },
        { providerId: '' },
        null,
        { providerId: 'claude' },
      ],
      { maxSlots: 3 }
    );
    expect(normalized).toEqual([
      { providerId: 'gemini', accountIndex: 0 },
      { providerId: 'chatgpt' },
      { providerId: 'gemini', accountIndex: 7 },
    ]);
    expect(normalizeMultiPanelSlots(null)).toBeNull();
    expect(normalizeMultiPanelSlots('invalid')).toBeNull();
  });

  it('preserves foreign custom slots at their relative positions across local updates', () => {
    const known = new Set(['chatgpt', 'claude', 'gemini']);
    const previous = [
      { providerId: 'custom-aaaaaaaaaa' },
      { providerId: 'chatgpt' },
      { providerId: 'custom-bbbbbbbbbb' },
      { providerId: 'gemini', accountIndex: 1 },
      { providerId: 'custom-cccccccccc' },
    ];
    const next = [
      { providerId: 'gemini', accountIndex: 1 },
      { providerId: 'chatgpt' },
    ];
    expect(preserveForeignCustomSlots(next, previous, (id) => known.has(id))).toEqual([
      { providerId: 'custom-aaaaaaaaaa' },
      { providerId: 'gemini', accountIndex: 1 },
      { providerId: 'custom-bbbbbbbbbb' },
      { providerId: 'chatgpt' },
      { providerId: 'custom-cccccccccc' },
    ]);
  });

  it('stably merges reordered open slots into providerOrder without dropping disabled/unopened/foreign entries', () => {
    const existingOrder = [
      'chatgpt',
      'custom-ffffffff99',
      'claude',
      'gemini',
      'deepseek',
      'grok',
    ];
    // User has ChatGPT, Gemini, Grok open (Claude, DeepSeek, foreign are unopened/disabled)
    // and reorders them to [Grok, ChatGPT, Gemini]
    const merged = mergeSlotsIntoProviderOrder(
      [
        { providerId: 'grok' },
        { providerId: 'chatgpt' },
        { providerId: 'gemini', accountIndex: 2 },
      ],
      existingOrder,
      ['chatgpt', 'claude', 'gemini', 'deepseek', 'grok']
    );
    expect(merged).toEqual([
      'grok',
      'custom-ffffffff99',
      'claude',
      'chatgpt',
      'deepseek',
      'gemini',
    ]);
  });

  it('handles duplicate provider slots cleanly when merging into providerOrder', () => {
    const merged = mergeSlotsIntoProviderOrder(
      [
        { providerId: 'gemini', accountIndex: 0 },
        { providerId: 'chatgpt' },
        { providerId: 'gemini', accountIndex: 5 },
      ],
      ['chatgpt', 'claude', 'gemini'],
      ['chatgpt', 'claude', 'gemini']
    );
    expect(merged).toEqual(['gemini', 'claude', 'chatgpt']);
  });

  it('synchronizes multiPanelSlots on Settings disable, reorder, and delete while keeping Gemini accountIndex and foreign slots', () => {
    const known = new Set(['chatgpt', 'claude', 'gemini', 'grok']);
    const initial = [
      { providerId: 'custom-ff00112233' },
      { providerId: 'chatgpt' },
      { providerId: 'gemini', accountIndex: 4 },
      { providerId: 'claude' },
      { providerId: 'gemini', accountIndex: 8 },
    ];

    // Reorder in Settings: claude before gemini before chatgpt, disable chatgpt
    const synced = syncSlotsWithSettingsChange({
      currentSlots: initial,
      enabledProviders: ['claude', 'gemini', 'grok'],
      providerOrder: ['claude', 'gemini', 'grok', 'chatgpt'],
      isKnownId: (id) => known.has(id),
    });

    expect(synced).toEqual([
      { providerId: 'custom-ff00112233' },
      { providerId: 'claude' },
      { providerId: 'gemini', accountIndex: 4 },
      { providerId: 'gemini', accountIndex: 8 },
    ]);

    // Disabling all open local providers (with no foreign slots) resets multiPanelSlots to null
    expect(
      syncSlotsWithSettingsChange({
        currentSlots: [{ providerId: 'chatgpt' }],
        enabledProviders: ['claude'],
        providerOrder: ['claude', 'chatgpt'],
        isKnownId: (id) => known.has(id),
      })
    ).toBeNull();
  });

  it('resolves initial panel slots with strict priority: multiPanelSlots -> providerOrder -> enabledProviders -> legacy -> defaults', () => {
    const available = ['chatgpt', 'claude', 'gemini', 'grok'];

    // 1) multiPanelSlots wins over providerOrder and preserves accountIndex
    expect(
      resolveInitialPanelSlots({
        multiPanelSlots: [{ providerId: 'gemini', accountIndex: 6 }, { providerId: 'grok' }],
        providerOrder: ['chatgpt', 'claude', 'gemini', 'grok'],
        enabledProviders: ['chatgpt', 'claude', 'gemini', 'grok'],
        legacyMultiPanelProviders: ['claude'],
        availableProviderIds: available,
        defaultProviderIds: ['chatgpt'],
        maxCount: 3,
      })
    ).toEqual([{ providerId: 'gemini', accountIndex: 6 }, { providerId: 'grok' }]);

    // 2) Falls back to providerOrder when multiPanelSlots is null or empty after filtering
    expect(
      resolveInitialPanelSlots({
        multiPanelSlots: [{ providerId: 'disabled-provider' }],
        providerOrder: ['grok', 'claude', 'chatgpt'],
        enabledProviders: ['chatgpt', 'claude', 'grok'],
        legacyMultiPanelProviders: ['chatgpt'],
        availableProviderIds: available,
        defaultProviderIds: ['chatgpt'],
        maxCount: 2,
      })
    ).toEqual([{ providerId: 'grok' }, { providerId: 'claude' }]);

    // 3) Falls back to enabledProviders when providerOrder is null
    expect(
      resolveInitialPanelSlots({
        multiPanelSlots: null,
        providerOrder: null,
        enabledProviders: ['claude', 'gemini'],
        legacyMultiPanelProviders: ['chatgpt'],
        availableProviderIds: available,
        defaultProviderIds: ['chatgpt'],
        maxCount: 3,
      })
    ).toEqual([{ providerId: 'claude' }, { providerId: 'gemini' }]);

    // 4) Legacy multiPanelProviders fallback during migration
    expect(
      resolveInitialPanelSlots({
        multiPanelSlots: null,
        providerOrder: null,
        enabledProviders: null,
        legacyMultiPanelProviders: ['grok', 'chatgpt'],
        availableProviderIds: available,
        defaultProviderIds: ['chatgpt'],
        maxCount: 3,
      })
    ).toEqual([{ providerId: 'grok' }, { providerId: 'chatgpt' }]);
  });
});

describe('settings.js multiPanelSlots integration', () => {
  let syncStore;

  beforeEach(() => {
    vi.clearAllMocks();
    syncStore = {};
    chrome.storage.sync.get.mockImplementation((defaults) => {
      if (defaults && typeof defaults === 'object' && !Array.isArray(defaults)) {
        return Promise.resolve({ ...defaults, ...syncStore });
      }
      return Promise.resolve({ ...syncStore });
    });
    chrome.storage.sync.set.mockImplementation((items) => {
      Object.assign(syncStore, structuredClone(items));
      return Promise.resolve();
    });
    chrome.storage.sync.clear.mockImplementation(() => {
      syncStore = {};
      return Promise.resolve();
    });
  });

  it('exports, imports (sanitizing compact slots), and resets multiPanelSlots cleanly', async () => {
    const imported = await importSettings({
      multiPanelSlots: [
        { providerId: 'gemini', accountIndex: 5 },
        { providerId: 'chatgpt', accountIndex: 1 },
      ],
    });
    expect(imported.imported).toContain('multiPanelSlots');
    expect(syncStore.multiPanelSlots).toEqual([
      { providerId: 'gemini', accountIndex: 5 },
      { providerId: 'chatgpt' },
    ]);

    const exported = await exportSettings();
    expect(exported.multiPanelSlots).toEqual([
      { providerId: 'gemini', accountIndex: 5 },
      { providerId: 'chatgpt' },
    ]);

    const badImport = await importSettings({ multiPanelSlots: 'not-an-array' });
    expect(badImport.skipped).toContain('multiPanelSlots');

    await resetSettings();
    expect(syncStore.multiPanelSlots).toBeNull();
  });
});
