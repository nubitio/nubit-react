import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Avatar, getAvatarHue, getAvatarInitials } from './Avatar';

afterEach(cleanup);

describe('getAvatarInitials', () => {
  it('takes the first letter of the first two words', () => {
    expect(getAvatarInitials('Ana María Torres')).toBe('AM');
    expect(getAvatarInitials('  juan   pérez ')).toBe('JP');
  });

  it('takes the first two letters of a single word', () => {
    expect(getAvatarInitials('Nubit')).toBe('NU');
    expect(getAvatarInitials('x')).toBe('X');
  });

  it('says NA when there is no name', () => {
    expect(getAvatarInitials()).toBe('NA');
    expect(getAvatarInitials('   ')).toBe('NA');
  });
});

describe('getAvatarHue', () => {
  // The colour is how a person is told apart in a list: it must not change between renders.
  it('gives the same name the same hue, always one of the palette', () => {
    const palette = [218, 148, 262, 192, 36, 203, 22, 340];

    for (const name of ['Ana María Torres', 'juan', '', 'x'.repeat(500)]) {
      expect(getAvatarHue(name)).toBe(getAvatarHue(name));
      expect(palette).toContain(getAvatarHue(name));
    }
    expect(getAvatarHue()).toBe(218);
  });

  it('spreads different names over the palette', () => {
    const hues = new Set(
      ['Ana', 'Beto', 'Carla', 'Dante', 'Elena', 'Fabio', 'Gina', 'Hugo', 'Inés', 'Joel'].map(
        (name) => getAvatarHue(name),
      ),
    );

    expect(hues.size).toBeGreaterThan(3);
  });
});

describe('Avatar', () => {
  it('shows the initials and is named after its owner', () => {
    render(<Avatar owner="Ana Torres" />);

    const avatar = screen.getByRole('img', { name: 'Ana Torres' });
    expect(avatar.textContent).toBe('AT');
    expect(avatar.style.width).toBe('32px');
    expect(avatar.style.fontSize).toBe('12px');
    expect(avatar.style.getPropertyValue('--avatar-hue')).toBe(String(getAvatarHue('Ana Torres')));
    expect(avatar.className).toBe('nb-avatar');
  });

  it('takes a named size, and an explicit one over it', () => {
    const { rerender } = render(<Avatar owner="Ana" variant="xl" />);
    expect(screen.getByRole('img').style.width).toBe('48px');

    rerender(<Avatar owner="Ana" variant="xl" size={20} />);
    expect(screen.getByRole('img').style.width).toBe('20px');
  });

  it('can be square, carry a class and be given its own name', () => {
    render(<Avatar shape="square" className="mine" alt="Sin asignar" />);

    const avatar = screen.getByRole('img', { name: 'Sin asignar' });
    expect(avatar.className).toBe('nb-avatar nb-avatar--square mine');
    expect(avatar.textContent).toBe('NA');
  });

  it('is called Avatar when it has neither an owner nor a name', () => {
    render(<Avatar />);

    expect(screen.getByRole('img', { name: 'Avatar' })).toBeTruthy();
  });
});
