
export interface ShortIdea {
  title: string;
  hook: string;
  description: string;
  visualStyle: string;
  estimatedEngagement: string;
  reasoning: string;
}

export interface AlternateHook {
  angle: string; // E.g. "Start with the Fall", "Start with the Silence"
  hookText: string; // The specific voiceover line
  visualStart: string; // Timestamp HH:MM:SS
  whyItWorks: string; // Detailed explanation: "This creates immediate questions about..."
}

export interface MarketIntel {
  topic: string;
  searchQuery: string;
  relevantLinks: Array<{ title: string; uri: string }>;
}

// THE PERMANENT MEMORY CORE
export interface DetailedLogEntry {
  timestamp: string; // HH:MM:SS
  visualAction: string; // Strictly what is seen
  audioContent: string; // Strictly what is heard (dialogue/sfx)
  mood: string; // The atmosphere at this specific second
}

export interface VideoAnalysis {
  mainTopic: string;
  summary: string;
  sentiment: string;
  viralityScore: number;
  shortIdeas: ShortIdea[];
  alternateHooks: AlternateHook[]; // Variable length list (can be 5, 10, 15...)
  keyMoments: string[];
  detailedLog: DetailedLogEntry[]; // <-- THE NEW FORENSIC MEMORY
  marketIntel?: MarketIntel; 
  fileUri?: string; 
  mimeType?: string;
}

export interface EditPoint {
  start: string; // HH:MM:SS format
  end: string;   // HH:MM:SS format
  visualCue: string; // Visual instruction (e.g. [HOOK] [ZOOM], [ARROW])
  spokenText: string; // Corresponding voiceover line
}

export interface ScriptResult {
  title: string;
  content: string; // Markdown formatted script
  tone: string;
  editPoints: EditPoint[]; // The Director's Shot List
}

export interface ScriptModifiers {
  isLooping: boolean;
  isEmotional: boolean;
  isHumorous: boolean;
  useZoomSplits: boolean;
}

export type HumorStyle = 'witty' | 'sarcastic' | 'slapstick' | 'relatable';
export type LoopStyle = 'sentence' | 'visual' | 'cyclic' | 'rhythm';

export enum AnalysisState {
  IDLE = 'IDLE',
  STAGED = 'STAGED', // File selected, waiting for config
  UPLOADING = 'UPLOADING',
  PROCESSING = 'PROCESSING',
  ANALYZING = 'ANALYZING',
  COMPLETE = 'COMPLETE',
  ERROR = 'ERROR',
}

export interface FileData {
  file: File;
  previewUrl: string;
  mimeType: string;
}

export type Language = 'en' | 'fr' | 'es' | 'pt' | 'ar';

export interface AnalysisConfig {
  enableDeepThinking: boolean;
  enableWebSearch: boolean;
  targetPlatform: 'TikTok' | 'Instagram Reels' | 'YouTube Shorts' | 'LinkedIn';
  language: Language;
}
