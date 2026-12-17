import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from './register.ts';

const originalDescriptor = Object.getOwnPropertyDescriptor(navigator, 'serviceWorker');

function fakeServiceWorker() {
  const fake = {
    register: vi.fn().mockResolvedValue({}),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    controller: null,
    ready: Promise.resolve({}),
    getRegistrations: vi.fn().mockResolvedValue([]),
    getRegistration: vi.fn().mockResolvedValue(null),
  };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    writable: true,
    value: fake,
  });
  return fake;
}

afterEach(() => {
  if (originalDescriptor) {
    Object.defineProperty(navigator, 'serviceWorker', originalDescriptor);
  } else {
    // @ts-expect-error restoring a property that did not exist before
    delete navigator.serviceWorker;
  }
  vi.restoreAllMocks();
});

describe('registerServiceWorker', () => {
  it('registers sw.js under the app base in production builds', () => {
    const fake = fakeServiceWorker();
    registerServiceWorker({ prod: true, base: '/' });
    expect(fake.register).toHaveBeenCalledTimes(1);
    expect(fake.register).toHaveBeenCalledWith('/sw.js');
  });

  it('respects a non-root base path', () => {
    const fake = fakeServiceWorker();
    registerServiceWorker({ prod: true, base: '/prime/' });
    expect(fake.register).toHaveBeenCalledWith('/prime/sw.js');
  });

  it('is a no-op in development', () => {
    const fake = fakeServiceWorker();
    registerServiceWorker({ prod: false, base: '/' });
    expect(fake.register).not.toHaveBeenCalled();
  });

  it('does nothing when service worker support is missing', () => {
    const hadSw = 'serviceWorker' in navigator;
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: undefined });
    expect(() => registerServiceWorker({ prod: true })).not.toThrow();
    if (hadSw && originalDescriptor)
      Object.defineProperty(navigator, 'serviceWorker', originalDescriptor);
  });

  it('survives a registration rejection', () => {
    const fake = fakeServiceWorker();
    fake.register.mockRejectedValue(new Error('blocked'));
    expect(() => registerServiceWorker({ prod: true, base: '/' })).not.toThrow();
  });
});
