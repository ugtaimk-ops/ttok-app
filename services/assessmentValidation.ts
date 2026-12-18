export interface AssessmentExtraction extends Record<string, unknown> {
  title: string;
  subject: string;
  dueDate: string;
  dueDateText: string;
  supplies: string;
  criteria: string;
  submissionMethod: string;
  presentationTime: string;
}

/** Canonical Gregorian date, with an explicit year; never rolls invalid days forward. */
export function isRealDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return day <= [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

/** Preserve extraction text/metadata; uncertain dates stay text, never become today. */
export function normalizeAssessmentExtraction(value: unknown): AssessmentExtraction {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("수행평가 추출 결과를 확인할 수 없어요. 다시 스캔해 주세요.");
  }
  const source = value as Record<string, unknown>;
  const text = (key: string): string => {
    const field = source[key];
    if (field == null) return "";
    if (typeof field !== "string") throw new Error(`추출된 ${key} 항목을 확인해 주세요.`);
    return field;
  };
  const rawDate = text("dueDate");
  return {
    ...source,
    title: text("title"), subject: text("subject"),
    dueDate: isRealDate(rawDate) ? rawDate : "",
    dueDateText: text("dueDateText") || rawDate,
    supplies: text("supplies"), criteria: text("criteria"),
    submissionMethod: text("submissionMethod"), presentationTime: text("presentationTime"),
  };
}

export function requireConfirmedAssessmentDate(value: unknown, confirmed: boolean): string {
  if (!isRealDate(value)) throw new Error("연도를 포함한 실제 제출 날짜를 선택해 주세요.");
  if (confirmed !== true) throw new Error("제출 날짜를 직접 확인한 뒤 확인란을 선택해 주세요.");
  return value;
}
