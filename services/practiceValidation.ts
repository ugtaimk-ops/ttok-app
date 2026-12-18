import type { PracticeLog } from "../src/types";

export type PracticeResult = Pick<PracticeLog, "totalScore" | "scores" | "voiceAnalysis" | "videoAnalysis" | "feedback">;

/** Reject incomplete evaluations before displaying or saving any measurements. */
export function normalizePracticeResult(value: unknown): PracticeResult {
  const invalid = (): never => { throw new Error("분석 결과가 완성되지 않았어요. 다시 시도해 주세요."); };
  const record = (input: unknown): Record<string, unknown> =>
    input && typeof input === "object" && !Array.isArray(input) ? input as Record<string, unknown> : invalid();
  const text = (input: unknown): string => typeof input === "string" && input.trim() ? input.trim() : invalid();
  const score = (input: unknown): number | null => input===null?null:
    typeof input === "number" && Number.isFinite(input) && input >= 0 && input <= 100 ? input : invalid();
  const source = record(value);
  score(source.totalScore);
  const rawScores = record(source.scores);
  const scores = {
    eye_contact: score(rawScores.eye_contact), voice: score(rawScores.voice),
    pronunciation: score(rawScores.pronunciation), posture: score(rawScores.posture),
    gestures: score(rawScores.gestures), expression: score(rawScores.expression),
  };
  const voice = record(source.voiceAnalysis);
  const video = record(source.videoAnalysis);
  const fillerWordsCount = voice.fillerWordsCount;
  if (fillerWordsCount!==null && (typeof fillerWordsCount !== "number" || !Number.isSafeInteger(fillerWordsCount) || fillerWordsCount < 0)) invalid();
  if (!Array.isArray(source.feedback) || source.feedback.length < 3 || source.feedback.length > 5) invalid();
  const feedback = Array.from(source.feedback as unknown[], text);
  // These legacy, undisplayed fields are absent from the current API contract.
  // Keep their shape compatible without inventing a successful observation.
  const optionalText = (input: unknown): string => input == null ? "분석 불가" : text(input);
  const measurable=Object.values(scores).filter((n):n is number=>n!==null);
  return {
    totalScore: measurable.length?Math.round(measurable.reduce((sum,n)=>sum+n,0)/measurable.length):null,
    scores,
    voiceAnalysis: {
      speed: text(voice.speed), pronunciation: text(voice.pronunciation), pauses: text(voice.pauses),
      fillerWordsCount: fillerWordsCount as number,
      intonation: optionalText(voice.intonation), volume: optionalText(voice.volume),
      anxiety: optionalText(voice.anxiety), connectivity: optionalText(voice.connectivity),
    },
    videoAnalysis: {
      eyeContact: text(video.eyeContact), posture: text(video.posture),
      gestures: text(video.gestures), expression: text(video.expression),
      movement: optionalText(video.movement), bodySway: optionalText(video.bodySway),
    },
    feedback,
  };
}
