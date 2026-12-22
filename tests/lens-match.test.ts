import { describe, expect, it } from 'vitest';
import { fold, matchWords, tokenize } from '../src/content/lens/match';

const m = (name: string, query: string) => matchWords(tokenize(name), query);

describe('tokenize', () => {
  it('splits on punctuation and camelCase, lowercases and strips accents', () => {
    expect(tokenize('Pull requests (12)')).toEqual(['pull', 'requests', '12']);
    expect(tokenize('newIssue')).toEqual(['new', 'issue']);
    expect(tokenize('Régler l’été')).toEqual(['regler', 'l', 'ete']);
    expect(fold('É')).toBe('e');
  });

  it('keeps non-Latin words (folded the same way as the typed key, so й still matches й)', () => {
    expect(tokenize('Настройки профиля')).toEqual(['настроики', 'профиля']);
    expect(matchWords(tokenize('Настройки'), fold('настрой'))).not.toBeNull();
  });
});

describe('matchWords', () => {
  it('matches a prefix of the name, running across words', () => {
    expect(m('Pull requests', 'pu')).not.toBeNull();
    expect(m('Pull requests', 'pullr')).not.toBeNull();
    expect(m('Pull requests', 'pullx')).toBeNull();
  });

  it('matches initials and mixed abbreviations', () => {
    expect(m('Pull requests', 'pr')).not.toBeNull();
    expect(m('Pull requests', 'pure')).not.toBeNull();
    expect(m('Assigned to me', 'atm')).not.toBeNull();
  });

  it('matches from a later word but not from the middle of a word', () => {
    expect(m('Pull requests', 'req')).not.toBeNull();
    expect(m('Pull requests', 'ull')).toBeNull();
    expect(m('Pull requests', 'quests')).toBeNull();
  });

  it('ranks a match from the first word above one from a later word, and a whole name best', () => {
    const first = m('Settings', 's');
    const later = m('Keyboard shortcuts', 's');
    expect(first && later && first.cost < later.cost).toBe(true);
    const whole = m('Sort', 'sort');
    const partial = m('Sorting options', 'sort');
    expect(whole && partial && whole.cost < partial.cost).toBe(true);
  });

  it('can be limited to matches that start at the first word', () => {
    expect(matchWords(tokenize('Mark Sidebar done'), 's', 1)).toBeNull();
    expect(matchWords(tokenize('Mark Sidebar done'), 'ms', 1)).not.toBeNull();
  });

  it('reports every character that would extend the match', () => {
    const next = m('Sign in', 's')?.next.split('').sort().join('');
    // "si(gn)" continues the word; "s i(n)" starts the next word: both are the letter i.
    expect(next).toBe('i');
    expect(m('Pull requests', 'p')?.next.split('').sort().join('')).toBe('ru');
    expect(m('Sort', 'sort')?.next).toBe('');
  });

  it('an empty query matches and offers the first letter of each leading word', () => {
    expect(m('Saved views', '')?.next.split('').sort().join('')).toBe('sv');
    expect(matchWords([], '')).toBeNull();
  });
});
