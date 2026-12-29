import { describe, expect, it } from 'vitest';
import {
  buildMarkdown,
  formatFileTimestamp,
  normalizeResult,
  normalizeTurns
} from '../modules/conversation-export.js';

describe('conversation export', () => {
  it('normalizes rendered turns and drops empty entries', () => {
    expect(normalizeTurns([
      { role: 'user', text: '  hello\r\nworld  ' },
      { role: 'assistant', text: 'answer' },
      { role: 'assistant', text: '   ' }
    ])).toEqual([
      { role: 'user', text: 'hello\nworld' },
      { role: 'assistant', text: 'answer' }
    ]);
  });

  it('treats an answer-less complete response as empty and keeps partial answers', () => {
    const panel = { key: 'p-0', providerId: 'chatgpt', name: 'ChatGPT' };
    expect(normalizeResult({ status: 'complete', turns: [{ role: 'user', text: 'q' }] }, panel).status).toBe('empty');
    const partial = normalizeResult({
      status: 'generating',
      turns: [{ role: 'user', text: 'q' }, { role: 'assistant', text: 'partial' }]
    }, panel);
    expect(partial.status).toBe('generating');
    expect(partial.turns).toHaveLength(2);
  });

  it('builds one readable Markdown report for every open panel with partial-answer warning', () => {
    const exportedAt = new Date(2026, 0, 2, 3, 4, 5);
    const markdown = buildMarkdown([
      {
        key: 'p-0',
        providerId: 'chatgpt',
        name: 'ChatGPT',
        status: 'complete',
        turns: [
          { role: 'user', text: 'Question one' },
          { role: 'assistant', text: 'Answer one' }
        ],
        url: 'https://chatgpt.com/',
        note: ''
      },
      {
        key: 'p-1',
        providerId: 'gemini',
        name: 'Gemini',
        status: 'generating',
        turns: [
          { role: 'user', text: 'Question two' },
          { role: 'assistant', text: 'Partial answer' }
        ],
        url: 'https://gemini.google.com/',
        note: ''
      }
    ], exportedAt);

    expect(markdown).toContain('# Panelize — All AI Conversations Export');
    expect(markdown).toContain('- Exported at: 2026-01-02 03:04:05');
    expect(markdown).toContain('## 1. ChatGPT');
    expect(markdown).toContain('### Question 1\n\nQuestion one');
    expect(markdown).toContain('### Answer 1\n\nAnswer one');
    expect(markdown).toContain('## 2. Gemini');
    expect(markdown).toContain('Still generating');
    expect(markdown).toContain('still generating when exported; the text above is partial');
    expect(formatFileTimestamp(exportedAt)).toBe('20260102-030405');
  });
});