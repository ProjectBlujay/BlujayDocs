// The landing pages' facts, which the sync takes from the engine (scripts/sync/landing.ts) and writes to
// .cache/landing.json before every build and dev server. Read through a glob, so a checkout that hasn't synced yet
// still type-checks and builds: its pages then show what needs no facts.
import type { LandingData } from '../../scripts/sync/landing.ts';
import { landingDataOf } from './facts.ts';

const files = import.meta.glob<unknown>('../../.cache/landing.json', { eager: true, import: 'default' });

export const landing: LandingData = landingDataOf(Object.values(files)[0]);
