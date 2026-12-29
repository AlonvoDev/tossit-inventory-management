import { expect, it } from 'vitest';
import { demoOrigin } from './demoOrigin';

const app = 'https://app.example';
it('accepts an isolated HTTPS origin', () => {
  expect(demoOrigin('https://demo.example/', app)).toBe('https://demo.example');
});
it.each([undefined, '', '/demo', app, 'http://demo.example', 'javascript:alert(1)',
  'https://user@demo.example', 'https://demo.example/login', 'https://demo.example/?data=x',
  'https://demo.example/#secret'])('hides the demo link for %s', value => {
  expect(demoOrigin(value, app)).toBeUndefined();
});
