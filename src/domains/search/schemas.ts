import { z } from "zod";

export const SEARCH_ENTITY_TYPES = [
  "task",
  "goal",
  "habit",
  "event",
  "reminder",
  "transaction",
  "subscription",
  "note",
  "document",
  "conversation",
  "memory",
] as const;

export type SearchEntityType = (typeof SEARCH_ENTITY_TYPES)[number];

export const searchEntityTypeSchema = z.enum(SEARCH_ENTITY_TYPES);

export const searchQuerySchema = z.object({
  workspaceId: z.string().trim().min(1).optional(),
  q: z.string().trim().min(1, "Enter a search query.").max(160),
  types: z.array(searchEntityTypeSchema).optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  folderId: z.string().trim().min(1).optional(),
  category: z.string().trim().max(80).optional(),
  limit: z.number().int().min(1).max(100).default(40),
});

export interface SearchResultItem {
  id: string;
  type: SearchEntityType;
  title: string;
  snippet: string;
  date: string;
  source: string;
  href: string;
  score: number;
}

export const SEARCH_TYPE_META: Record<
  SearchEntityType,
  { label: string; source: string; href: string }
> = {
  task: { label: "Task", source: "Tasks", href: "/tasks" },
  goal: { label: "Goal", source: "Goals", href: "/goals" },
  habit: { label: "Habit", source: "Habits", href: "/habits" },
  event: { label: "Event", source: "Schedule", href: "/schedule" },
  reminder: { label: "Reminder", source: "Reminders", href: "/schedule" },
  transaction: { label: "Transaction", source: "Finance", href: "/finance" },
  subscription: { label: "Subscription", source: "Finance", href: "/finance" },
  note: { label: "Note", source: "Knowledge", href: "/knowledge" },
  document: { label: "Document", source: "Documents", href: "/documents" },
  conversation: { label: "Conversation", source: "Intelligence", href: "/intelligence" },
  memory: { label: "Memory", source: "Memory", href: "/intelligence" },
};
