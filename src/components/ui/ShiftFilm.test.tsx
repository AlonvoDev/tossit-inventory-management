import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { ShiftFilm } from './ShiftFilm';

it('loads the silent walkthrough only on request and releases it on close', async () => {
  const user = userEvent.setup();
  render(<ShiftFilm />);
  const trigger = screen.getByRole('button', { name: /צפייה בהדגמה/ });
  expect(document.querySelector('video')).toBeNull();
  await user.click(trigger);
  const video = screen.getByLabelText(/הדגמה ללא קול/);
  expect(video).toHaveAttribute('controls');
  expect(video).toHaveAttribute('playsinline');
  expect(video).toHaveProperty('muted', true);
  expect(video).toHaveAttribute('src', expect.stringContaining('.mp4'));
  await user.keyboard('{Escape}');
  expect(document.querySelector('video')).toBeNull();
  await waitFor(() => expect(trigger).toHaveFocus());
});

it('keeps a text summary visible on playback failure and lets the viewer retry', async () => {
  const user = userEvent.setup();
  render(<ShiftFilm />);
  await user.click(screen.getByRole('button', { name: /צפייה בהדגמה/ }));
  fireEvent.error(screen.getByLabelText(/הדגמה ללא קול/));
  expect(screen.getByRole('alert')).toHaveTextContent('הסרטון לא נטען');
  expect(screen.getByText(/75 מ״ל מיץ לימון/)).toBeVisible();
  await user.click(screen.getByRole('button', { name: 'ניסיון נוסף' }));
  expect(screen.getByLabelText(/הדגמה ללא קול/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'סגירה' }));
  expect(document.querySelector('video')).toBeNull();
});
