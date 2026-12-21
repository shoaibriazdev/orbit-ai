import {
  Activity, BarChart3, Bot, Building2, CalendarDays, CheckCircle2, Clapperboard, FileBarChart, FolderOpen, GalleryHorizontalEnd, Hash, ImagePlus, KeyRound,
  LayoutDashboard, Link2, MessagesSquare, Mic, Newspaper, Palette, PenLine, PenSquare, Search, Send, Settings, Smartphone, Swords, TrendingUp, Users, Workflow, BrainCircuit, type LucideIcon,
} from 'lucide-react';

export type ModuleStatus = 'live' | 'partial' | 'pending';
export interface ModuleDef {
  slug: string;
  name: string;
  href: string;
  icon: LucideIcon;
  group: 'Home' | 'Create' | 'Plan' | 'Grow' | 'Brand' | 'Manage';
  status: ModuleStatus;
  summary: string;
  /** What is missing (partial) or what it needs first (pending). Shown to the person, so it must be true. */
  note?: string;
}

/**
 * Every sidebar item with its honest status.
 * live = works with real data · partial = part works · pending = not built, so it shows no controls and no sample data.
 */
export const MODULES: ModuleDef[] = [
  { slug: 'overview', name: 'Overview', href: '/overview', icon: LayoutDashboard, group: 'Home', status: 'live', summary: 'What happened, what is next and what needs you.' },
  { slug: 'assistant', name: 'AI Assistant', href: '/assistant', icon: Bot, group: 'Home', status: 'partial', summary: 'Ask questions with the company\'s own facts.', note: 'It answers questions but cannot run actions in the app yet.' },
  { slug: 'companies', name: 'Company Workspaces', href: '/companies', icon: Building2, group: 'Home', status: 'live', summary: 'Separate profile, knowledge, media and accounts for every company.' },
  { slug: 'accounts', name: 'Social Accounts', href: '/accounts', icon: Link2, group: 'Home', status: 'partial', summary: 'Connected platform accounts.', note: 'Only the read-only YouTube connection is built. Other platforms need their developer apps first.' },

  { slug: 'content', name: 'Content Studio', href: '/content', icon: PenSquare, group: 'Create', status: 'live', summary: 'Campaigns and every post, from idea to published.' },
  { slug: 'generate', name: 'AI Post Generator', href: '/generate', icon: PenLine, group: 'Create', status: 'live', summary: 'One brief becomes a plan, posts, captions and a schedule.' },
  { slug: 'carousels', name: 'Carousel Studio', href: '/carousels', icon: GalleryHorizontalEnd, group: 'Create', status: 'live', summary: 'Branded slides with a full editor and exports.' },
  { slug: 'images', name: 'Image Studio', href: '/images', icon: ImagePlus, group: 'Create', status: 'live', summary: 'AI pictures, free stock and quick edits.' },
  { slug: 'video-studio', name: 'Video Studio', href: '/m/video-studio', icon: Clapperboard, group: 'Create', status: 'pending', summary: 'Cut, caption and reframe videos.', note: 'Needs the video pipeline in the media service. Carousels can already be exported as MP4.' },
  { slug: 'reels', name: 'Reels & Shorts', href: '/m/reels', icon: Smartphone, group: 'Create', status: 'pending', summary: 'Short vertical videos from long ones.', note: 'Comes with Video Studio, because it uses the same pipeline.' },
  { slug: 'voice-studio', name: 'Voice Studio', href: '/m/voice-studio', icon: Mic, group: 'Create', status: 'pending', summary: 'Voiceovers in English and Urdu.', note: 'Needs a speech model. Voice cloning will only work with the owner\'s recorded consent.' },

  { slug: 'calendar', name: 'Content Calendar', href: '/calendar', icon: CalendarDays, group: 'Plan', status: 'live', summary: 'Plan by month, week, day or board in both time zones.' },
  { slug: 'queue', name: 'Publishing Queue', href: '/queue', icon: Send, group: 'Plan', status: 'partial', summary: 'Scheduled posts and what to publish now.', note: 'Orbit reminds you and you publish by hand. Automatic publishing needs connected platform apps.' },
  { slug: 'approvals', name: 'Approval Center', href: '/approvals', icon: CheckCircle2, group: 'Plan', status: 'live', summary: 'Check claims and sources, then approve or ask for changes.' },
  { slug: 'automation', name: 'Automation Builder', href: '/m/automation', icon: Workflow, group: 'Plan', status: 'pending', summary: 'When something happens, do something.', note: 'Needs publishing and comments first, so there is something to automate.' },
  { slug: 'inbox', name: 'Comments & Inbox', href: '/m/inbox', icon: MessagesSquare, group: 'Plan', status: 'pending', summary: 'Comments and messages in one place.', note: 'Needs connected accounts with comment permission from each platform.' },

  { slug: 'analytics', name: 'Analytics', href: '/analytics', icon: BarChart3, group: 'Grow', status: 'partial', summary: 'What you produced and what AI used.', note: 'Followers, reach and engagement need connected accounts.' },
  { slug: 'competitors', name: 'Competitor Research', href: '/m/competitors', icon: Swords, group: 'Grow', status: 'pending', summary: 'Compare with other public pages.', note: 'Needs official platform access. Orbit does not scrape.' },
  { slug: 'trends', name: 'Trending Topics', href: '/trends', icon: TrendingUp, group: 'Grow', status: 'live', summary: 'What people search for now, from Google Trends, turned into drafts.' },
  { slug: 'news', name: 'News Automation', href: '/trends?tab=news', icon: Newspaper, group: 'Grow', status: 'partial', summary: 'From news feeds to checked drafts.', note: 'Orbit reads feeds and writes drafts. A person checks the source, approves and publishes.' },
  { slug: 'hashtags', name: 'Hashtag Research', href: '/m/hashtags', icon: Hash, group: 'Grow', status: 'pending', summary: 'Find and compare hashtags.', note: 'AI already suggests hashtags inside a post. Real reach numbers need platform access.' },
  { slug: 'seo', name: 'SEO Optimization', href: '/m/seo', icon: Search, group: 'Grow', status: 'pending', summary: 'Keywords and on-page checks.', note: 'Needs Search Console or another approved data source.' },
  { slug: 'reports', name: 'Reports', href: '/m/reports', icon: FileBarChart, group: 'Grow', status: 'pending', summary: 'PDF, Excel and CSV reports.', note: 'Needs audience data from connected accounts to be useful.' },

  { slug: 'brand', name: 'Brand Kit', href: '/brand', icon: Palette, group: 'Brand', status: 'live', summary: 'Logos, colours, fonts and voice used by every studio.' },
  { slug: 'media', name: 'Media Library', href: '/media', icon: FolderOpen, group: 'Brand', status: 'live', summary: 'Every picture, video, font and export with its licence.' },

  { slug: 'agents', name: 'AI Agents', href: '/m/agents', icon: BrainCircuit, group: 'Manage', status: 'pending', summary: 'Specialised agents that work together.', note: 'Campaigns already run as one supervised AI job. Separate agents are not built.' },
  { slug: 'api-management', name: 'API Management', href: '/api-management', icon: KeyRound, group: 'Manage', status: 'live', summary: 'AI providers, keys, limits, Free mode and which AI does what.' },
  { slug: 'team', name: 'Team Management', href: '/team', icon: Users, group: 'Manage', status: 'live', summary: 'People, roles and which companies they can see.' },
  { slug: 'activity', name: 'Activity Logs', href: '/activity', icon: Activity, group: 'Manage', status: 'live', summary: 'A record of every change that cannot be edited.' },
  { slug: 'settings', name: 'Settings', href: '/settings', icon: Settings, group: 'Manage', status: 'live', summary: 'Security, system health, platform apps and emergency stop.' },
];

export const GROUPS: ModuleDef['group'][] = ['Home', 'Create', 'Plan', 'Grow', 'Brand', 'Manage'];
