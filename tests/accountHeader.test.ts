import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

describe('account header', () => {
  it('centers Account in a Chat-style title bar', () => {
    const page = readFileSync('app/settings/page.tsx', 'utf8');
    const header = readFileSync('components/navigation/PageHeader.tsx', 'utf8');
    const css = readFileSync('app/globals.css', 'utf8');
    const chat = readFileSync('app/chat/page.tsx', 'utf8');

    assert.match(page, /<PageHeader title="Account" \/>/);
    assert.equal(page.includes('Account settings'), false);
    assert.match(header, /page-header-title/);
    assert.match(css, /\.page-header-title \{[\s\S]*font-size: 17px/);
    assert.match(css, /\.page-header-title \{[\s\S]*font-weight: 600/);
    assert.match(css, /\.page-header \{[\s\S]*justify-content: center/);
    assert.match(chat, />Chat</);
  });
});
