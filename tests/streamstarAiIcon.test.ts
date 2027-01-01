import assert from 'node:assert/strict';
import { readdirSync, readFileSync, type Dirent } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

function sourceFiles(dir: string, out: string[] = []): string[] {
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.next') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (/\.(tsx|ts|jsx|js)$/.test(entry.name) && !entry.name.endsWith('.test.ts')) out.push(full);
  }
  return out;
}

describe('Streamstar AI icon', () => {
  it('draws the wave mark with a glint and stays out of the old sparkle icon', () => {
    const icon = readFileSync('components/branding/StreamstarAiIcon.tsx', 'utf8');
    assert.match(icon, /M168 512 H292/);
    assert.match(icon, /#6D5CFF/);
    assert.match(icon, /#B7A8FF/);
    assert.equal(icon.includes('#C8F542'), false);
    const hits = sourceFiles('.').filter(file => {
      const source = readFileSync(file, 'utf8');
      return source.includes("from 'lucide-react'") && /\bSparkles\b/.test(source);
    });
    assert.deepEqual(hits, []);
  });
});
