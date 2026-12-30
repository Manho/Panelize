import { test, expect } from '@playwright/test';
import { createPatchedExtensionCopy, launchExtension } from './extension-harness.js';

test.describe('Qwen optional permission sync E2E', () => {
  test.setTimeout(60000);

  let extension;
  let extensionCopy;
  let page;

  test.beforeAll(async () => {
    extensionCopy = await createPatchedExtensionCopy(manifest => {
      // Simulate a device that granted Qwen access before its auth origin was added.
      manifest.host_permissions.push('https://chat.qwen.ai/*');
    });
    extension = await launchExtension({ extensionPath: extensionCopy.extensionPath });
    page = await extension.context.newPage();
    await page.goto(extension.extensionUrl('options/options.html'));
    await page.waitForSelector('[data-provider-id="qwen-cn"]');
  });

  test.afterAll(async () => {
    await extension?.close();
    await extensionCopy?.cleanup();
  });

  test('preserves the synced preference when this device has no Qwen permission', async ({}, testInfo) => {
    await page.evaluate(async () => {
      await chrome.storage.sync.set({
        enabledProviders: ['chatgpt', 'qwen-cn'],
        providerOrder: ['chatgpt', 'qwen-cn'],
      });
    });

    await page.waitForTimeout(1500);
    await page.reload();
    await page.waitForSelector('[data-provider-id="qwen-cn"]');
    await page.screenshot({
      path: testInfo.outputPath('qwen-permission-sync.png'),
      fullPage: true,
    });

    const state = await page.evaluate(async () => {
      const settings = await chrome.storage.sync.get({ enabledProviders: [] });
      const item = document.querySelector('[data-provider-id="qwen-cn"]');
      const registeredScripts = await chrome.scripting.getRegisteredContentScripts();
      const dynamicRules = await chrome.declarativeNetRequest.getDynamicRules();

      return {
        enabledProviders: settings.enabledProviders,
        permissionGranted: await chrome.permissions.contains({
          origins: ['https://www.qianwen.com/*'],
        }),
        enabledPreference: item?.dataset.enabledPreference,
        hasAccess: item?.dataset.hasAccess,
        toggleActive: item?.querySelector('.toggle-switch')?.classList.contains('active'),
        qwenScriptRegistered: registeredScripts.some(({ id }) => id === 'qwen-cn-scripts'),
        qwenRuleRegistered: dynamicRules.some(({ id }) => id === 1001),
      };
    });

    expect(state).toEqual({
      enabledProviders: ['chatgpt', 'qwen-cn'],
      permissionGranted: false,
      enabledPreference: 'true',
      hasAccess: 'false',
      toggleActive: false,
      qwenScriptRegistered: false,
      qwenRuleRegistered: false,
    });
  });

  test('keeps the enabled preference when Qwen Global needs authentication access', async () => {
    await page.evaluate(() => chrome.storage.sync.set({
      enabledProviders: ['qwen-global'],
      providerOrder: ['qwen-global'],
    }));
    await page.reload();

    const provider = page.locator('[data-provider-id="qwen-global"].provider-item');
    await expect(provider).toHaveAttribute('data-enabled-preference', 'true');
    await expect(provider).toHaveAttribute('data-has-access', 'false');
    await expect(provider.locator('.toggle-switch')).not.toHaveClass(/active/);
    await expect.poll(() => page.evaluate(async () => ({
      chatGranted: await chrome.permissions.contains({ origins: ['https://chat.qwen.ai/*'] }),
      authGranted: await chrome.permissions.contains({ origins: ['https://auth.qwen.ai/*'] }),
      enabledProviders: (await chrome.storage.sync.get('enabledProviders')).enabledProviders,
      registered: (await chrome.scripting.getRegisteredContentScripts())
        .some(({ id }) => id === 'qwen-global-scripts'),
    }))).toEqual({
      chatGranted: true,
      authGranted: false,
      enabledProviders: ['qwen-global'],
      registered: false,
    });
  });
});

test.describe('Z.ai partial-grant upgrade E2E (issue #147)', () => {
  test.setTimeout(60000);

  test('keeps Z.ai active with chat.z.ai-only grant, shows mirror grant button, and upgrades when zchat.z.ai is granted', async () => {
    // Phase 1: Legacy user who only granted https://chat.z.ai/* before update
    const legacyCopy = await createPatchedExtensionCopy((manifest) => {
      manifest.host_permissions.push('https://chat.z.ai/*');
    });
    const legacyExt = await launchExtension({ extensionPath: legacyCopy.extensionPath });
    try {
      const optPage = await legacyExt.context.newPage();
      await optPage.goto(legacyExt.extensionUrl('options/options.html'));
      await optPage.waitForSelector('[data-provider-id="zai-global"]');

      await optPage.evaluate(async () => {
        await chrome.storage.sync.set({
          enabledProviders: ['zai-global'],
          providerOrder: ['zai-global'],
          multiPanelSlots: [{ providerId: 'zai-global' }],
          multiPanelLayout: '1x1',
        });
        await chrome.runtime.sendMessage({ action: 'syncOptionalProviderAccess' });
      });
      await optPage.reload();
      await optPage.waitForSelector('[data-provider-id="zai-global"]');

      const zaiRow = optPage.locator('[data-provider-id="zai-global"].provider-item');
      await expect(zaiRow).toHaveAttribute('data-enabled-preference', 'true');
      await expect(zaiRow).toHaveAttribute('data-has-access', 'true');
      await expect(zaiRow).toHaveAttribute('data-has-full-access', 'false');
      await expect(zaiRow.locator('.toggle-switch')).toHaveClass(/active/);

      const grantBtn = zaiRow.locator('.provider-grant-mirror-btn[data-action="grant-optional-origins"]');
      await expect(grantBtn).toBeVisible();
      await expect(grantBtn).toContainText('zchat.z.ai');

      const legacyAccessState = await optPage.evaluate(async () => {
        const scripts = await chrome.scripting.getRegisteredContentScripts();
        const rules = await chrome.declarativeNetRequest.getDynamicRules();
        const zaiScript = scripts.find(({ id }) => id === 'zai-global-scripts') || null;
        const rule1004 = rules.find(({ id }) => id === 1004) || null;
        return {
          chatGranted: await chrome.permissions.contains({ origins: ['https://chat.z.ai/*'] }),
          zchatGranted: await chrome.permissions.contains({ origins: ['https://zchat.z.ai/*'] }),
          scriptMatches: zaiScript?.matches || null,
          ruleDomains: rule1004?.condition?.requestDomains || null,
        };
      });
      expect(legacyAccessState).toEqual({
        chatGranted: true,
        zchatGranted: false,
        scriptMatches: ['https://chat.z.ai/*'],
        ruleDomains: ['chat.z.ai'],
      });

      // Multi-Panel must NOT silently drop the user's Z.ai panel!
      const mpPage = await legacyExt.context.newPage();
      await mpPage.goto(legacyExt.extensionUrl('multi-panel/multi-panel.html'));
      await mpPage.waitForFunction(
        () => document.querySelectorAll('#panel-grid iframe').length === 1
      );
      const iframeSrc = await mpPage.locator('#panel-grid iframe').first().getAttribute('src');
      expect(iframeSrc).toBe('https://chat.z.ai/');
    } finally {
      await legacyExt.close();
      await legacyCopy.cleanup();
    }

    // Phase 2: Once https://zchat.z.ai/* is also granted, rule 1004 and scripts upgrade seamlessly
    const upgradedCopy = await createPatchedExtensionCopy((manifest) => {
      manifest.host_permissions.push('https://chat.z.ai/*', 'https://zchat.z.ai/*');
    });
    const upgradedExt = await launchExtension({ extensionPath: upgradedCopy.extensionPath });
    try {
      const optPage = await upgradedExt.context.newPage();
      await optPage.goto(upgradedExt.extensionUrl('options/options.html'));
      await optPage.waitForSelector('[data-provider-id="zai-global"]');

      await optPage.evaluate(async () => {
        await chrome.storage.sync.set({
          enabledProviders: ['zai-global'],
          providerOrder: ['zai-global'],
          multiPanelSlots: [{ providerId: 'zai-global' }],
          multiPanelLayout: '1x1',
        });
        await chrome.runtime.sendMessage({ action: 'syncOptionalProviderAccess' });
      });
      await optPage.reload();
      await optPage.waitForSelector('[data-provider-id="zai-global"]');

      const zaiRow = optPage.locator('[data-provider-id="zai-global"].provider-item');
      await expect(zaiRow).toHaveAttribute('data-has-access', 'true');
      await expect(zaiRow).toHaveAttribute('data-has-full-access', 'true');
      await expect(zaiRow.locator('.toggle-switch')).toHaveClass(/active/);
      await expect(zaiRow.locator('.provider-grant-mirror-btn')).toHaveCount(0);

      const upgradedAccessState = await optPage.evaluate(async () => {
        const scripts = await chrome.scripting.getRegisteredContentScripts();
        const rules = await chrome.declarativeNetRequest.getDynamicRules();
        const zaiScript = scripts.find(({ id }) => id === 'zai-global-scripts') || null;
        const rule1004 = rules.find(({ id }) => id === 1004) || null;
        return {
          scriptMatches: zaiScript?.matches || null,
          ruleDomains: rule1004?.condition?.requestDomains || null,
        };
      });
      expect(upgradedAccessState).toEqual({
        scriptMatches: ['https://chat.z.ai/*', 'https://zchat.z.ai/*'],
        ruleDomains: ['chat.z.ai', 'zchat.z.ai'],
      });
    } finally {
      await upgradedExt.close();
      await upgradedCopy.cleanup();
    }
  });
});
