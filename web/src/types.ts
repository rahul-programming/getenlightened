export type StreamSlug = "yoga" | "tantra" | "kashmir-shaivism" | "buddhism" | "stoicism";
export type ReaderTheme = "paper" | "light" | "dark";
export type FontFamily = "serif" | "sans";

export interface VersionManifest {
  buildVersion: string;
  generatedAt: string;
  verifiedBooks: number;
  totalBooks: number;
  files: Record<string, string>;
}

export interface CatalogBook {
  id: string;
  slug: string;
  stream: StreamSlug;
  streamName: string;
  subtheme: string;
  tier: number;
  priorityRank: number;
  title: string;
  author: string;
  focus: string;
  bookClass: string;
  status: "verified" | "in_progress" | "pending";
  sourceMode: "web_source" | "memory_only" | string;
  estimatedOrigChars: number;
  minTargetChars: number;
  contentChars: number;
  actualChars: number;
  targetChapters: number;
  chaptersDone: number;
  contentHash: string;
}

export interface CatalogPayload {
  totalBooks: number;
  verifiedBooks: number;
  books: CatalogBook[];
}

export interface DiagramNode {
  id?: string;
  label?: string;
  title?: string;
  sublabel?: string;
  detail?: string;
  description?: string;
  color?: string;
}

export interface DiagramQuadrant {
  label?: string;
  title?: string;
  detail?: string;
  description?: string;
  color?: string;
}

export interface ComparisonSide {
  title: string;
  badge?: string;
  subtitle?: string;
  items?: string[];
  points?: string[];
}

export interface BookDiagram {
  type: "cycle" | "flow" | "matrix" | "comparison" | "timeline";
  title: string;
  caption?: string;
  nodes?: DiagramNode[];
  quadrants?: DiagramQuadrant[];
  comparison?: {
    sideA: ComparisonSide;
    sideB: ComparisonSide;
  };
}

export interface ChartDatum {
  label: string;
  value: number;
  color?: string;
  note?: string;
}

export interface BookChart {
  type: "bar" | "horizontal_bar" | "line" | "donut" | "stacked_bar";
  title: string;
  caption?: string;
  unit?: string;
  data: ChartDatum[];
}

export interface BookTable {
  title: string;
  caption?: string;
  headers: string[];
  rows: (string | number)[][];
}

export interface BookChapter {
  id: string;
  order: number;
  headline: string;
  sectionScope?: string;
  scope?: string;
  content: string;
  keyTerms?: { term: string; meaning: string }[];
  crossStreamParallels?: { stream: string; concept: string; relation: string }[];
  keyTakeaway?: string;
  diagram?: BookDiagram;
  charts?: BookChart[];
  tables?: BookTable[];
  exercises?: { title: string; fullText: string }[];
  origChars?: number;
  minTargetChars?: number;
  generatedContentChars?: number;
  pctOfOriginal?: number;
  origBasis?: string;
}

export interface MindMapNode {
  label: string;
  description?: string;
  children?: MindMapNode[];
}

export interface BookDetail {
  id: string;
  slug: string;
  stream: StreamSlug;
  streamName: string;
  subtheme: string;
  tier: number;
  title: string;
  author: string;
  sourceMode: string;
  sourceNote?: string;
  verifiedUrls?: string[];
  webVerificationSummary?: string;
  estimatedOrigChars: number;
  minTargetChars: number;
  contentChars: number;
  actualChars: number;
  pctOfOriginal: number;
  neutralAwarenessFraming?: string;
  crossStreamSynthesis?: Record<string, string>;
  onePageSummary: {
    elevatorPitch?: string;
    executiveSummary?: string;
    coreThesis?: string;
    keyPillars?: { title: string; description: string }[];
    frameworkName?: string;
    frameworkSummary?: string;
    frameworkSteps?: { step: number; name: string; summary: string }[];
    readingRoadmap?: { goalOrAudience: string; recommendedChapters: string; rationale: string }[];
    strengths?: (string | { title?: string; name?: string; description?: string; summary?: string })[];
    internalTensionsAndDebates?: (string | { title?: string; name?: string; description?: string; summary?: string })[];
    blindSpotsAndCounterarguments?: (string | { title?: string; name?: string; description?: string; summary?: string })[];
  };
  blinks: BookChapter[];
  ideaCards?: { id: string; type: string; title: string; content: string }[];
  textualAnalogies?: { title: string; explanation: string }[];
  mindMap?: MindMapNode;
}

export interface ProtocolStep {
  phase: string;
  timing: string;
  instruction: string;
  mechanism: string;
  precaution: string;
}

export interface ProtocolItem {
  id: string;
  slug: string;
  title: string;
  category: string;
  summary: string;
  canonRefs: string[];
  steps: ProtocolStep[];
  contraindications?: string[];
}

export interface ProtocolsPayload {
  protocols: ProtocolItem[];
}

export interface StrategyPayload {
  title: string;
  diagrams: { filename: string; title: string; path: string }[];
  sections: { title: string; markdown: string }[];
}

export interface ReaderSettings {
  theme: ReaderTheme;
  fontFamily: FontFamily;
  fontSize: number;
  lineHeight: number;
}
