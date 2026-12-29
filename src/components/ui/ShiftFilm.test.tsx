import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { ShiftFilm } from './ShiftFilm';

afterEach(() => vi.unstubAllGlobals());

it('loops silently inline, with a keyboard accessible pause button', async () => {
  const user = userEvent.setup();
  const { container } = render(<ShiftFilm />);
  const video = container.querySelector('video')!;
  expect(video).toHaveProperty('loop', true);
  expect(video).toHaveProperty('muted', true);
  expect(video).toHaveAttribute('autoplay');
  expect(video).toHaveAttribute('playsinline');
  expect(video).not.toHaveAttribute('controls');
  video.pause = vi.fn();
  fireEvent.playing(video);
  await user.click(screen.getByRole('button', { name: 'עצירת סרטון הרקע' }));
  expect(video.pause).toHaveBeenCalledOnce();
  fireEvent.pause(video);
  expect(screen.getByRole('button', { name: 'הפעלת סרטון הרקע' })).toBeVisible();
});

it('keeps a still until a request when reduced motion is preferred', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const { container } = render(<ShiftFilm />);
  const video = container.querySelector('video')!;
  expect(video).toHaveAttribute('preload', 'none');
  expect(video).not.toHaveAttribute('autoplay');
  video.play = vi.fn().mockResolvedValue(undefined);
  await userEvent.click(screen.getByRole('button', { name: 'הפעלת סרטון הרקע' }));
  expect(video.play).toHaveBeenCalledOnce();
  expect(video).toHaveAttribute('src', expect.stringContaining('.mp4'));
  fireEvent.error(video);
  expect(container.querySelector('img')).toHaveAttribute('alt', '');
  expect(screen.queryByRole('button')).toBeNull();
});
