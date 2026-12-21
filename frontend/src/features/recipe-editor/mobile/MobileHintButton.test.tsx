import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MobileHintButton } from './MobileHintButton';

describe('MobileHintButton', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  function pointerEvent(type: string, pointerType: 'touch' | 'pen', pointerId: number) {
    const event = new Event(type, { bubbles: true });
    Object.defineProperties(event, {
      pointerId: { value: pointerId },
      pointerType: { value: pointerType },
      buttons: { value: pointerType === 'pen' && type === 'pointerdown' ? 1 : 0 },
      clientX: { value: 10 },
      clientY: { value: 10 }
    });
    return event;
  }

  it('does not show a hint after an ordinary touch tap', () => {
    vi.useFakeTimers();
    const onClick = vi.fn();
    render(<MobileHintButton hint="Описание действия" aria-label="Действие" onClick={onClick}>⚙️</MobileHintButton>);
    const button = screen.getByRole('button', { name: 'Действие' });

    fireEvent(button, pointerEvent('pointerdown', 'touch', 1));
    fireEvent(button, pointerEvent('pointerup', 'touch', 1));
    fireEvent.click(button);
    act(() => vi.advanceTimersByTime(600));

    expect(onClick).toHaveBeenCalledTimes(1);
    expect(button.getAttribute('data-hint-visible')).toBeNull();
  });

  it('shows a touch hint and suppresses the click after a long press', () => {
    vi.useFakeTimers();
    const onClick = vi.fn();
    render(<MobileHintButton hint="Описание действия" aria-label="Действие" onClick={onClick}>⚙️</MobileHintButton>);
    const button = screen.getByRole('button', { name: 'Действие' });

    fireEvent(button, pointerEvent('pointerdown', 'touch', 1));
    act(() => vi.advanceTimersByTime(500));
    expect(button.getAttribute('data-hint-visible')).toBe('true');

    fireEvent(button, pointerEvent('pointerup', 'touch', 1));
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('shows delayed pen hover without selecting and cancels it on pen contact', () => {
    vi.useFakeTimers();
    const onClick = vi.fn();
    render(<MobileHintButton hint="Описание пера" aria-label="Действие" onClick={onClick}>⚙️</MobileHintButton>);
    const button = screen.getByRole('button', { name: 'Действие' });

    fireEvent(button, pointerEvent('pointerover', 'pen', 2));
    act(() => vi.advanceTimersByTime(300));
    expect(button.getAttribute('data-hint-hover-visible')).toBe('true');
    expect(onClick).not.toHaveBeenCalled();

    fireEvent(button, pointerEvent('pointerdown', 'pen', 3));
    expect(button.getAttribute('data-hint-hover-visible')).toBeNull();
    fireEvent(button, pointerEvent('pointerup', 'pen', 3));
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
