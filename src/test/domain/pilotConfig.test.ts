import { describe, expect, it } from 'vitest';
import { readPilotConfig } from '../../services/pilotConfig';

const env = {
  VITE_PILOT_FIREBASE_API_KEY: 'AIza' + 'x'.repeat(35),
  VITE_PILOT_FIREBASE_APP_ID: '1:123:web:aabbcc',
  VITE_SERVER_API_URL: 'https://br-twilight-darkness-bg1c0xrm-tossitpilotapi.compute.c-7.eu-central-1.aws.neon.tech/',
  VITE_DATE_POLICY_V2_ENABLED: 'true',
};
describe('isolated pilot configuration', () => {
  it('pins Firebase to the pilot project', () => {
    expect(readPilotConfig(env)).toMatchObject({
      projectId: 'tossit-iphone-pilot', authDomain: 'tossit-iphone-pilot.firebaseapp.com', messagingSenderId: '123',
    });
  });
  it.each([
    { VITE_SERVER_API_URL: '' },
    { VITE_SERVER_API_URL: 'https://br-live-tossitapi.compute.c-7.eu-central-1.aws.neon.tech/' },
    { VITE_SERVER_API_URL: 'https://br-test-tossitpilotapi.compute.c-7.eu-central-1.aws.neon.tech.attacker.test/' },
    { VITE_SERVER_API_URL: 'http://br-test-tossitpilotapi.compute.c-7.eu-central-1.aws.neon.tech/' },
    { VITE_PILOT_FIREBASE_API_KEY: '' },
    { VITE_PILOT_FIREBASE_APP_ID: '' },
    { VITE_DATE_POLICY_V2_ENABLED: 'false' },
    { VITE_USE_FIREBASE_EMULATORS: 'true' },
  ])('refuses incomplete or unsafe config %j', invalid => {
    expect(() => readPilotConfig({ ...env, ...invalid })).toThrow(/refusing to use live services/);
  });
});
