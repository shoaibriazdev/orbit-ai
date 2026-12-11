import {
  Activity,
  BarChart3,
  Bot,
  Building2,
  CalendarDays,
  CheckCircle2,
  Clapperboard,
  ClipboardList,
  FileBarChart,
  FolderOpen,
  Hash,
  Inbox,
  LayoutDashboard,
  Link2,
  Megaphone,
  MessagesSquare,
  Palette,
  PenSquare,
  Plug,
  Search,
  Settings,
  Swords,
  Users,
  Workflow,
  type LucideIcon,
} from 'lucide-react';

export type ModuleStatus = 'live' | 'partial' | 'pending';

export interface ModuleDef {
  slug: string;
  name: string;
  href: string;
  icon: LucideIcon;
  group: 'Operate' | 'Create' | 'Research' | 'Plan & Publish' | 'Engage' | 'Measure' | 'System';
  status: ModuleStatus;
  milestone: string;
  summary: string;
  note?: string;
}

/**
 * Every sidebar module with its HONEST status.
 * live = working with real data · partial = part works, rest pending · pending = not built yet (no fake UI).
 */
export const MODULES: ModuleDef[] = [
  { slug: 'command-center', name: 'Command Center', href: '/command-center', icon: LayoutDashboard, group: 'Operate', status: 'partial', milestone: 'M13',
    summary: 'System health, company overview and emergency stop.', note: 'Natural-language commands (English / Urdu / Roman Urdu) arrive in M13.' },
  { slug: 'companies', name: 'Companies', href: '/companies', icon: Building2, group: 'Operate', status: 'live', milestone: 'M1',
    summary: 'Company workspaces, brand profiles and knowledge bases.' },
  { slug: 'accounts', name: 'Connected Accounts', href: '/accounts', icon: Link2, group: 'Operate', status: 'partial', milestone: 'M2',
    summary: 'Per-company social accounts.', note: 'Connection screens are ready; platform OAuth flows start with YouTube in M2.' },
  { slug: 'assistant', name: 'AI Assistant', href: '/assistant', icon: Bot, group: 'Operate', status: 'partial', milestone: 'M4',
    summary: 'Ask your configured AI using the company\'s brand profile and verified knowledge.', note: 'Claim checking and content tools arrive in M4.' },
  { slug: 'video-studio', name: 'AI Video Studio', href: '/m/video-studio', icon: Clapperboard, group: 'Create', status: 'pending', milestone: 'M3',
    summary: 'Raw footage → transcription, silence/filler/retake removal, captions, reframing, branding, thumbnails, multi-format export.' },
  { slug: 'design-studio', name: 'Graphic Design Studio', href: '/m/design-studio', icon: Palette, group: 'Create', status: 'pending', milestone: 'M11',
    summary: 'Brand-consistent posts, carousels and thumbnails from templates and AI.' },
  { slug: 'content-studio', name: 'Content Studio', href: '/m/content-studio', icon: PenSquare, group: 'Create', status: 'pending', milestone: 'M4',
    summary: 'Captions, scripts, articles and platform-specific copy grounded in verified company facts.' },
  { slug: 'keywords', name: 'Keyword Research', href: '/m/keywords', icon: Search, group: 'Research', status: 'pending', milestone: 'M12',
    summary: 'Country-specific keywords, search intent and opportunities from authorised data sources.' },
  { slug: 'hashtags', name: 'Hashtag Research', href: '/m/hashtags', icon: Hash, group: 'Research', status: 'pending', milestone: 'M12',
    summary: 'Hashtag discovery backed by platform data where APIs allow it.' },
  { slug: 'competitors', name: 'Competitor Intelligence', href: '/m/competitors', icon: Swords, group: 'Research', status: 'pending', milestone: 'M12',
    summary: 'Competitor content and positioning analysis using permitted sources.' },
  { slug: 'campaigns', name: 'Campaign Manager', href: '/m/campaigns', icon: Megaphone, group: 'Plan & Publish', status: 'pending', milestone: 'M13',
    summary: 'Campaigns generated from a single prompt, with goals and budgets.' },
  { slug: 'calendar', name: 'Content Calendar', href: '/m/calendar', icon: CalendarDays, group: 'Plan & Publish', status: 'pending', milestone: 'M5',
    summary: 'Monthly plan across companies and platforms.' },
  { slug: 'scheduled', name: 'Scheduled Posts', href: '/m/scheduled', icon: ClipboardList, group: 'Plan & Publish', status: 'pending', milestone: 'M5',
    summary: 'Approval → scheduling → publishing with status tracking.' },
  { slug: 'approvals', name: 'Client Approval Portal', href: '/m/approvals', icon: CheckCircle2, group: 'Plan & Publish', status: 'pending', milestone: 'M5',
    summary: 'Clients review and approve content without full dashboard access.' },
  { slug: 'inbox', name: 'Smart Inbox', href: '/m/inbox', icon: Inbox, group: 'Engage', status: 'pending', milestone: 'M6',
    summary: 'Unified inbox with sentiment, language, spam and lead detection.' },
  { slug: 'comments', name: 'Comments & Messages', href: '/m/comments', icon: MessagesSquare, group: 'Engage', status: 'pending', milestone: 'M6',
    summary: 'AI replies with approval rules, duplicate prevention and escalation.' },
  { slug: 'crm', name: 'Leads & CRM', href: '/m/crm', icon: Users, group: 'Engage', status: 'pending', milestone: 'M14',
    summary: 'Leads captured from comments and messages, with attribution.' },
  { slug: 'analytics', name: 'Analytics', href: '/m/analytics', icon: BarChart3, group: 'Measure', status: 'pending', milestone: 'M14',
    summary: 'Reach, engagement, watch time and conversions from platform APIs.' },
  { slug: 'reports', name: 'Reports', href: '/m/reports', icon: FileBarChart, group: 'Measure', status: 'pending', milestone: 'M14',
    summary: 'Weekly and monthly company reports.' },
  { slug: 'workflows', name: 'Automation Workflows', href: '/m/workflows', icon: Workflow, group: 'Measure', status: 'pending', milestone: 'M13',
    summary: 'Autopilot rules, agent workflows and approval policies.' },
  { slug: 'media', name: 'Media Library', href: '/media', icon: FolderOpen, group: 'System', status: 'live', milestone: 'M1',
    summary: 'Upload and organise videos, images and audio per company, with licence tracking.' },
  { slug: 'integrations', name: 'Integrations', href: '/integrations', icon: Plug, group: 'System', status: 'live', milestone: 'M1',
    summary: 'Platform OAuth app credentials (encrypted) for social integrations.' },
  { slug: 'settings', name: 'Settings', href: '/settings', icon: Settings, group: 'System', status: 'live', milestone: 'M1',
    summary: 'AI providers, members, security, emergency stop.' },
  { slug: 'activity', name: 'Activity Log', href: '/activity', icon: Activity, group: 'System', status: 'live', milestone: 'M1',
    summary: 'Tamper-evident audit log and background jobs.' },
];

export const GROUPS: ModuleDef['group'][] = ['Operate', 'Create', 'Research', 'Plan & Publish', 'Engage', 'Measure', 'System'];
