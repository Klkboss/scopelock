import type { DimensionId, ProjectTypeId } from "./types";

export interface DimensionDef {
  id: DimensionId;
  title: string;
  /** What a missing item means, shown as the finding's value. */
  missingValue: string;
  /** Default question for the client. */
  question: string;
  /** Base importance when ranking questions (higher = asked first). */
  weight: number;
  /** Words that show the request touches this dimension (used by the scope guard's rule mode). */
  keywords: string[];
}

export const DIMENSIONS: DimensionDef[] = [
  {
    id: "purpose",
    title: "Purpose and audience",
    missingValue: "The goal of the project and who it is for",
    question: "What is the main goal of this project, and who is it for?",
    weight: 3,
    keywords: ["goal", "purpose", "audience", "customers", "users", "target"],
  },
  {
    id: "deliverables",
    title: "Deliverables",
    missingValue: "What exactly will be delivered",
    question: "What exactly should be delivered? Please list the pages, screens or files you expect.",
    weight: 9,
    keywords: ["page", "pages", "screen", "screens", "logo", "video", "videos", "reel", "reels", "post", "posts", "article", "blog", "section"],
  },
  {
    id: "features",
    title: "Features",
    missingValue: "Which features are needed at launch",
    question: "Which features must it have at launch, and which can wait for later?",
    weight: 8,
    keywords: ["feature", "login", "signup", "search", "filter", "cart", "checkout", "ordering", "order", "booking", "chat", "form", "dashboard", "admin"],
  },
  {
    id: "content",
    title: "Content",
    missingValue: "Who provides the text, images and other content",
    question: "Who will provide the text, images and other content, and by when?",
    weight: 7,
    keywords: ["content", "text", "photos", "images", "pictures", "copy", "footage", "music", "menu"],
  },
  {
    id: "design",
    title: "Look and feel",
    missingValue: "The visual style to follow",
    question: "Could you share 2–3 designs you like, or brand colours and fonts we should follow?",
    weight: 5,
    keywords: ["design", "look", "style", "colour", "color", "theme", "font", "brand", "modern", "premium"],
  },
  {
    id: "platform",
    title: "Platform and tech",
    missingValue: "Where it will run and any required technology",
    question: "Where should this run or be published, and is any specific technology required?",
    weight: 4,
    keywords: ["android", "ios", "web", "wordpress", "shopify", "react", "instagram", "youtube", "platform"],
  },
  {
    id: "integrations",
    title: "Integrations and data",
    missingValue: "Connections to payments, bookings, email or existing data",
    question: "Does it need to connect to anything, such as payments, bookings, email or existing data?",
    weight: 4,
    keywords: ["payment", "payments", "razorpay", "paytm", "upi", "stripe", "api", "integration", "whatsapp", "email", "database", "crm", "google"],
  },
  {
    id: "deadline",
    title: "Deadline",
    missingValue: "The delivery date",
    question: "What exact date do you need this by, and is that date fixed?",
    weight: 9,
    keywords: ["deadline", "date", "by", "before", "asap", "urgent", "week", "weeks", "month", "days", "friday", "monday"],
  },
  {
    id: "budget",
    title: "Budget",
    missingValue: "The budget and what it covers",
    question: "What budget have you set for this, and does it cover everything or only the build?",
    weight: 8,
    keywords: ["budget", "price", "cost", "pay", "rate", "quote", "rs", "inr", "₹", "k"],
  },
  {
    id: "revisions",
    title: "Revisions",
    missingValue: "How many rounds of changes are included",
    question: "How many rounds of changes should the price include?",
    weight: 5,
    keywords: ["revision", "revisions", "changes", "edits", "iterations", "feedback"],
  },
  {
    id: "acceptance",
    title: "Definition of done",
    missingValue: "How the work will be judged finished, and who approves it",
    question: "How will we know the project is finished, and who gives the final approval?",
    weight: 6,
    keywords: ["done", "approve", "approval", "final", "sign off", "launch", "live", "go live"],
  },
  {
    id: "handover",
    title: "Hosting and handover",
    missingValue: "Hosting, maintenance and what is handed over",
    question: "Who will host and maintain it after delivery, and what should be handed over (files, logins, source)?",
    weight: 2,
    keywords: ["hosting", "domain", "maintenance", "support", "source", "files", "handover", "server"],
  },
];

export const DIMENSION_BY_ID: Record<DimensionId, DimensionDef> = Object.fromEntries(
  DIMENSIONS.map((d) => [d.id, d]),
) as Record<DimensionId, DimensionDef>;

export interface ProjectTypeDef {
  id: ProjectTypeId;
  label: string;
  keywords: string[];
  /** Dimensions this kind of project must settle. Others are only reported if the request mentions them. */
  relevant: DimensionId[];
  /** Dimensions that matter most for pricing this kind of work. */
  critical: DimensionId[];
  /** Type-specific wording for some questions. */
  questions: Partial<Record<DimensionId, string>>;
}

const ALL: DimensionId[] = DIMENSIONS.map((d) => d.id);

export const PROJECT_TYPES: ProjectTypeDef[] = [
  {
    id: "website",
    label: "Website",
    keywords: ["website", "web site", "site", "landing page", "webpage", "web page", "homepage", "wordpress", "shopify", "domain"],
    relevant: ALL,
    critical: ["deliverables", "features", "content", "deadline", "budget"],
    questions: {
      deliverables: "Which pages should the website have? Please list them.",
      platform: "Do you already have a domain and hosting, or should we set them up?",
    },
  },
  {
    id: "app",
    label: "Mobile or web app",
    keywords: ["app", "application", "android", "ios", "iphone", "play store", "app store", "apk", "flutter", "mobile"],
    relevant: ALL,
    critical: ["deliverables", "features", "platform", "deadline", "budget"],
    questions: {
      deliverables: "Which screens or user journeys must the first version include?",
      platform: "Should the app run on Android, iOS or both?",
      handover: "After launch, who will maintain the app and pay for app-store accounts and servers?",
    },
  },
  {
    id: "branding",
    label: "Branding and graphic design",
    keywords: ["logo", "branding", "brand identity", "visiting card", "business card", "poster", "flyer", "banner", "packaging", "graphic", "graphics", "social media post", "thumbnail"],
    relevant: ["purpose", "deliverables", "content", "design", "deadline", "budget", "revisions", "acceptance", "handover"],
    critical: ["deliverables", "design", "deadline", "budget", "revisions"],
    questions: {
      deliverables: "Which items do you need (for example logo, colour palette, business card), and in which file formats?",
      handover: "Do you need the editable source files as well as the final exports?",
    },
  },
  {
    id: "video",
    label: "Video and editing",
    keywords: ["video", "videos", "reel", "reels", "editing", "edit", "youtube", "shorts", "animation", "motion graphics", "footage", "vlog"],
    relevant: ["purpose", "deliverables", "content", "design", "platform", "deadline", "budget", "revisions", "acceptance", "handover"],
    critical: ["deliverables", "content", "deadline", "budget", "revisions"],
    questions: {
      deliverables: "How many videos do you need, how long should each be, and in what format (for example 9:16 reels)?",
      content: "Will you provide the raw footage, music and any text, or should we source them?",
      platform: "Where will the videos be posted (for example Instagram, YouTube), so we export the right sizes?",
    },
  },
  {
    id: "writing",
    label: "Writing and content",
    keywords: ["blog", "blogs", "article", "articles", "content writing", "copywriting", "copy", "captions", "seo", "script", "newsletter"],
    relevant: ["purpose", "deliverables", "content", "platform", "deadline", "budget", "revisions", "acceptance"],
    critical: ["deliverables", "purpose", "deadline", "budget", "revisions"],
    questions: {
      deliverables: "How many pieces do you need, how long should each be, and on which topics?",
      content: "Will you share source material or research, or should we research each topic ourselves?",
    },
  },
  {
    id: "other",
    label: "Other project",
    keywords: [],
    relevant: ["purpose", "deliverables", "content", "deadline", "budget", "revisions", "acceptance"],
    critical: ["deliverables", "deadline", "budget"],
    questions: {},
  },
];

export const PROJECT_TYPE_BY_ID: Record<ProjectTypeId, ProjectTypeDef> = Object.fromEntries(
  PROJECT_TYPES.map((t) => [t.id, t]),
) as Record<ProjectTypeId, ProjectTypeDef>;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Count whole-word keyword hits for each project type and pick the strongest. */
export function detectProjectType(text: string): { type: ProjectTypeId; score: number } {
  const lower = text.toLowerCase();
  let best: { type: ProjectTypeId; score: number } = { type: "other", score: 0 };
  for (const t of PROJECT_TYPES) {
    let score = 0;
    for (const k of t.keywords) {
      const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(k)}(?=$|[^a-z0-9])`, "g");
      score += (lower.match(re) ?? []).length;
    }
    if (score > best.score) best = { type: t.id, score };
  }
  return best;
}

export function questionFor(dimension: DimensionId, type: ProjectTypeId): string {
  return PROJECT_TYPE_BY_ID[type].questions[dimension] ?? DIMENSION_BY_ID[dimension].question;
}
