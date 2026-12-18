export interface UserProfile {
  creditMigrationRequired?: boolean;
  aiCredits?: {balance:number; plans:string[]; expiresAt:number|null;nextGrantAt?:number|null;policyVersion?:number;verification?:string};
  name: string;
  school: string;
  schoolCode?: string;
  officeCode?: string;
  officeName?: string;
  schoolKind?: string;
  grade: string;
  classNum: string;
  goal: string;
  avatarUrl: string;
  uid?: string;
  displayName?: string;
  email?: string;
  photoURL?: string;
  // Server-managed (services/usageService.ts) - the client never writes these,
  // only reads them for display. Absent until the first AI call of a given month.
  isPremium?: boolean;
  aiUsageCount?: number;
  aiUsageMonth?: string;
  aiQuota?: {
    mode: "paid" | "free";
    adFree: boolean;
    plans: Array<{ planId: "basic" | "pro" | "plus"; total: number; remaining: number; periodEnd: number }>;
    subscriptionRemaining: number;
    rewardRemaining: number;
    freeRemaining: number;
  };
  aiProblemSolveCalls?: number;
  aiEstimatedCostMonth?: string;
  aiEstimatedCostUsd?: number;
}

export type TodoCategory = "homework" | "general" | "exam" | "assessment";

export interface TodoItem {
  id: string;
  text: string;
  completed: boolean;
  dueDate: string;
  category: TodoCategory;
  subject?: string;
}

export interface ScheduleItem {
  id: string;
  title: string;
  date: string;
  subject: string;
  supplies?: string;
  dueDate?: string;
  criteria?: string;
  submissionMethod?: string;
  presentationTime?: string;
  type: "assessment" | "exam" | "study" | "homework";
}

export interface ScriptItem {
  id: string;
  title: string;
  topic: string;
  script: string;
  outline: string[];
  tips: string[];
  date: string;
  time: string;
  grade: string;
  subject: string;
  audience: string;
  tone: string;
  purpose: string;
  style: string;
}

export interface PracticeLog {
  id: string;
  topic: string;
  date: string;
  totalScore: number | null;
  duration: number;
  scores: {
    eye_contact: number | null;
    voice: number | null;
    pronunciation: number | null;
    posture: number | null;
    gestures: number | null;
    expression: number | null;
  };
  voiceAnalysis: {
    speed: string;
    pronunciation: string;
    intonation: string;
    volume: string;
    pauses: string;
    anxiety: string;
    fillerWordsCount: number | null;
    connectivity: string;
  };
  videoAnalysis: {
    eyeContact: string;
    posture: string;
    expression: string;
    gestures: string;
    movement: string;
    bodySway: string;
  };
  feedback: string[];
}

export interface StudyItem {
  id: string;
  title: string;
  actionType: "summary" | "quiz" | "note" | "question";
  content: string;
  extraData: string[];
  date: string;
  sourceText?: string;
}
