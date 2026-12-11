export type Role = "owner" | "authorised" | "member" | "bot";
export type MemberStatus = "active" | "muted" | "banned" | "kicked";
export type MessageKind = "text" | "service" | "bot";
export type LockKey = "links" | "media" | "forwards";

export type ViewId =
  | "overview"
  | "chat"
  | "members"
  | "authorised"
  | "automations"
  | "logs"
  | "commands"
  | "settings";

export interface Member {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  status: MemberStatus;
  warns: number;
  mutedUntil: number | null;
  joinedAt: number;
  lastActiveAt: number;
  avatar: string;
  pendingCaptcha: boolean;
  telegramId?: number;
}

export interface Operator {
  username: string;
  role: "owner" | "authorised";
  telegramId?: number;
}

export interface TelegramLink {
  token: string;
  connected: boolean;
  connecting: boolean;
  error: string | null;
  botUsername: string;
  botName: string;
  botId: number | null;
  offset: number;
  chatId: number | null;
  chatTitle: string | null;
  alwaysOn?: boolean;
}

export interface ChatMessage {
  id: string;
  senderId: string;
  text: string;
  ts: number;
  kind: MessageKind;
  deleted?: boolean;
  pinned?: boolean;
}

export interface LogEntry {
  id: string;
  ts: number;
  actorId: string;
  action: string;
  targetId?: string;
  detail: string;
}

export interface GroupSettings {
  groupName: string;
  groupUsername: string;
  description: string;
  welcomeEnabled: boolean;
  welcomeMessage: string;
  welcomePhotoId: string | null;
  rules: string;
  warnLimit: number;
  antiFlood: boolean;
  floodWindowMs: number;
  floodLimit: number;
  antiLinks: boolean;
  blacklist: string[];
  captcha: boolean;
  slowModeSeconds: number;
  deleteServiceMessages: boolean;
}

export interface BotState {
  members: Member[];
  messages: ChatMessage[];
  logs: LogEntry[];
  settings: GroupSettings;
  actingAsId: string;
  locks: Record<LockKey, boolean>;
  nextJoinSerial: number;
  telegram: TelegramLink;
  operators: Operator[];
}

export interface EngineNotice {
  tone: "ok" | "warn" | "danger" | "info";
  text: string;
}
