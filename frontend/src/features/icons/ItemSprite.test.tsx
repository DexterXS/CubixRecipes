import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ItemSprite } from './ItemSprite';

describe('ItemSprite', () => {
  it('renders the atlas branch without creating an image element', () => {
    const { container } = render(<ItemSprite atlasStyle={{ backgroundImage: 'url(/atlas.png)' }} atlasClassName="nei-atlas-icon" alt="stone" />);

    expect(container.querySelector('.item-sprite.nei-atlas-icon')).toBeTruthy();
    expect(container.querySelector('img')).toBeNull();
  });

  it('renders ordinary images through the shared branch', () => {
    render(<ItemSprite imageUrl="data:image/png;base64,abc" alt="stone" imageClassName="item-db-icon" loading="lazy" />);

    const image = screen.getByAltText('stone');
    expect(image.className).toContain('item-db-icon');
    expect(image.getAttribute('loading')).toBe('lazy');
  });

  it('keeps an explicit fallback for missing images', () => {
    render(<ItemSprite alt="missing" fallback={<span data-testid="fallback">?</span>} />);

    expect(screen.getByTestId('fallback').textContent).toBe('?');
  });
});
