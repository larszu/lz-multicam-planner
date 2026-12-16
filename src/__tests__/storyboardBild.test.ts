import { describe, expect, it } from 'vitest';
import { kachelBild } from '../utils/shotThumbnail';

describe('Storyboardbild (#291)', () => {
  it('eigenes Bild hat Vorrang vor dem Framegrab', () => {
    expect(kachelBild({ storyboardBild: 'a', thumbnail: 'b' })).toBe('a');
    expect(kachelBild({ thumbnail: 'b' })).toBe('b');
    expect(kachelBild({})).toBeUndefined();
  });
});
