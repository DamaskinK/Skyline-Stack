// S0018 01: the About information the course instructions ask for (author, department, faculty, university, course and school year)
// is shown on the How to play screen and in the finale credits, from js/strings.ts.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { UI, S } from '../../js/strings.js';

const REQUIRED = [
  'Kostiantyn Damaskin',
  'Department of Computers and Informatics',
  'Faculty of Electrical Engineering and Informatics',
  'Technical University of Kosice',
  'Computer Graphics',
  '2026/2027',
];

describe('About information', () => {
  it('How to play has an About section with every required item', () => {
    expect(UI['help.about']).toBe('About');
    for (const item of REQUIRED) expect(UI['help.aboutList']).toContain(item);
  });

  it('the page places the About section on the How to play screen', () => {
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    const help = html.slice(html.indexOf('id="sHelp"'), html.indexOf('</section>', html.indexOf('id="sHelp"')));
    expect(help).toContain('data-t="help.about"');
    expect(help).toContain('data-t="help.aboutList"');
  });

  it('the finale credits name the author, the course, the school year and the school', () => {
    const credits = S.story.credits.flatMap((c) => c.lines).join('\n');
    for (const item of REQUIRED) expect(credits).toContain(item);
  });
});
