import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePracticeResult } from '../services/practiceValidation.ts';

const valid = () => ({
  totalScore: 70,
  scores: { eye_contact: 0, voice: 100, pronunciation: 70, posture: 80, gestures: 90, expression: 80 },
  voiceAnalysis: { speed: '빠름', pronunciation: '또렷함', fillerWordsCount: 0, pauses: '쉼 부족' },
  videoAnalysis: { eyeContact: '시선 분산', posture: '바름', gestures: '반복됨', expression: '차분함' },
  feedback: [' 첫 문장을 천천히 말해요. ', '청중을 바라봐요.', '문장 사이에 쉬어요.'],
});

test('valid scores, real zero count and measured text survive; total uses the six actual scores', () => {
  const input = valid();
  const snapshot = structuredClone(input);
  const result = normalizePracticeResult(input);
  assert.equal(result.totalScore, 70);
  assert.deepEqual(result.scores, input.scores);
  assert.equal(result.voiceAnalysis.fillerWordsCount, 0);
  assert.equal(result.voiceAnalysis.speed, '빠름');
  assert.equal(result.feedback[0], input.feedback[0].trim());
  assert.equal(result.voiceAnalysis.volume, '분석 불가');
  assert.equal(result.videoAnalysis.bodySway, '분석 불가');
  assert.deepEqual(input, snapshot);
  assert.deepEqual(normalizePracticeResult(result), result);
});

test('totals are rounded consistently and never contradict category scores', () => {
  const input = valid();
  input.totalScore = 99;
  input.scores.voice = 99;
  assert.equal(normalizePracticeResult(input).totalScore, 70);
  for (const value of [0, 100]) {
    input.totalScore = value;
    Object.keys(input.scores).forEach(key => { input.scores[key] = value; });
    assert.equal(normalizePracticeResult(input).totalScore, value);
  }
});

test('available scores and supplied totals must be finite numbers within 0..100', () => {
  for (const field of ['totalScore', ...Object.keys(valid().scores)]) {
    for (const value of [undefined, NaN, Infinity, -Infinity, -1, 101, '70', {}, []]) {
      const input = valid();
      if (field === 'totalScore') input.totalScore = value;
      else input.scores[field] = value;
      assert.throws(() => normalizePracticeResult(input), `${field}: ${String(value)}`);
    }
  }
});

test('every displayed analysis field is required, never fabricated from a positive default', () => {
  for (const group of ['voiceAnalysis', 'videoAnalysis']) {
    for (const field of Object.keys(valid()[group]).filter(key => key !== 'fillerWordsCount')) {
      for (const value of [undefined, null, '', '  ', 0, {}, []]) {
        const input = valid();
        input[group][field] = value;
        assert.throws(() => normalizePracticeResult(input), `${group}.${field}`);
      }
    }
  }
});

test('filler counts must be explicit nonnegative safe integers; no zero inferred', () => {
  for (const value of [undefined, '', '0', -1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const input = valid();
    input.voiceAnalysis.fillerWordsCount = value;
    assert.throws(() => normalizePracticeResult(input));
  }
});

test('explicit unavailable scores are N/A, excluded from total instead of scored as zero',()=>{
  const input=valid();input.scores.eye_contact=null;
  const normalized=normalizePracticeResult(input);
  assert.equal(normalized.scores.eye_contact,null);
  assert.equal(normalized.totalScore,Math.round(Object.values(input.scores).filter(n=>n!==null).reduce((a,b)=>a+b,0)/5));
  for(const key of Object.keys(input.scores))input.scores[key]=null;
  input.totalScore=null;input.voiceAnalysis.fillerWordsCount=null;
  assert.equal(normalizePracticeResult(input).totalScore,null);
  assert.equal(normalizePracticeResult(input).voiceAnalysis.fillerWordsCount,null);
});

test('malformed feedback cannot reach a render or be saved as a scored evaluation', () => {
  for (const feedback of [undefined, null, {}, 'excellent', [], ['a', 'b'], ['a', {}, 'c'],
    ['a', null, 'c'], ['a', '', 'c'], ['a', ' ', 'c'], ['a', ['b'], 'c'], Array(3),
    ['a', 'b', 'c', 'd', 'e', 'f']]) {
    assert.throws(() => normalizePracticeResult({ ...valid(), feedback }));
  }
});

test('nonobjects, arrays and missing nested structures are rejected', () => {
  for (const input of [null, undefined, [], 'text', {}, { ...valid(), scores: [] },
    { ...valid(), voiceAnalysis: null }, { ...valid(), videoAnalysis: {} }]) {
    assert.throws(() => normalizePracticeResult(input));
  }
});

test('legacy unshown measurements are preserved when provided, never replaced by inferred successes', () => {
  const input = valid();
  input.voiceAnalysis.volume = '작음';
  input.videoAnalysis.movement = '움직임 많음';
  const result = normalizePracticeResult(input);
  assert.equal(result.voiceAnalysis.volume, '작음');
  assert.equal(result.videoAnalysis.movement, '움직임 많음');
  input.voiceAnalysis.volume = {};
  assert.throws(() => normalizePracticeResult(input));
});
