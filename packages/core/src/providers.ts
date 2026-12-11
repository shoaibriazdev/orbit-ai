/**
 * Social platform catalog. `implemented` is only true when the integration has been built
 * AND verified with a real account. Everything else is shown in the UI as pending, with the
 * external approvals the platform requires.
 */

export const SOCIAL_PROVIDERS = [
  'youtube',
  'facebook',
  'instagram',
  'linkedin',
  'tiktok',
  'x',
  'threads',
  'pinterest',
  'google_business',
] as const;
export type SocialProviderId = (typeof SOCIAL_PROVIDERS)[number];

export interface SocialProviderInfo {
  id: SocialProviderId;
  name: string;
  milestone: string;
  implemented: boolean;
  oauthApp: string; // where the platform OAuth app is created
  requirements: string[];
}

export const SOCIAL_PROVIDER_INFO: Record<SocialProviderId, SocialProviderInfo> = {
  youtube: {
    id: 'youtube',
    name: 'YouTube',
    milestone: 'M2',
    implemented: false,
    oauthApp: 'Google Cloud Console → APIs & Services (YouTube Data API v3 + OAuth client)',
    requirements: [
      'Uploads stay private until the Google Cloud project passes the YouTube API audit',
      'Default quota: 10,000 units/day; 100 video uploads/day',
      'No comment webhook: comments are fetched by polling',
    ],
  },
  facebook: {
    id: 'facebook',
    name: 'Facebook Pages',
    milestone: 'M8',
    implemented: false,
    oauthApp: 'Meta for Developers → App (Business type)',
    requirements: ['Meta App Review + Business Verification to manage other businesses\' Pages'],
  },
  instagram: {
    id: 'instagram',
    name: 'Instagram Professional',
    milestone: 'M8',
    implemented: false,
    oauthApp: 'Meta for Developers → App with Instagram product',
    requirements: ['Professional (Business/Creator) account', 'Meta App Review for other businesses'],
  },
  linkedin: {
    id: 'linkedin',
    name: 'LinkedIn',
    milestone: 'M9',
    implemented: false,
    oauthApp: 'LinkedIn Developer Portal → App',
    requirements: ['Company Page posting/comments need Community Management API approval'],
  },
  tiktok: {
    id: 'tiktok',
    name: 'TikTok',
    milestone: 'M10',
    implemented: false,
    oauthApp: 'TikTok for Developers → App with Content Posting API',
    requirements: ['Unaudited apps can only post privately (SELF_ONLY)', 'Content Posting API audit for public posts'],
  },
  x: {
    id: 'x',
    name: 'X',
    milestone: 'M10',
    implemented: false,
    oauthApp: 'X Developer Console → Project/App (OAuth 2.0)',
    requirements: ['Pay-per-use API credits (no free tier) — spending limit required'],
  },
  threads: {
    id: 'threads',
    name: 'Threads',
    milestone: 'M8',
    implemented: false,
    oauthApp: 'Meta for Developers → App with Threads API',
    requirements: ['Meta App Review for other accounts'],
  },
  pinterest: {
    id: 'pinterest',
    name: 'Pinterest',
    milestone: 'M9',
    implemented: false,
    oauthApp: 'Pinterest Developers → App',
    requirements: ['API access approval (trial → standard)'],
  },
  google_business: {
    id: 'google_business',
    name: 'Google Business Profile',
    milestone: 'M9',
    implemented: false,
    oauthApp: 'Google Cloud Console → Business Profile APIs (access request)',
    requirements: ['Business Profile API access must be approved for the Google Cloud project'],
  },
};

export function isSocialProvider(v: string): v is SocialProviderId {
  return (SOCIAL_PROVIDERS as readonly string[]).includes(v);
}
