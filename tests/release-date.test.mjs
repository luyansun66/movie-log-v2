import test from 'node:test';
import assert from 'node:assert/strict';
import { formatCalendarDate, releaseDateInputValue, releaseDateLabel } from '../src/release-date.js';

test('release dates are formatted to the day for display and editing', () => {
  assert.equal(formatCalendarDate('2023-08-23'), '2023年8月23日');
  assert.equal(releaseDateLabel({ releaseDate: '2023-08-23' }), '2023年8月23日');
  assert.equal(releaseDateLabel({ releaseDate: '2023-08-23', year: '1999' }), '2023年8月23日');
  assert.equal(releaseDateLabel({ year: '2023-08-23' }), '2023年8月23日');
  assert.equal(releaseDateLabel({ year: '2023' }), '2023');
  assert.equal(releaseDateInputValue({ releaseDate: '2023-08-23', year: '1999' }), '2023-08-23');
  assert.equal(releaseDateInputValue({ year: '2023-08-23' }), '2023-08-23');
});

test('invalid release dates are not shown or used to prefill the date input', () => {
  assert.equal(formatCalendarDate('2023-02-30'), '');
  assert.equal(formatCalendarDate('2023-8-3'), '');
  assert.equal(releaseDateLabel({ releaseDate: 'not-a-date', year: '2023' }), '2023');
  assert.equal(releaseDateInputValue({ releaseDate: '2023-02-30', year: '2023' }), '');
  assert.equal(releaseDateLabel({}), '');
});
