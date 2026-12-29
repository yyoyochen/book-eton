import { gesture } from '../src/eton-spin';
import { expect, test } from 'vitest';
import { blank, familiarity, pet, remember, visit } from '../src/eton-memory';
const noon = new Date(2026,11,16,12).getTime();
const day = 86400000;
test('only active days count and both kinds of bonus are capped daily',()=>{
  const m=blank();
  expect(visit(m,noon,258,10)).toBe('hello');
  expect(m.bonus).toBe(0);
  pet(m); pet(m);
  visit(m,noon+100,259,11);
  visit(m,noon+200,260,12);
  expect(m.bonus).toBe(1);
  expect(familiarity(m)).toBe(0);
  remember(m,'hello');
  expect(visit(m,noon+20*day,260,12)).toBe('back');
  expect(familiarity(m)).toBe(1);
  for(let i=21;i<=47;i++) visit(m,noon+i*day,260,12);
  expect(familiarity(m)).toBe(3);
});
test('a tab switch cannot start a session or repeat a greeting',()=>{
  const m=blank();
  visit(m,noon,99,0);
  remember(m,'hello');
  expect(visit(m,noon+29*60000,100,0)).toBeUndefined();
  expect(m.spoke).toBe(true);
  expect(visit(m,noon+11*3600000,100,0)).toBe('night');
  expect(m.spoke).toBe(false);
});

test('only a deliberate fast horizontal stroke spins Eton', () => {
  expect(gesture(3, 4, 95)).toBe('tap');
  expect(gesture(18, 1, 22)).toBe('pet');
  expect(gesture(48, 5, 290)).toBe('pet');
  expect(gesture(48, 5, 70)).toBe('spin');
  expect(gesture(-48, 5, 70)).toBe('spin');
  expect(gesture(40, 64, 60)).toBe('scroll');
});
