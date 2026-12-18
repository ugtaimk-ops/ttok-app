import test from 'node:test';
import assert from 'node:assert/strict';
import { isRealDate, normalizeAssessmentExtraction, requireConfirmedAssessmentDate } from '../services/assessmentValidation.ts';

test('strict real Gregorian dates include leap centuries and early explicit years', () => {
  for (const date of ['2024-02-29', '2000-02-29', '2026-11-28', '0001-01-01', '0099-12-31', '9999-12-31']) {
    assert.equal(isRealDate(date), true, date);
  }
});

test('invalid, ambiguous and yearless dates never roll forward or acquire a year', () => {
  for (const date of [undefined, null, 20261128, {}, '', '11-28', '11월 28일', '내일', '미정',
    '2026-02-29', '1900-02-29', '2100-02-29', '2026-04-31', '0000-01-01',
    '2026-00-01', '2026-13-01', '2026-01-00', '2026-01-32', '2026-1-01',
    '2026-11-28T00:00:00Z', ' 2026-11-28', '2026-11-28\n', '2026/11/28']) {
    assert.equal(isRealDate(date), false, String(date));
  }
});

test('uncertain extraction stays visible and other legacy text/metadata is preserved without mutation', () => {
  for (const dueDate of ['', '11월 28일', '다음 주 금요일', '2026-02-30']) {
    const input = { title: '보고서', subject: '과학', dueDate, criteria: '원문 그대로', legacy: { id: 7 } };
    const snapshot = structuredClone(input);
    const result = normalizeAssessmentExtraction(input);
    assert.equal(result.dueDate, '');
    assert.equal(result.dueDateText, dueDate);
    assert.equal(result.criteria, input.criteria);
    assert.deepEqual(result.legacy, input.legacy);
    assert.deepEqual(input, snapshot);
    assert.deepEqual(normalizeAssessmentExtraction(result), result);
    assert.throws(() => requireConfirmedAssessmentDate(result.dueDate, true));
  }
});

test('missing date stays empty and explicit source text survives a confirmed date selection', () => {
  assert.equal(normalizeAssessmentExtraction({}).dueDate, '');
  assert.equal(normalizeAssessmentExtraction({ dueDate: null }).dueDate, '');
  const result = normalizeAssessmentExtraction({ dueDate: '2026-12-01', dueDateText: '12월 초 예정' });
  assert.equal(result.dueDateText, '12월 초 예정');
  assert.equal(result.dueDate, '2026-12-01');
  assert.throws(() => requireConfirmedAssessmentDate(result.dueDate, false));
  assert.throws(() => requireConfirmedAssessmentDate(result.dueDate, 'true'));
  assert.equal(requireConfirmedAssessmentDate(result.dueDate, true), '2026-12-01');
});

test('malformed extraction fields cannot become unsafe editable/rendered values', () => {
  for (const input of [null, [], 'text', 42, { dueDate: {} }, { title: [] }, { criteria: 3 }, { dueDateText: {} }]) {
    assert.throws(() => normalizeAssessmentExtraction(input));
  }
});
