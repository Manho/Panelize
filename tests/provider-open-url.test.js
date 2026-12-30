import { afterEach, describe, expect, it } from 'vitest';

import { toCustomProviderDescriptor } from '../modules/custom-providers.js';
import { setCustomProviderDescriptors } from '../modules/provider-registry.js';
import { getProviderById } from '../modules/providers.js';
import {
  formatPanelLinksText,
  getProviderFallbackUrl,
  getProviderOpenUrl,
  isProviderAllowedUrl,
  isProviderCurrentUrl,
} from '../modules/provider-open-url.js';

describe('provider open URL helpers', () => {
  it('accepts known current conversation URLs', () => {
    expect(isProviderCurrentUrl('chatgpt', 'https://chatgpt.com/c/abc123')).toBe(true);
    expect(isProviderCurrentUrl('claude', 'https://claude.ai/chat/abc123')).toBe(true);
    expect(isProviderCurrentUrl('gemini', 'https://gemini.google.com/app/abc123')).toBe(true);
    expect(isProviderCurrentUrl('gemini', 'https://gemini.google.com/u/1/app/abc123')).toBe(true);
    expect(isProviderCurrentUrl('grok', 'https://grok.com/c/abc123')).toBe(true);
    expect(isProviderCurrentUrl('deepseek', 'https://chat.deepseek.com/a/chat/s/abc123')).toBe(true);
    expect(isProviderCurrentUrl('kimi', 'https://www.kimi.com/chat/abc123')).toBe(true);
    expect(isProviderCurrentUrl('doubao', 'https://www.doubao.com/chat/abc123')).toBe(true);
    expect(isProviderCurrentUrl('qwen-cn', 'https://www.qianwen.com/chat/b6a24813d67f4c54a025a3d5b9626248')).toBe(true);
    expect(isProviderCurrentUrl('qwen-cn', 'https://www.qianwen.com/chat/b6a24813d67f4c54a025a3d5b9626248/')).toBe(true);
    expect(isProviderCurrentUrl('qwen-global', 'https://chat.qwen.ai/c/abc123')).toBe(true);
    expect(isProviderCurrentUrl('chatglm', 'https://chatglm.cn/main/alltoolsdetail?lang=zh&cid=abc123')).toBe(true);
    expect(isProviderCurrentUrl('chatglm', 'https://chatglm.cn/chat/general/6b238d0e2c1a80a947b1aacd')).toBe(true);
    expect(isProviderCurrentUrl('chatglm', 'https://chatglm.cn/chat/general/6b238d0e2c1a80a947b1aacd/')).toBe(true);
    expect(isProviderCurrentUrl('zai-global', 'https://chat.z.ai/c/abc123')).toBe(true);
    expect(isProviderCurrentUrl('zai-global', 'https://zchat.z.ai/c/abc123')).toBe(true);
    expect(isProviderCurrentUrl('yuanbao', 'https://yuanbao.tencent.com/chat/agent123/chat456')).toBe(true);
    expect(isProviderCurrentUrl('aistudio', 'https://aistudio.google.com/prompts/1abcDEF234')).toBe(true);
  });

  it('accepts current Google pages for both AI Mode and Search', () => {
    expect(isProviderCurrentUrl('google', 'https://www.google.com/search?udm=50')).toBe(true);
    expect(isProviderCurrentUrl('google', 'https://www.google.com/search?q=panelize')).toBe(true);
    expect(isProviderCurrentUrl('google', 'https://www.google.com/')).toBe(true);
  });

  it('rejects invalid origins, generic pages, and temporary private pages', () => {
    expect(isProviderAllowedUrl('chatgpt', 'https://evil.example/c/abc123')).toBe(false);
    expect(isProviderCurrentUrl('chatgpt', 'https://chatgpt.com/')).toBe(false);
    expect(isProviderCurrentUrl('chatgpt', 'https://chatgpt.com/?temporary-chat=true')).toBe(false);
    expect(isProviderCurrentUrl('claude', 'https://claude.ai/new?incognito')).toBe(false);
    expect(isProviderCurrentUrl('gemini', 'https://gemini.google.com/app')).toBe(false);
    expect(isProviderCurrentUrl('grok', 'https://grok.com/c#private')).toBe(false);
    expect(isProviderCurrentUrl('kimi', 'https://www.kimi.com/')).toBe(false);
    expect(isProviderCurrentUrl('doubao', 'https://www.doubao.com/chat/')).toBe(false);
    expect(isProviderCurrentUrl('qwen-cn', 'https://www.qianwen.com/')).toBe(false);
    expect(isProviderCurrentUrl('qwen-cn', 'https://www.qianwen.com/chat')).toBe(false);
    expect(isProviderCurrentUrl('qwen-cn', 'https://www.qianwen.com/chat/')).toBe(false);
    expect(isProviderCurrentUrl('qwen-cn', 'https://www.qianwen.com/chat/new')).toBe(false);
    expect(isProviderCurrentUrl('qwen-cn', 'https://www.qianwen.com/chat/new/')).toBe(false);
    expect(isProviderCurrentUrl('qwen-cn', 'https://www.qianwen.com/chat/new-chat')).toBe(false);
    expect(isProviderCurrentUrl('qwen-cn', 'https://www.qianwen.com/chat/guest')).toBe(false);
    expect(isProviderCurrentUrl('qwen-cn', 'https://www.qianwen.com/chat/b6a24813d67f4c54a025a3d5b9626248/extra')).toBe(false);
    expect(isProviderCurrentUrl('qwen-cn', 'https://www.qianwen.com/chat/b6a24813d67f4c54a025a3d5b9626248?token=secret')).toBe(false);
    expect(isProviderCurrentUrl('qwen-cn', 'https://www.qianwen.com/chat/b6a24813d67f4c54a025a3d5b9626248#access_token=secret')).toBe(false);
    expect(isProviderCurrentUrl('qwen-cn', 'https://qianwen.com/chat/b6a24813d67f4c54a025a3d5b9626248')).toBe(false);
    expect(isProviderCurrentUrl('qwen-global', 'https://chat.qwen.ai/c/new-chat')).toBe(false);
    expect(isProviderCurrentUrl('qwen-global', 'https://chat.qwen.ai/c/new-chat/')).toBe(false);
    expect(isProviderCurrentUrl('qwen-global', 'https://chat.qwen.ai/c/abc123/unknown')).toBe(false);
    expect(isProviderCurrentUrl('chatglm', 'https://chatglm.cn/')).toBe(false);
    expect(isProviderCurrentUrl('chatglm', 'https://chatglm.cn/chat')).toBe(false);
    expect(isProviderCurrentUrl('chatglm', 'https://chatglm.cn/chat/')).toBe(false);
    expect(isProviderCurrentUrl('chatglm', 'https://chatglm.cn/chat/general')).toBe(false);
    expect(isProviderCurrentUrl('chatglm', 'https://chatglm.cn/chat/general/')).toBe(false);
    expect(isProviderCurrentUrl('chatglm', 'https://chatglm.cn/chat/general/6b238d0e2c1a80a947b1aacd/extra')).toBe(false);
    expect(isProviderCurrentUrl('chatglm', 'https://chatglm.cn/chat/general/6b238d0e2c1a80a947b1aacd?access_token=secret')).toBe(false);
    expect(isProviderCurrentUrl('chatglm', 'https://chatglm.cn/main/alltoolsdetail?lang=zh')).toBe(false);
    expect(isProviderCurrentUrl('chatglm', 'https://www.chatglm.cn/main/alltoolsdetail?cid=abc123')).toBe(false);
    expect(isProviderCurrentUrl('chatglm', 'https://www.chatglm.cn/chat/general/6b238d0e2c1a80a947b1aacd')).toBe(false);
    expect(isProviderCurrentUrl('zai-global', 'https://chat.z.ai/')).toBe(false);
    expect(isProviderCurrentUrl('zai-global', 'https://zchat.z.ai/')).toBe(false);
    expect(isProviderAllowedUrl('zai-global', 'https://zchat.z.ai/')).toBe(true);
    expect(isProviderAllowedUrl('zai-global', 'https://evil.example/chat')).toBe(false);
    expect(isProviderCurrentUrl('yuanbao', 'https://yuanbao.tencent.com/chat/naQivTmsDa')).toBe(false);
    expect(isProviderCurrentUrl('yuanbao', 'https://yuanbao.tencent.com/chat/agent123')).toBe(false);
    expect(isProviderCurrentUrl(
      'yuanbao',
      'https://yuanbao.tencent.com/chat/agent123/chat456?chatMode=temp'
    )).toBe(false);
    expect(isProviderAllowedUrl('yuanbao', 'https://evil.example/chat/agent123/chat456')).toBe(false);
    expect(isProviderCurrentUrl('aistudio', 'https://aistudio.google.com/prompts/new_chat')).toBe(false);
    expect(isProviderCurrentUrl('aistudio', 'https://aistudio.google.com/prompts/new_multiturn')).toBe(false);
    expect(isProviderCurrentUrl('aistudio', 'https://aistudio.google.com/prompts/new_chunk')).toBe(false);
    expect(isProviderCurrentUrl('aistudio', 'https://aistudio.google.com/prompts/new_chat?temporary=true')).toBe(false);
    expect(isProviderCurrentUrl('aistudio', 'https://aistudio.google.com/prompts/1abcDEF234?temporary=true')).toBe(false);
    expect(isProviderCurrentUrl('aistudio', 'https://aistudio.google.com/welcome')).toBe(false);
    expect(isProviderAllowedUrl('aistudio', 'https://evil.example/prompts/1abcDEF234')).toBe(false);
  });

  it('opens the reported current URL when it is valid', () => {
    const provider = getProviderById('claude');

    expect(getProviderOpenUrl(provider, 'https://claude.ai/chat/abc123')).toBe('https://claude.ai/chat/abc123');
    expect(
      getProviderOpenUrl(
        getProviderById('qwen-cn'),
        'https://www.qianwen.com/chat/b6a24813d67f4c54a025a3d5b9626248'
      )
    ).toBe('https://www.qianwen.com/chat/b6a24813d67f4c54a025a3d5b9626248');
    expect(
      getProviderOpenUrl(
        getProviderById('chatglm'),
        'https://chatglm.cn/chat/general/6b238d0e2c1a80a947b1aacd'
      )
    ).toBe('https://chatglm.cn/chat/general/6b238d0e2c1a80a947b1aacd');
    expect(
      getProviderOpenUrl(
        getProviderById('chatglm'),
        'https://chatglm.cn/main/alltoolsdetail?lang=zh&cid=abc123'
      )
    ).toBe('https://chatglm.cn/main/alltoolsdetail?lang=zh&cid=abc123');
  });

  it('falls back when the reported URL is missing or not a current conversation', () => {
    expect(getProviderOpenUrl(getProviderById('chatgpt'), 'https://chatgpt.com/')).toBe('https://chatgpt.com/');
    expect(getProviderOpenUrl(getProviderById('claude'), 'https://claude.ai/new?incognito')).toBe('https://claude.ai/new');
    expect(getProviderOpenUrl(getProviderById('google'), null, 'search')).toBe('https://www.google.com/');
    expect(getProviderFallbackUrl(getProviderById('google'), 'ai')).toBe('https://www.google.com/search?udm=50');
    expect(getProviderOpenUrl(getProviderById('qwen-cn'), 'https://www.qianwen.com/')).toBe('https://www.qianwen.com/');
    expect(getProviderOpenUrl(getProviderById('qwen-cn'), 'https://www.qianwen.com/chat/new')).toBe('https://www.qianwen.com/');
    expect(getProviderOpenUrl(getProviderById('chatglm'), 'https://chatglm.cn/')).toBe('https://chatglm.cn/');
    expect(getProviderOpenUrl(getProviderById('chatglm'), 'https://chatglm.cn/chat/general')).toBe('https://chatglm.cn/');
    expect(getProviderOpenUrl(getProviderById('zai-global'), 'https://z.ai/chat')).toBe('https://chat.z.ai/');
    expect(getProviderOpenUrl(getProviderById('zai-global'), 'https://zchat.z.ai/c/abc123')).toBe(
      'https://zchat.z.ai/c/abc123'
    );
    expect(getProviderOpenUrl(getProviderById('zai-global'), 'https://zchat.z.ai/')).toBe('https://chat.z.ai/');
    expect(getProviderOpenUrl(getProviderById('yuanbao'), 'https://yuanbao.tencent.com/chat/naQivTmsDa')).toBe(
      'https://yuanbao.tencent.com/chat/naQivTmsDa'
    );
    expect(
      getProviderOpenUrl(
        getProviderById('aistudio'),
        'https://aistudio.google.com/prompts/new_chat?temporary=true'
      )
    ).toBe('https://aistudio.google.com/prompts/new_chat');
    expect(isProviderCurrentUrl('gemini', 'https://gemini.google.com/u/1/app')).toBe(false);
    expect(
      getProviderOpenUrl(
        getProviderById('gemini'),
        'https://gemini.google.com/u/1/app?pageId=none'
      )
    ).toBe('https://gemini.google.com/u/1/app');
    expect(
      getProviderFallbackUrl(getProviderById('gemini'), null, { geminiAccountIndex: 1 })
    ).toBe('https://gemini.google.com/u/1/app');
  });
});

describe('panel links (issue #186)', () => {
  afterEach(() => {
    setCustomProviderDescriptors([]);
  });

  it('tells a chat link from a home-page fallback, including temporary chats', () => {
    const chatgpt = getProviderById('chatgpt');
    const claude = getProviderById('claude');
    const cases = [
      [chatgpt, 'https://chatgpt.com/c/abc-123', 'https://chatgpt.com/c/abc-123', true],
      [chatgpt, 'https://chatgpt.com/', 'https://chatgpt.com/', false],
      [chatgpt, 'https://chatgpt.com/?temporary-chat=true', 'https://chatgpt.com/', false],
      [claude, 'https://claude.ai/chat/0f1e2d3c-aaaa-bbbb-cccc-111122223333', 'https://claude.ai/chat/0f1e2d3c-aaaa-bbbb-cccc-111122223333', true],
      [claude, 'https://claude.ai/new?incognito', 'https://claude.ai/new', false],
    ];
    for (const [provider, liveUrl, expectedUrl, isCurrent] of cases) {
      expect(getProviderOpenUrl(provider, liveUrl), liveUrl).toBe(expectedUrl);
      expect(isProviderCurrentUrl(provider.id, liveUrl), liveUrl).toBe(isCurrent);
    }
  });

  it('gives a Custom API panel no web link', () => {
    const descriptor = toCustomProviderDescriptor({
      id: 'custom-a1a2a3a4a5',
      kind: 'api',
      name: 'Ollama Llama 3.3',
      endpointUrl: 'http://localhost:11434/v1/chat/completions',
      model: 'llama3.3:70b',
      hasApiKey: false,
      frameRuleId: 10000,
      createdAt: 1700000000000,
    });
    setCustomProviderDescriptors([descriptor]);
    expect(descriptor.topLevelUrl).toBeNull();
    expect(getProviderOpenUrl(getProviderById('custom-a1a2a3a4a5'), descriptor.url)).toBe('');
  });

  it('never treats a Custom Web URL carrying credentials or an OAuth result as a chat link', () => {
    const descriptor = toCustomProviderDescriptor({
      id: 'custom-b1b2b3b4b5',
      kind: 'web',
      name: 'Team WebUI',
      url: 'https://webui.example.com/chat',
      frameRuleId: 10001,
      createdAt: 1700000000000,
    });
    setCustomProviderDescriptors([descriptor]);
    const provider = getProviderById('custom-b1b2b3b4b5');
    const homeUrl = 'https://webui.example.com/chat';

    // Positive control: a plain same-origin chat URL is still the live link.
    const chatUrl = 'https://webui.example.com/c/7f3a?model=llama&tab=2#reply-9';
    expect(isProviderCurrentUrl(provider.id, chatUrl)).toBe(true);
    expect(getProviderOpenUrl(provider, chatUrl)).toBe(chatUrl);

    const sensitiveUrls = [
      'https://webui.example.com/oauth/callback#access_token=DEMO&token_type=bearer',
      'https://webui.example.com/oauth/callback#id_token=DEMO',
      'https://webui.example.com/oauth/callback?code=abc&state=xyz',
      'https://webui.example.com/auth?token=xyz',
      'https://webui.example.com/auth?Access_Token=xyz',
      'https://webui.example.com/auth?refresh_token=r1',
      'https://webui.example.com/c/1?api_key=k1',
      'https://webui.example.com/c/1?secret=s1',
      'https://webui.example.com/login?username=alice&password=hunter2',
      'https://webui.example.com/#/oauth/callback?code=abc',
      'https://alice:hunter2@webui.example.com/c/1',
    ];
    for (const url of sensitiveUrls) {
      expect(isProviderCurrentUrl(provider.id, url), url).toBe(false);
      expect(getProviderOpenUrl(provider, url), url).toBe(homeUrl);
    }
  });

  it('strips sensitive query and fragment parameters from configured Custom Web fallback URLs', () => {
    const tokenDescriptor = toCustomProviderDescriptor({
      id: 'custom-c1c2c3c4c5',
      kind: 'web',
      name: 'Token WebUI',
      url: 'https://webui.example.com/chat?token=TEST_ONLY',
      frameRuleId: 10002,
      createdAt: 1700000000000,
    });
    const mixedDescriptor = toCustomProviderDescriptor({
      id: 'custom-d1d2d3d4d5',
      kind: 'web',
      name: 'Mixed Params WebUI',
      url: 'https://webui.example.com/chat?token=TEST_ONLY&model=llama&Access_Token=SECRET',
      frameRuleId: 10003,
      createdAt: 1700000000000,
    });
    setCustomProviderDescriptors([tokenDescriptor, mixedDescriptor]);

    const tokenProvider = getProviderById('custom-c1c2c3c4c5');
    const mixedProvider = getProviderById('custom-d1d2d3d4d5');

    // Configured ?token=TEST_ONLY must never leak through fallback or open URLs.
    expect(getProviderFallbackUrl(tokenProvider)).toBe('https://webui.example.com/chat');
    expect(
      getProviderOpenUrl(tokenProvider, 'https://webui.example.com/chat?token=TEST_ONLY')
    ).toBe('https://webui.example.com/chat');
    expect(
      getProviderOpenUrl(tokenProvider, 'https://webui.example.com/oauth/callback?code=abc')
    ).toBe('https://webui.example.com/chat');
    expect(getProviderOpenUrl(tokenProvider, null)).toBe('https://webui.example.com/chat');

    // Non-sensitive configured params are preserved while sensitive keys are stripped.
    expect(getProviderFallbackUrl(mixedProvider)).toBe('https://webui.example.com/chat?model=llama');
    expect(
      getProviderOpenUrl(mixedProvider, 'https://webui.example.com/chat?token=TEST_ONLY&model=llama')
    ).toBe('https://webui.example.com/chat?model=llama');

    // Clean navigated chat URL on the same origin still works normally.
    expect(isProviderCurrentUrl(tokenProvider.id, 'https://webui.example.com/c/clean-42')).toBe(true);
    expect(getProviderOpenUrl(tokenProvider, 'https://webui.example.com/c/clean-42')).toBe(
      'https://webui.example.com/c/clean-42'
    );

    // Fragment credentials on a custom fallback object are also sanitized.
    expect(
      getProviderFallbackUrl({
        ...tokenProvider,
        topLevelUrl: 'https://webui.example.com/chat#access_token=DEMO&token_type=bearer',
      })
    ).toBe('https://webui.example.com/chat');
    expect(
      getProviderFallbackUrl({
        ...tokenProvider,
        topLevelUrl: 'https://webui.example.com/#/chat?code=abc&tab=2',
      })
    ).toBe('https://webui.example.com/#/chat?tab=2');
  });

  it('fails closed when a custom provider descriptor disappears so raw HTTP ?token= URLs never leak', () => {
    const localHttpDescriptor = toCustomProviderDescriptor({
      id: 'custom-e1e2e3e4e5',
      kind: 'web',
      name: 'Local HTTP Token WebUI',
      url: 'http://127.0.0.1:8080/chat?token=TEST_ONLY',
      frameRuleId: 10004,
      createdAt: 1700000000000,
    });
    setCustomProviderDescriptors([localHttpDescriptor]);
    const staleProvider = getProviderById('custom-e1e2e3e4e5');

    // Descriptor is deleted/unregistered while caller still holds staleProvider.
    setCustomProviderDescriptors([]);

    expect(getProviderFallbackUrl(staleProvider)).toBe('');
    expect(
      getProviderOpenUrl(staleProvider, 'http://127.0.0.1:8080/chat?token=TEST_ONLY')
    ).toBe('');
    expect(getProviderOpenUrl(staleProvider, null)).toBe('');

    // Even a synthetic non-custom HTTP fallback object must strip ?token=TEST_ONLY.
    expect(
      getProviderFallbackUrl({
        id: 'lan-fallback',
        url: 'http://192.168.1.50:3000/chat?token=TEST_ONLY&model=llama',
      })
    ).toBe('http://192.168.1.50:3000/chat?model=llama');
  });

  it('writes one "Name: url" line per panel', () => {
    expect(formatPanelLinksText([
      { name: 'ChatGPT', url: 'https://chatgpt.com/c/1' },
      { name: 'Claude', url: 'https://claude.ai/new' },
    ])).toBe('ChatGPT: https://chatgpt.com/c/1\nClaude: https://claude.ai/new');
    expect(formatPanelLinksText([])).toBe('');
  });

  it('tells duplicate provider names apart by account, or by #n when accounts do not differ', () => {
    expect(formatPanelLinksText([
      { name: 'Gemini', accountLabel: 'Default', url: 'https://gemini.google.com/app/a' },
      { name: 'ChatGPT', url: 'https://chatgpt.com/c/1' },
      { name: 'Gemini', accountLabel: '/u/1', url: 'https://gemini.google.com/u/1/app/b' },
    ])).toBe([
      'Gemini (Default): https://gemini.google.com/app/a',
      'ChatGPT: https://chatgpt.com/c/1',
      'Gemini (/u/1): https://gemini.google.com/u/1/app/b',
    ].join('\n'));

    expect(formatPanelLinksText([
      { name: 'ChatGPT', url: 'https://chatgpt.com/c/1' },
      { name: 'ChatGPT', url: 'https://chatgpt.com/c/2' },
      { name: 'Gemini', accountLabel: '/u/1', url: 'https://gemini.google.com/u/1/app/a' },
      { name: 'Gemini', accountLabel: '/u/1', url: 'https://gemini.google.com/u/1/app/b' },
    ])).toBe([
      'ChatGPT #1: https://chatgpt.com/c/1',
      'ChatGPT #2: https://chatgpt.com/c/2',
      'Gemini #1: https://gemini.google.com/u/1/app/a',
      'Gemini #2: https://gemini.google.com/u/1/app/b',
    ].join('\n'));
  });
});
