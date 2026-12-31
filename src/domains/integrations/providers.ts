import { getServerEnv, isNonPlaceholderSecret } from "@/lib/env";

export type IntegrationCategory = "calendar_email" | "storage" | "productivity";

export interface ProviderScopeInfo {
  scope: string;
  explanation: string;
}

export interface IntegrationProviderSpec {
  id: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  implemented: boolean;
  supportsWebhooks: boolean;
  requiredEnvKeys: string[];
  oauthFamily: "google" | "microsoft" | null;
  scopes: ProviderScopeInfo[];
  docsNote: string;
}

export const INTEGRATION_PROVIDERS: ReadonlyArray<IntegrationProviderSpec> = [
  {
    id: "google_calendar",
    name: "Google Calendar",
    category: "calendar_email",
    description: "Read-only incremental calendar event sync deduplicated by provider event ID.",
    implemented: true,
    supportsWebhooks: true,
    requiredEnvKeys: [
      "GOOGLE_INTEGRATION_CLIENT_ID",
      "GOOGLE_INTEGRATION_CLIENT_SECRET",
      "ENCRYPTION_KEY",
    ],
    oauthFamily: "google",
    scopes: [
      {
        scope: "https://www.googleapis.com/auth/calendar.readonly",
        explanation:
          "Read events and metadata from your primary calendar (cannot modify or delete events).",
      },
      {
        scope: "https://www.googleapis.com/auth/userinfo.email",
        explanation: "Display which Google account is connected.",
      },
    ],
    docsNote: "Incremental sync uses Google syncToken cursors; handles 410 full-resync safely.",
  },
  {
    id: "gmail",
    name: "Gmail",
    category: "calendar_email",
    description: "Least-privilege read-only connection tracking incremental history cursors.",
    implemented: true,
    supportsWebhooks: true,
    requiredEnvKeys: [
      "GOOGLE_INTEGRATION_CLIENT_ID",
      "GOOGLE_INTEGRATION_CLIENT_SECRET",
      "ENCRYPTION_KEY",
    ],
    oauthFamily: "google",
    scopes: [
      {
        scope: "https://www.googleapis.com/auth/gmail.readonly",
        explanation:
          "Read authorized message metadata for search/summaries (cannot send or delete mail).",
      },
      {
        scope: "https://www.googleapis.com/auth/userinfo.email",
        explanation: "Display which Gmail account is connected.",
      },
    ],
    docsNote:
      "Thread summarization and approved drafts land in Phase D5 without hoarding full inboxes.",
  },
  {
    id: "microsoft_calendar",
    name: "Microsoft Outlook Calendar",
    category: "calendar_email",
    description: "Read-only Outlook Calendar delta sync via Microsoft Graph.",
    implemented: true,
    supportsWebhooks: true,
    requiredEnvKeys: [
      "MICROSOFT_INTEGRATION_CLIENT_ID",
      "MICROSOFT_INTEGRATION_CLIENT_SECRET",
      "ENCRYPTION_KEY",
    ],
    oauthFamily: "microsoft",
    scopes: [
      {
        scope: "Calendars.Read",
        explanation: "Read events from your Outlook calendar (cannot create or delete events).",
      },
      {
        scope: "offline_access",
        explanation: "Maintain sync via encrypted refresh tokens until you disconnect.",
      },
      {
        scope: "User.Read",
        explanation: "Display which Microsoft account is connected.",
      },
    ],
    docsNote: "Uses Microsoft Graph deltaLink cursors and deduplicates by event ID.",
  },
  {
    id: "microsoft_mail",
    name: "Microsoft Graph Mail",
    category: "calendar_email",
    description: "Least-privilege read-only Outlook mail connection via Microsoft Graph.",
    implemented: true,
    supportsWebhooks: true,
    requiredEnvKeys: [
      "MICROSOFT_INTEGRATION_CLIENT_ID",
      "MICROSOFT_INTEGRATION_CLIENT_SECRET",
      "ENCRYPTION_KEY",
    ],
    oauthFamily: "microsoft",
    scopes: [
      {
        scope: "Mail.Read",
        explanation: "Read authorized message metadata (cannot send, modify, or delete emails).",
      },
      {
        scope: "offline_access",
        explanation: "Refresh expired tokens securely until you disconnect.",
      },
      {
        scope: "User.Read",
        explanation: "Display which Microsoft account is connected.",
      },
    ],
    docsNote: "Draft & approved send workflows launch in Phase D5 Communication Manager.",
  },
  // Pluggable catalog slots (honestly unconfigured until adapter + credentials exist)
  {
    id: "google_drive",
    name: "Google Drive",
    category: "storage",
    description: "Cloud document reference indexing (adapter planned).",
    implemented: false,
    supportsWebhooks: false,
    requiredEnvKeys: ["GOOGLE_INTEGRATION_CLIENT_ID", "GOOGLE_INTEGRATION_CLIENT_SECRET"],
    oauthFamily: "google",
    scopes: [],
    docsNote: "Not configured — adapter scheduled after core Calendar/Mail sync.",
  },
  {
    id: "onedrive",
    name: "OneDrive",
    category: "storage",
    description: "Microsoft cloud drive reference indexing (adapter planned).",
    implemented: false,
    supportsWebhooks: false,
    requiredEnvKeys: ["MICROSOFT_INTEGRATION_CLIENT_ID", "MICROSOFT_INTEGRATION_CLIENT_SECRET"],
    oauthFamily: "microsoft",
    scopes: [],
    docsNote: "Not configured — adapter scheduled in future release.",
  },
  {
    id: "dropbox",
    name: "Dropbox",
    category: "storage",
    description: "Dropbox file reference sync (adapter planned).",
    implemented: false,
    supportsWebhooks: false,
    requiredEnvKeys: ["DROPBOX_CLIENT_ID", "DROPBOX_CLIENT_SECRET"],
    oauthFamily: null,
    scopes: [],
    docsNote: "Not configured — credentials and adapter not yet enabled.",
  },
  {
    id: "notion",
    name: "Notion",
    category: "productivity",
    description: "Sync Notion pages into Knowledge references (adapter planned).",
    implemented: false,
    supportsWebhooks: false,
    requiredEnvKeys: ["NOTION_CLIENT_ID", "NOTION_CLIENT_SECRET"],
    oauthFamily: null,
    scopes: [],
    docsNote: "Not configured — adapter planned.",
  },
  {
    id: "todoist",
    name: "Todoist",
    category: "productivity",
    description: "Two-way task reference sync (adapter planned).",
    implemented: false,
    supportsWebhooks: false,
    requiredEnvKeys: ["TODOIST_CLIENT_ID", "TODOIST_CLIENT_SECRET"],
    oauthFamily: null,
    scopes: [],
    docsNote: "Not configured — adapter planned.",
  },
  {
    id: "trello",
    name: "Trello",
    category: "productivity",
    description: "Board & card import adapter (adapter planned).",
    implemented: false,
    supportsWebhooks: false,
    requiredEnvKeys: ["TRELLO_API_KEY", "TRELLO_API_SECRET"],
    oauthFamily: null,
    scopes: [],
    docsNote: "Not configured — adapter planned.",
  },
  {
    id: "slack",
    name: "Slack",
    category: "productivity",
    description: "Workspace thread notification connector (adapter planned).",
    implemented: false,
    supportsWebhooks: false,
    requiredEnvKeys: ["SLACK_CLIENT_ID", "SLACK_CLIENT_SECRET"],
    oauthFamily: null,
    scopes: [],
    docsNote: "Not configured — adapter planned.",
  },
  {
    id: "github",
    name: "GitHub",
    category: "productivity",
    description: "Issue & PR task linkage (adapter planned).",
    implemented: false,
    supportsWebhooks: false,
    requiredEnvKeys: ["GITHUB_INTEGRATION_CLIENT_ID", "GITHUB_INTEGRATION_CLIENT_SECRET"],
    oauthFamily: null,
    scopes: [],
    docsNote: "Not configured — adapter planned.",
  },
];

export function getProviderSpec(providerId: string): IntegrationProviderSpec | null {
  return INTEGRATION_PROVIDERS.find((p) => p.id === providerId) ?? null;
}

export function getProviderOAuthCredentials(spec: IntegrationProviderSpec): {
  clientId: string;
  clientSecret: string;
  configured: boolean;
} {
  const env = getServerEnv();
  if (spec.oauthFamily === "google") {
    const clientId = env.GOOGLE_INTEGRATION_CLIENT_ID.trim();
    const clientSecret = env.GOOGLE_INTEGRATION_CLIENT_SECRET.trim();
    return {
      clientId,
      clientSecret,
      configured:
        spec.implemented &&
        isNonPlaceholderSecret(clientId) &&
        isNonPlaceholderSecret(clientSecret),
    };
  }
  if (spec.oauthFamily === "microsoft") {
    const clientId = env.MICROSOFT_INTEGRATION_CLIENT_ID.trim();
    const clientSecret = env.MICROSOFT_INTEGRATION_CLIENT_SECRET.trim();
    return {
      clientId,
      clientSecret,
      configured:
        spec.implemented &&
        isNonPlaceholderSecret(clientId) &&
        isNonPlaceholderSecret(clientSecret),
    };
  }
  return { clientId: "", clientSecret: "", configured: false };
}
