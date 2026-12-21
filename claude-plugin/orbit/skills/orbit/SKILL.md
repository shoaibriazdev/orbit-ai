---
name: orbit
description: Use when the person asks to plan, write, edit, design or prepare social media content for their companies (Healthrix, Accredited Billing & Consulting, Pulse Pakistan or any company in Orbit), to edit a video for a post, or to check what is planned. Works through the Orbit MCP tools.
---

# Working in Orbit

Orbit is the person's own social media dashboard. The `orbit` tools act as the person, with limits.

## Start
1. `list_companies`, then `get_company` for the company you write for. Follow its voice, audience and rules.
2. `list_posts` to see what already exists, so you do not repeat a topic.

## Writing
- Use facts only from `get_company`, from the person, or from a source the person gave. Never invent statistics, quotes, events, reviews or news.
- Healthrix and other healthcare companies: no medical advice, no patient details, no promises of results.
- News companies: every news claim needs a named source. A person verifies it in Orbit before it is published.
- Save with `create_post`. Several posts at once: `start_campaign` lets Orbit's own AI write them in the background.
- Trends and news: `list_trends_and_news`, then `draft_from_story`. Give the source; a feed can be wrong.
- Carousels: `make_carousel`. Pictures: `make_image`, or `find_free_images` and `import_free_image` with the licence kept.

## Video editing
1. Work on a copy of the person's file in a new folder. Never change or delete the original.
2. Edit with ffmpeg on this computer: trim, cut pauses, speed up, crop to 9:16 for Reels, Shorts and TikTok, add captions, add the logo. Check the result (length, size, a few frames) before uploading.
3. `upload_media` with the full path and who made the footage, then attach it with `update_post` `mediaIds`.
4. Music only if the person supplies it or its licence allows the use.

## What stays with people
Approving, scheduling, verifying and publishing are done by a person in Orbit; the tools refuse them. When a post is ready, use `change_post_status` with `pending_approval` and tell the person to review it in Orbit (Approval Center).
Sign-in, AI keys, team members and social account connections are also changed only in Orbit itself.

## When a tool fails
Read the message and explain it simply. "token" errors: the person makes a new token in Orbit under Settings, Claude.
