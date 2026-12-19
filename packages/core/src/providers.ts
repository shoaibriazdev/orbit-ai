/** Social platform catalogue. `implemented` becomes true only after the connection was tested with a real account. */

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

/** One-time setup of a platform's developer app, in the words its website uses. Google's app covers YouTube and Business Profile; Facebook's covers Instagram. */
export interface SocialAppSetup { url: string; idLabel: string; secretLabel: string; steps: string[] }
export const SOCIAL_APP_SETUP: Partial<Record<SocialProviderId, SocialAppSetup>> = {
  youtube: {
    url: 'https://console.cloud.google.com/apis/credentials', idLabel: 'Client ID', secretLabel: 'Client secret',
    steps: [
      'Create a project and turn on "YouTube Data API v3".',
      'Fill in the consent screen. Add your own Google email as a test user.',
      'Create credentials: OAuth client ID, type "Web application".',
      'Paste the return address below under "Authorized redirect URIs".',
    ],
  },
  facebook: {
    url: 'https://developers.facebook.com/apps', idLabel: 'App ID', secretLabel: 'App secret',
    steps: [
      'Create an app and choose the option to manage everything on your Page.',
      'Add the Instagram permission "instagram_basic" if you use Instagram.',
      'Add the return address below to Facebook Login, under "Valid OAuth Redirect URIs". An address that starts with http://localhost works without this while the app is in development mode.',
      'The ID and secret are under App settings, Basic.',
    ],
  },
  linkedin: {
    url: 'https://www.linkedin.com/developers/apps', idLabel: 'Client ID', secretLabel: 'Primary client secret',
    steps: [
      'Create an app and link it to your company Page.',
      'Under Products, add "Sign In with LinkedIn using OpenID Connect".',
      'Under Auth, add the return address below.',
    ],
  },
  x: {
    url: 'https://console.x.com', idLabel: 'OAuth 2.0 Client ID', secretLabel: 'OAuth 2.0 Client secret',
    steps: [
      'Create an app and open its user authentication settings.',
      'Choose "Web App" and read access.',
      'Paste the return address below as the callback address.',
      'X charges for API use. Set a spending limit first.',
    ],
  },
  tiktok: {
    url: 'https://developers.tiktok.com/apps', idLabel: 'Client key', secretLabel: 'Client secret',
    steps: [
      'Create an app and add "Login Kit".',
      'Choose "Web" if Orbit runs on a domain, or "Desktop" if it runs on this computer.',
      'Add the return address below and the permission "user.info.basic".',
    ],
  },
  threads: {
    url: 'https://developers.facebook.com/apps', idLabel: 'Threads app ID', secretLabel: 'Threads app secret',
    steps: [
      'Create an app with the Threads use case.',
      'Add the return address below as a redirect address.',
      'Add your Threads account as a tester and accept the invitation in Threads.',
    ],
  },
  pinterest: {
    url: 'https://developers.pinterest.com/apps/', idLabel: 'App ID', secretLabel: 'App secret key',
    steps: [
      'Create an app with a Pinterest business account and wait for trial access.',
      'Add the return address below as a redirect link.',
    ],
  },
};

export function isSocialProvider(v: string): v is SocialProviderId {
  return (SOCIAL_PROVIDERS as readonly string[]).includes(v);
}
