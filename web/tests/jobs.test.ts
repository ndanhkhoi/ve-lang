import { expect, it } from 'vitest';
import type { Plot } from '../src/rules/farm-state';
import { CROP_IDS } from '../src/rules/goods';
import { jobFor, PACE } from '../src/play/jobs';

const plot = (over: Partial<Plot>): Plot => ({ tilled: true, crop: 'lua', growth: 0, watered: false, fed: null, pest: null, pestNights: 0, ...over });

it('sets a trap for rats and sprays against insects', () => {
  expect(jobFor('cure', plot({ pest: 'chuot' }), 'lua')).toBe('trap');
  expect(jobFor('cure', plot({ pest: 'ray' }), 'lua')).toBe('spray');
  expect(jobFor('cure', plot({ pest: 'sau' }), 'lua')).toBe('spray');
});
it('has a movement of its own for feeding, sowing and every way of bringing in a crop', () => {
  expect(jobFor('feed', plot({}), 'lua')).toBe('strew');
  expect([jobFor('plant', plot({}), 'lua'), jobFor('plant', plot({}), 'khoai')]).toEqual(['sow', 'press']);
  expect([jobFor('harvest', plot({ crop: 'lua' }), 'lua'), jobFor('harvest', plot({ crop: 'khoai' }), 'lua'), jobFor('harvest', plot({ crop: 'ot' }), 'lua')]).toEqual(['reap', 'dig', 'pick']);
  for (const crop of CROP_IDS) expect(PACE).toHaveProperty(jobFor('harvest', plot({ crop }), crop));
});
