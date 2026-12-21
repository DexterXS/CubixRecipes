import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MobileHintButton } from './MobileHintButton';

describe('MobileHintButton', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows a touch hint and suppresses the click after a long press', () => {
    vi.useFakeTimers();
    const onClick = vi.fn();
    render(<MobileHintButton hint="Описание действия" aria-label="Действие" onClick={onClick}>⚙️</MobileHintButton>);
    const button = screen.getByRole('button', { name: 'Действие' });

    const pointerDown = new Event('pointerdown', { bubbles: true });
    Object.defineProperties(pointerDown, {
      pointerId: { value: 1 },
      pointerType: { value: 'touch' },
      clientX: { value: 10 },
      clientY: { value: 10 }
    });
    fireEvent(button, pointerDown);
    act(() => vi.advanceTimersByTime(450));
    expect(button.getAttribute('data-hint-visible')).toBe('true');

    const pointerUp = new Event('pointerup', { bubbles: true });
    Object.defineProperty(pointerUp, 'pointerId', { value: 1 });
    fireEvent(button, pointerUp);
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});
