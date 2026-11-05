# BQ Sqwad AI — Final launch credit-price defaults

This document records the final BQ customer prices. Every value below is already a final BQ credit amount. The shared Firestore collections are `tokenPricingRules` and `generationCostRules`. After the one-time defaults are applied, website Admin Live Credit Pricing edits remain authoritative.

## Token prices — credits per one token

| Model | Meter | Credits per token |
|---|---|---:|
| `gpt-6-luna` | input / cached input / output | 0.000005833333333333333 / 0.0000005833333333333333 / 0.000029166666666666667 |
| `gpt-5.6-luna` | input / cached input / output | 0.000011666666666666668 / 0.0000011666666666666668 / 0.00007 |
| `gpt-image-2.5-sunburst` | text input / text cached | 0.0002916666666666667 / 0.00007291666666666667 |
| `gpt-image-2.5-sunburst` | image input / cached image input / image output | 0.00046666666666666666 / 0.00011666666666666667 / 0.00175 |
| `gpt-realtime-2.1-mini` | text input / cached / output | 0.000035 / 0.0000035 / 0.00014 |
| `gpt-realtime-2.1-mini` | audio input / cached / output | 0.0005833333333333334 / 0.0000175 / 0.0011666666666666668 |
| `gpt-realtime-2.1-mini` | image input / cached | 0.00004666666666666667 / 0.000004666666666666667 |
| `gpt-image-1-mini` | text input / cached / output | 0.00011666666666666667 / 0.000011666666666666668 / 0.00046666666666666666 |
| `gpt-image-1-mini` | image input / cached / output | 0.00014583333333333335 / 0.000014583333333333333 / 0.00046666666666666666 |
| `gpt-4o-mini-transcribe` | audio input / text output | 0.00007291666666666667 / 0.0002916666666666667 |
| `gpt-4o-mini-tts` | text input / audio output | 0.000035 / 0.0007 |
| `text-embedding-3-small` | input | 0.0000011666666666666668 |
| `omni-moderation-latest` | input | 0.00001 |

## Fixed and duration prices

| Operation | Feature | Credits | Unit |
|---|---|---:|---|
| `live.voice` | Live Voice | 0.045 | second |
| `live.camera` | Live Camera and normal Share Screen | 0.09 | second |
| `speech.transcribe` | Dictation and Smart-session transcription | 0.0204337 | second |
| `speech.synthesize` | Text to speech | 0.0145833 | second |
| `file.pdf` | PDF | 0.3 | page |
| `file.docx` | Word | 0.3 | page |
| `file.xlsx` | Excel | 0.45 | page |
| `file.csv` | CSV | 0.15 | file |
| `file.txt` | Text | 0.15 | file |
| `file.md` | Markdown | 0.15 | file |
| `file.html` | HTML | 0.15 | file |
| `file.json` | JSON | 0.15 | file |
| `file.code` | Code file | 0.15 | file |
| `file.xml` | XML | 0.15 | file |
| `file.yaml` | YAML | 0.15 | file |
| `web.search` | Web search | 0.2 | returned page |
| `web.research` | Deep research | 7 | request |
| `chat.background_upload` | Chat background upload | 2 | upload |
| `team.member_message` | Team member message | 0 | message |
| `feature.connector_action` | Connector action | 0.4 | call |
| `resume.generate` | Resume | 0.75 | resume |
| `video.generate` | Video | 87.573 | second |
| `music.generate` | Music | 1.5 | second |
| `music.render` | Music render | 0.3 | second |

## Image generation and editing

Both `image.generate` and `image.edit` stay token-metered with fixed `credits = 0`, `creditsPerUnit = 0`, and `unit = none`. Actual measured text, cached text, image, cached image and output-image token counts determine the charge. The quality/size figures in the launch specification are estimates only and are not stored as prices.

## Smart-session prices

- Smart Voice: 0.045 + 0.0204337 = 0.0654337 credits/second.
- Smart Camera/Share Screen: 0.09 + 0.0204337 = 0.1104337 credits/second.
- A 30-second Smart Voice heartbeat costs 1.963011 credits before final rounding.
- One-minute starting balances: Live Voice 2.7 credits; Live Camera 5.4 credits.

## Source-level UNPRICED capabilities

The Worker maps the following capabilities to `feature.*` operations but has no launch-default amount for them. They must not be assigned guessed values. Check the live Firestore rules and configure a BQ credit price only if these features are intended to charge:
- `feature.business`
- `feature.business_ai`
- `feature.companion`
- `feature.companion_checkin`
- `feature.device_commands`
- `feature.learning`
- `feature.organization_studio`
- `feature.truth_guard`

This list identifies capabilities without baked source defaults; it does not claim that production Firestore has no administrator-saved rules for them.

## Seed and shared-source contract

- Generation defaults use `adminAdvancedOptions/bq_live_credit_pricing_defaults_v5`, version 5.
- Model defaults use `adminAdvancedOptions/bq_token_credit_pricing_defaults_v5`, version 5.
- One-time cleanup removes any field name containing `UsdPerMillion` or `UsdPerToken` from `tokenPricingRules` and `generationCostRules`. Worker cleanup version three also removes embedded model cost/conversion fields from `config/aiModels`, `aiModelRegistry`, `aiModelCatalog`, and capability documents.
- HeyGen video generation uses the shared `video.generate` per-second rule. Separate per-quality rates and provider cost prices were removed from its catalog, admin UI and stored settings; legacy `heygenCosts.providerUsd` fields are stripped once.
- The website dashboard edits `tokenPricingRules` and `generationCostRules`; Worker and Android read those same rules through the Worker.
- Android live prices are read from authenticated `GET /pricing`.
- File operation price rules are seeded, but every actual file-generation route and its use of `gpt-6-luna` token metering have not yet been verified end-to-end. No generated PDF/DOCX/XLSX or measured image-generation test was run in this pass.
- Source changes do not prove live Firestore values or successful deployment. Verify the authenticated `GET /admin/pricing/audit` response, website values, Android values and measured image-generation charges after deployment.


## Manual pricing migration workflow

- GitHub Actions workflow: `.github/workflows/sync-bq-credit-pricing.yml`.
- Run it from the website repository's **Actions** tab. The default mode is read-only audit; set `apply_changes=true` only when ready to write.
- It requires the repository secret `FIREBASE_SERVICE_ACCOUNT` for project `bqsqwadai`.
- The one-time migration writes model token rates and approved feature rules, disables the legacy fixed Main Chat charge and chat-tier defaults, and removes obsolete USD-per-token fields. It does not modify user balances, purchases, subscriptions, or checkout identifiers.
- A Firestore migration marker prevents later runs from overwriting administrator edits. The BQ Live Credit Pricing dashboard remains the editor for future changes.
- Image generation and editing, including size/quality variants, use the same BQ Image Engine measured token rates; no separate fixed size fee is added.
- Business, Business AI, Companion, Companion check-in, Device Commands, Learning, Organization Studio, and Truth Guard are exposed in the admin dashboard as **admin-priced** controls. No price is guessed for them; configure their rates before enabling paid use.
