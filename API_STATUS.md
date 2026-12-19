# State of outside connections (2026-12-19)

"Built" means the code is written and tested against a stand-in server. **No real key has been used yet.** Keys go in API Management only, where they are encrypted and masked.

## AI providers
| Provider | Text | Pictures | Cost | State |
|---|---|---|---|---|
| Groq | Yes | No | Has a free plan with limits | Built, needs a key |
| Google Gemini | Yes | Yes | Free plan for some models | Built, needs a key |
| Pollinations | Yes | Yes | Needs a key and a balance | Built, needs a key |
| OpenRouter | Yes | No | Models ending in `:free` are free | Built, needs a key |
| OpenAI, Together, Cloudflare, Hugging Face | Yes | Yes | Check the provider's prices | Built, needs a key |
| Claude, DeepSeek, Mistral, Cerebras | Yes | No | Check the provider's prices | Built, needs a key |
| Ollama | Yes | No | Free, runs on your PC | Built, needs a downloaded model |
| Custom OpenAI-compatible | Yes | Yes | Depends on the server | Built, tested with the stand-in |

In free mode, Orbit never switches to a paid provider by itself. It waits or tells you that payment is needed.

## Free pictures
Openverse works without a key. Check the licence shown with each picture.

## Social accounts
| Platform | State |
|---|---|
| YouTube, Facebook, Instagram, LinkedIn, X, TikTok, Pinterest, Google Business | Connect by login is built and tested against a stand-in. Needs a developer app and a test with a real account |
| Threads | Same, but not tested in the browser, because it needs an https address |
| WordPress | Not built |
| Posting by itself, on any platform | Not built. Posts go through the manual queue |

[SOCIAL_CONNECT.md](SOCIAL_CONNECT.md) explains the one-time setup. Posting will need more permissions, and most platforms review the app first.
