# AGENTS.md — Fitsak Studio

Static site: HTML + CSS + vanilla JS, no build step. Hosted on GitHub Pages from `main`.
English is the root (`/`), Ukrainian is `/ua/`. Both must stay identical in content and structure. Pages: `/`, `/ua/`, `/sites/` and `/ua/sites/` (turnkey websites landing; the main offer is the free mockup: the brief form is built into `#mockup` right after the hero; its consultation form lives in the native `<dialog id="consult-dialog">`, and the contact block `#contact-fallback` holds the short inline contact form, which also is the no-JS path), `/privacy/`, `/ua/privacy/`.

## Rules

1. One task = one branch. Never work directly on `main`.
2. "Push" (або «пуш») only on the owner's explicit command. It means: merge the working branch into `main` and push `main`. Nothing else goes to `main`.
3. Cache busting: every CSS/JS reference has `?v=N`. Bump `N` in all pages when that file changes.
4. No `innerHTML`, `insertAdjacentHTML`, `eval`, `new Function`, `document.write`. Build DOM with `createElement` and `textContent`.
5. No secrets, tokens or personal data in the repo. `js/config.js` holds only public IDs and placeholders.
6. Mobile at 360–400 px is mandatory: one column, no horizontal scroll, contact button within reach.
7. Do not change `<title>`, meta tags, canonical, hreflang or sitemap unless the task is about SEO.
8. Honest report at the end of every task: what was verified, what was not, and the steps for the owner.

## Places to know

| What | Where |
| --- | --- |
| GA ID, email, Telegram, Clarity ID, Fiverr URL, Web3Forms key | `js/config.js` (the Web3Forms key is public by design). The Web3Forms key is also in the hidden fields of every form in 4 files (`index.html`, `ua/index.html`, `sites/index.html`, `ua/sites/index.html`): change it in all five places together |
| Base URL for canonical/hreflang/OG/JSON-LD/sitemap/robots | `site.json`, applied with `node scripts/set-base-url.mjs <https-url>` |
| Rule check (forbidden APIs, `?v=`, canonical) | `node scripts/lint.mjs` |
| New page = add it to the `pages` and `urls` lists in `scripts/set-base-url.mjs` (base URL rewrite + sitemap) | `scripts/set-base-url.mjs` |
| Local preview that answers like GitHub Pages | `node scripts/preview.mjs` → `http://localhost:4173/play` |
| Deploy and domain steps | `docs/DEPLOY.md` |
| Custom domain | `CNAME` file (`fitsak.com`); change it together with `site.json` |

## Analytics

GA4 runs in **Consent Mode v2, advanced mode**: when `GA_MEASUREMENT_ID` is a real ID (not `G-XXXXXXXXXX`), `app.js` loads `gtag.js` on every page (script element created in JS, no gtag snippet in HTML). Order at start: `consent default` with `ad_storage`, `ad_user_data`, `ad_personalization`, `analytics_storage` = `denied` and `wait_for_update: 500`, `url_passthrough` on, then the stored choice (`localStorage` key `fs_consent`) is applied with `consent update` **before** `config`, so the first `page_view` already has the right state. Accept → `analytics_storage`, `ad_storage`, `ad_user_data` = `granted` (`ad_personalization` always stays `denied`); Reject → all `denied`. `track()` always sends events: while consent is denied Google receives cookieless pings without identifiers (`gcs=G100`), after Accept `gcs=G111`. `?internal=1` stores `fs_internal=1`; while it is set, `traffic_type: "internal"` is added to the GA config and to **every** event; `?internal=0` clears it. `?debug=1` stores `fs_debug=1` in sessionStorage and adds `debug_mode: true` to the GA config (DebugView). First-touch `utm_*` and `gclid` from the URL are kept in sessionStorage (`fs_utm_*`, `fs_gclid`, never overwritten) and sent with the forms.

Microsoft Clarity (`CLARITY_ID` in `js/config.js`, placeholder `CLARITY_ID` = off) is also loaded from `app.js` (`https://www.clarity.ms/tag/<id>`). `CLARITY_PRECONSENT: true` → the tag loads at once and gets `clarity('consentv2', {ad_Storage:"denied", analytics_Storage:"denied"})` (queued before the tag runs, so it stays cookieless) until Accept; `false` → the tag is not loaded before Accept at all. Accept → both `granted`; Reject → both `denied`. The switch is the owner's legal decision; `false` is the safest option for the EU. The privacy pages (EN and UA, Clarity section) say that sessions are recorded from the first page view, before the banner choice: if `CLARITY_PRECONSENT` becomes `false`, remove that sentence from both pages. Every `<form>` carries `data-clarity-mask="true"`, so typed values are never recorded; do not remove it.

The consent banner (`#consent`, all six pages) is compact, bottom on mobile and a card in the bottom-left corner from 720 px; Accept and Reject have the same style and size. While it is visible `body.has-consent` gets a bottom padding equal to the banner height (`--consent-h`, set by `app.js`) and the sticky button is hidden. The consultation dialog is in the top layer, so the banner never covers its submit button.

Every event is sent only if `typeof gtag === "function"`, inside try/catch, with no personal data, and always carries `page_language` (`en` or `ua`).

| Event | Parameters | Fires when |
| --- | --- | --- |
| `cta_click` | `cta_location` (main pages: `header_audit`, `header_sites`, `header_demos`, `hero_audit`, `hero_case`, `hero_proof`, `sticky_audit`; /sites/: `header_mockup`, `sites_hero_mockup`, `sites_hero_consult`, `sites_pricing_landing`, `sites_pricing_site`, `sites_pricing_support`, `sites_case`, `sticky_mockup`, `demo_open_coffee`, `demo_open_petfood`, `demo_open_cosmetics` (= `demo_open_<niche>`, the "Open demo" buttons of the shop cards)), `page_language` | Click on an element with `data-cta` |
| `case_view` | `page_language` | Case section (`#case`, main pages only) at least 50% visible, or filling half the screen. Once per page view |
| `service_click` | `service_name` (`audit`, `deep_audit`, `analytics`, `repair`, `landing`, `ads`; same as `data-package` and the form select), `page_language` | Click on a service card button |
| `contact_click` | `channel` (`fiverr`, `email_copy`; `telegram` for any other `data-contact="telegram"` link), `page_language` | Click on an element with `data-contact` (the small Fiverr link on the main pages); `email_copy` after a successful copy of the email |
| `messenger_click` | `channel` (`telegram`), `page_language` | Click on the main Telegram button of the contact block (`data-messenger`; `#contact` on the main pages, `#contact-fallback` on /sites/). Sent instead of `contact_click` for that button |
| `scroll_depth` | `percent` (25, 50, 75), `page_language` | Page scrolled to that depth, once each |
| `section_view` | `section_name` (`hero`, `problem`, `case`, `services`, `examples`, `how`, `about`, `audit`, `contact`), `page_language` | Section visible as for `case_view`, once each (`examples` = "Tracking examples" block, `audit` = audit request form; /sites/ adds `mockup`, `included`, `pricing`, `faq`; its `contact` section is `#contact-fallback`, and there `examples` is the "Our work" block `#examples`) |
| `audit_form_start` | `form_package` (`audit`, `deep_audit`, `analytics`, `repair`, `landing`, `ads`, `site`, `support`, `consult`), `form_type` (`audit`, `consult` or `contact_inline`), `page_language` | First real interaction (focus or typing) in a lead form other than the mockup brief. The only form-start event: GA4 Enhanced measurement also sends its own `form_start`; keep "Form interactions" off in GA4. Once per page view; programmatic focus from a package button does not count |
| `mockup_form_start` | `form_type` (`mockup`), `page_language` | First real interaction (focus or typing) in the mockup brief (`#mockup` on /sites/); sent instead of `audit_form_start` for that form. Once per page view; programmatic focus from a pricing button does not count |
| `consult_open` | `cta_location` (the opener's `data-cta`), `form_package` (the package preselected by the opener), `page_language` | The consultation dialog is opened by a `data-open-consult` button on /sites/. No personal data |
| `form_details_open` | `form_type` (`audit` or `consult`), `page_language` | The optional `<details class="form-more">` of a form is opened for the first time (once per page view and form). No form data |
| `form_submit_click` | `form_type` (`audit`, `consult`, `contact_inline` or `mockup`), `page_language` | Every submit attempt of a form (button or Enter), before validation. Not sent while a request is already being sent |
| `form_error` | `form_type`, `field` (`name`, `contact`, `website`, `message`, `business`; mockup brief: `business_name`, `offer`, `contact`), `error_type` (`required`, `too_short`, `format`, `too_long`), `page_language` | Only on a submit attempt: one event for each field that failed validation. Never carries the field value |
| `form_submit_error` | `form_type`, `reason` (`timeout` = no answer in 15 s, `http` = Web3Forms answered but did not accept, `network` = the request failed), `page_language` | The request to Web3Forms failed and the send error is shown. No form data |
| `generate_lead` | `form_package`, `form_type` (`audit`, `consult`, `contact_inline` or `mockup`), `lead_id` (`L` + time + 4 chars, also in the lead email), `lead_source` (`utm_source` or `direct`), `page_language`; mockup brief only: `lead_type` (`mockup`), `site_goal` (`leads`, `calls`, `sales`, `none`), `launch` (`this_month`, `1_3_months`, `browsing`, `none`), `budget` (`lt5k`, `5k_15k`, `gt15k`, `none`) | A lead form (audit, consultation, mockup brief or short contact form) accepted by Web3Forms. Never carries any typed text (name, business name, offer, website, contact, business, message): only fixed option values |
| `examples_tab` | `group` (`schools`, `shops`; = `data-group`), `page_language` | A group tab of the "Our work" block on /sites/ is chosen by click or by ←/→/Home/End. Not sent when the group is opened from the URL hash or by default |
| `language_switch` | `to_language` (`en`, `ua`), `page_language` (language being left) | Click on a language link |
| `outbound_click` | `link_domain`, `page_language` | Click on an http(s) link to another host (domain only, never the full URL) |

Package buttons (`data-package` with an `href="#id"`) pick the package in the form of the current page (`#audit` on the main pages, `#mockup` on /sites/: "I want a landing page" / "I want a website" set `landing` / `site` in the brief) and scroll to it. Buttons with `data-open-consult` (+ `data-package`, `href="#contact-fallback"`) open the consultation dialog instead: package preselected, focus on the name field, page scroll locked (`body.is-dialog-open`, sticky button hidden); closing (×, Esc, backdrop) returns focus to the opener and keeps typed data; after a sent request the form is reset on the next open. The main-page "Landing page + analytics" card links to `sites/` instead and only sends `service_click`. `?package=X` in an external link preselects the package once on load and scrolls to the form, only for forms placed on the page (the audit form, or the mockup brief on /sites/; not for the dialog and not for the short contact form). Package values are the same in every form: `audit`, `deep_audit`, `analytics`, `repair`, `landing`, `ads`, `site`, `support`, `consult`, `mockup` (the default of the mockup brief). Any `form[data-form-type]` is handled by the same code in `app.js` (`data-subject` = mail subject prefix; the consultation form also sends `business`); `data-form-type` is `audit`, `consult`, `contact_inline` or `mockup` and goes to analytics and to the lead email as `form_type` (an unknown value counts as `audit`). Sent leads go through Web3Forms (`WEB3FORMS_KEY`); no personal data is stored in the repo.

### Examples block (/sites/, /ua/sites/)

`<section class="section work" id="examples" data-section="examples">` (eyebrow "Examples" / «Приклади», H2 "Our work" / «Приклади робіт») sits between pricing and "How we work" and replaces the old `#case` section. Groups are switched by chips: `.work__tabs` (`role="tablist"`, `.js-only`) with `<button role="tab" data-group="<id>" aria-controls="<id>">`, and one `<div class="work__panel" id="<id>" role="tabpanel" data-group="<id>">` per group, starting with `<h3 class="work__title">` (the group name). Groups now: `schools` ("Online schools" / «Онлайн-школи»: the NONA case, its text, shots and links unchanged, NONA heading is an `h4`) and `shops` ("Online stores" / «Інтернет-магазини»: `.demo-cards`, one card per demo shop: first product SVG from `demo/assets/<niche>/`, brand (`lang="uk"`), niche, the line "Walk through a purchase…", a small "Demo" tag, on EN also "Demo store, in Ukrainian", button "Open demo" / «Відкрити демо» → `../demo/<niche>/` (UA `../../demo/<niche>/`), `target="_blank"`, `data-cta="demo_open_<niche>"`).

`app.js`: the first group is open by default; `#<group>` in the URL (`#shops`, `#schools`, also on `hashchange`) opens that group and scrolls to `#examples`. Keyboard: ←/→ (wrap), Home, End, roving `tabindex`. A panel with nothing but its `.work__title` is removed with its chip (CSS `:has()` hides it without JS too); with fewer than two groups the chips are removed. Without JS the chips are hidden and every panel is shown one under another with its `.work__title`; with JS (`.work.is-tabs`) the titles are visually hidden but stay for screen readers.

**Add a group:** a new chip `<button class="work__tab" type="button" role="tab" id="tab-<id>" aria-controls="<id>" aria-selected="false" tabindex="-1" data-group="<id>">` in `.work__tabs` and a new `.work__panel` with the same `id`/`data-group` and its `h3.work__title`, on both /sites/ pages; add the value to `group` of `examples_tab` here. No JS change. Links: /sites/ header "Examples" / «Приклади» → `#examples`, hero "Read the full case" → `#schools`; main pages header "Demo" / «Демо» → `sites/#shops` (`data-cta="header_demos"`). "Full case study" in the NONA panel still leads to the main page `#case`.

### Free mockup offer (/sites/, /ua/sites/)

The hero sells the free mockup: primary button "Get a free mockup" → `#mockup` (`data-cta="sites_hero_mockup"`), a small note under it and a plain text link "Or a free consultation" that opens the consultation dialog (`data-open-consult`, `data-cta="sites_hero_consult"`). The header button (`header_mockup`) and the mobile sticky button (`sticky_mockup`) also lead to `#mockup`; the pricing "Support → Discuss" and the case button still open the dialog.

`#mockup` (`data-section="mockup"`) comes right after the hero and holds the brief, built into the page (not a dialog): `<form id="mockup-form" data-form-type="mockup" data-subject="бриф на макет">`, ids prefixed `m-`. Required, in this order: `business_name`, `offer` (label “Your idea” / «Ваша ідея»; textarea, `maxlength="500"`), `contact` (`contactRule()`). Optional radio groups with no default choice (`.choice`): `site_goal` (`leads`, `calls`, `sales`), `launch` (`this_month`, `1_3_months`, `browsing`), `budget` (`lt5k`, `5k_15k`, `gt15k`; the labels are in UAH on the UA page and in USD on the EN page). Hidden `package` = `mockup`. The lead email gets every field plus `lead_id`, `source`, `gclid`, `page_language`, `form_type` = `mockup`; an unpicked radio group is sent as an empty string (`none` in analytics). The success text has no request number. Under the form: the "What happens next" steps and the promo line (keep its price and date in sync with the pricing badge). The NONA phone screenshot next to the form is shown from 960 px only, so on a phone the brief starts right under the heading.

### Contact block

`#contact` on the main pages, `#contact-fallback` on /sites/ and /ua/sites/; heading "Contact me directly" / «Напишіть мені напряму». One primary button: Telegram (`data-telegram-link data-messenger="telegram"`, static `https://t.me/studiofits` href, `target="_blank" rel="noopener"`). There is no Email (mailto) button and no Viber: the email is shown as text with a Copy button (`.email-row.js-only`, `data-copy-email`). Fiverr: only a small text link at the bottom of the block on the main pages (`.contact__note`), nothing on /sites/. Only /sites/ and /ua/sites/ have the short inline form under the button (`#contact-form`, `data-form-type="contact_inline"`, ids prefixed `k-`): `name`*, `contact`*, hidden `package` = `consult`, submit "Send". The main pages have no inline form because the audit form sits right above. The mobile sticky button hides while `#audit`, `#mockup`, `#contact` or `#contact-fallback` is on screen (and while the consent banner is shown).

### Form fields

Audit form (main pages): visible `name`*, `website`*, `contact`*; `message` sits in `<details class="form-more">` ("Add a comment (optional)"). Consultation form (/sites/ dialog): visible `name`*, `contact`*, `website` (optional, format checked when filled); `business` and `message` sit in `<details class="form-more">` ("Add details (optional)"). The package is `<input type="hidden" name="package">` (default `audit` on the main pages, `consult` in the consultation form and in the short contact form); package buttons and `?package=X` set its value, an unknown value keeps the default. There is no consent checkbox: a small notice with a link to the privacy page sits under the submit button. `app.js` validates only the visible required fields (plus the website format when it is filled); fields inside `<details>` only have `maxlength`, and an error inside a closed `<details>` opens it before the focus moves there. There is no "preferred way to talk" field any more. The short contact form (/sites/, `#contact-fallback`) has only `name`* and `contact`*, with the same validation. The `contact` field accepts anything a person can be reached by (`contactRule()` in `app.js`): an email, a Telegram `@name` / `t.me/name` / bare username, a phone (9–15 digits, spaces, brackets, hyphens, dots, `+` and the words viber/telegram/tel ignored), or any other text of 5+ characters; only an empty value or one shorter than 5 characters is rejected. In HTML the field has just `required` and `minlength="5"`, no `pattern`.

### Forms without JavaScript

Every `<form>` has `method="post"`, `action="https://api.web3forms.com/submit"`, `accept-charset="UTF-8"` and static hidden fields `access_key`, `subject` (ends with `(no-JS)`), `from_name`, `redirect` (`<base>/<this page>/?sent=1` on the main pages; on /sites/ each form has its own: `?sent=mockup`, `?sent=contact_inline`, `?sent=consult`), so a submit before or without `app.js` is delivered natively instead of going to the URL as a GET. `app.js` still calls `preventDefault()` and sends its own explicit JSON payload: fixed keys plus the visible fields and radio groups of that form by their `name` (hidden inputs are not read or validated). On `?sent=1` (the first form of the page) or `?sent=<form type>` it hides that form, shows its success text without a request number (the consultation dialog opens for `?sent=consult`) and removes `sent` from the URL; no `generate_lead` is sent for it. Checked on 2026-11-10: with the current Web3Forms plan the `redirect` field was ignored (the visitor lands on Web3Forms' own success page, `https://api.web3forms.com/submit/success`), so `?sent=1` only appears if that changes; the lead is still delivered and the URL carries no data. At the very start, before GA is initialised, `app.js` removes the whole query if it contains `name`, `contact`, `website`, `message` or `business`, so personal data never reaches `page_location`. The audit, consultation and mockup forms have a `<noscript>` note with the Telegram handle. On /sites/ and /ua/sites/ the consultation form lives in a `<dialog>` that cannot be opened without JS; the page buttons (`href="#contact-fallback"`) then jump to the contact block, where the short contact form is a normal form on the page and works natively (`required`, `minlength`), as does the mockup brief in `#mockup`. There is no `<noscript>` copy of the consultation form any more: without JS the page shows two forms, the brief and the short contact form. The Telegram button of the contact block has a static `https://t.me/studiofits` href (JS sets the same value from `js/config.js`): if the handle changes, change it in `js/config.js`, the contact-block buttons of the 4 pages and the `<noscript>` notes together. Email controls carry `.js-only` and are hidden without JS (`<noscript><style>` in the head).

When adding an event, add a row here in the same change.

## The Impossible CAPTCHA (/play)

English-only browser game for social traffic; the exception to the "EN and UA are identical" rule. Not linked from the site menus. Everything runs in the browser, no backend. `css/style.css` is not loaded there.

| What | Where |
| --- | --- |
| Page | `play.html` (GitHub Pages serves it as `/play` with no redirect, so it matches the canonical). `play/index.html` is only a stub for `/play/`; it must point at `play.html`, never at `/play` |
| Styles | `css/play.css` |
| Score and scribble detection (pure functions, thresholds) | `js/play/geometry.js` |
| Game states, texts, hints, achievements, sharing, events | `js/play/game.js` |
| Sounds (Web Audio, no files) | `js/play/sound.js` |
| 1080x1920 story card and its QR code | `js/play/story.js`. The QR is a fixed matrix of the share link: if the domain changes, make a new one (`segno.make(url, error="l")`, one hex number per row) |
| Social preview | `assets/play/og.png`, source `assets/play/og.svg` |
| Tests | `node --test tests/play/geometry.test.mjs`; `node tests/play/e2e.mjs [shots-dir or -] [phones\|tablets\|play\|share]` (Playwright + Chromium) |

Rules: never give the solution away in hints, shared text, the story card (it shows the best circle, or "Drawing classified" when there is none) or the social preview. `js/play/prelude.js` runs between `config.js` and `app.js` and turns Clarity off on this page, because Clarity records pointer movements, i.e. the drawing. Progress lives in `localStorage` key `fs_play` (`best`, `attempts`, `wins`, `seconds`, `sound`, `theme`, `awards`) and is sent nowhere.

Events go through the `gtag` that `app.js` sets up (same Consent Mode, same `traffic_type` rule). All carry `page_language` and `device_type` (`mobile`, `tablet`, `desktop`); all except `captcha_page_view` and `captcha_start` add `attempt_number`, and the game events add `accuracy_score` and `duration_seconds` (visible seconds of this run). Never coordinates.

| Event | Extra parameters | Fires when |
| --- | --- | --- |
| `captcha_page_view` | | Page opened |
| `captcha_start` | `attempt_number` = 0 | Click on the checkbox |
| `captcha_attempt` | `completion_status` (`rejected`, `incomplete`, `bot_detected`, `human_verified`), `achievement_name` (ids joined with commas, only when something was unlocked) | Every counted attempt; taps, tiny drawings and follow-up strokes of one burst do not count |
| `captcha_personal_best` | | The saved best result is beaten |
| `captcha_perfect_circle` | | 100% drawn |
| `captcha_bot_detected` | `completion_status` | The red screen is shown |
| `captcha_rage_detected` | | The scribble is recognised |
| `captcha_completed` | `completion_status`, `achievement_name`; here `accuracy_score` = best circle of the run | The green screen is shown |
| `captcha_share_click` | `share_method` (`native`, `clipboard`, `story_native`, `story_download`), `completion_status` | A share button is pressed |
| `captcha_share_success` | same | The share sheet finished or the text was copied. Not sent for `story_download`: the browser does not report it |
| `captcha_restart` | `completion_status` of the run that was left (`in_progress`, `bot_detected`, `human_verified`) | Restart, Try again, Play again |
| `captcha_portfolio_click` | `cta_location` (`logo`, `victory`), `completion_status` | Click through to the main site |

## Demo shops (/demo/)

Ukrainian-only demo stores that show a client how a shop and its GA4 e-commerce tracking work. Fictional brands, no real payments, no personal data. Linked from the "Online stores" group of `#examples` on /sites/ and /ua/sites/ and from the main pages' header ("Demo" → `sites/#shops`).

| What | Where |
| --- | --- |
| Shop template (all logic, hash routing, cart, analytics panel) | `demo/shop/shop.js`, `demo/shop/shop.css` |
| Niche data (one file per niche, same schema) | `demo/data/<niche>.json`: `coffee` («Зерно і Ранок»), `petfood` («Хвіст і Миска»), `cosmetics` («Трава і Шовк») |
| Product pictures (SVG packs in brand colours; replaceable by real photos via `image`) | `demo/assets/<niche>/<id>.svg` |
| Pages | `demo/<niche>/index.html` |

Page = thin HTML: `<html lang="uk" data-site-lang="ua" data-demo-niche="<niche>">`, `<meta name="robots" content="noindex, nofollow">`, a self canonical (`https://fitsak.com/demo/<niche>/`, needed by `scripts/lint.mjs`), `../../css/style.css`, `../shop/shop.css`, inline `window.FS_PAGE = { demo: true }` **before** `../../js/config.js`, `../../js/app.js` (consent banner + Consent Mode), `../shop/shop.js`; the demo bar («Демо-магазин Fitsak Studio. Не справжній магазин.» + «Хочу такий магазин» → `../../ua/sites/#mockup`), `<div id="shop">` and the `#consent` banner. `robots.txt` has `Disallow: /demo/`; demo pages are **not** in `sitemap.xml` or `scripts/set-base-url.mjs`.

**Add a niche:** write `demo/data/<niche>.json` (schema below), put the pictures into `demo/assets/<niche>/`, copy `demo/coffee/index.html` to `demo/<niche>/index.html` and change `data-demo-niche`, title, description and canonical. No new code.

JSON schema: `{ niche, brand, logoText, colors: { bg, ink, accent, accentInk, soft }, hero: { title, sub, cta, badges: [] }, delivery: { freeFrom, price, text }, products: [ { id, name, category, price, oldPrice?, short, description, image ("assets/<niche>/<id>.svg", relative to `demo/`), variants: [ { label, options: [], priceDelta?: [] } ], hit? } ], subscription: { title, text, discountPercent, periods: [] } }`. Prices in UAH; `priceDelta[i]` is added to `price` for option `i`. 6–8 products per niche.

Routes (hash, browser Back works): `#/`, `#/product/<id>`, `#/cart`, `#/checkout`, `#/done`. Cart: `localStorage` key `fs_demo_cart_<niche>` (in memory if storage is blocked). Checkout is a demo: the fields are disabled and prefilled («Демо Покупець», «+380 00 000 00 00», «м. Демо, відділення 1»), nothing is typed or collected, there is no payment and no `<form>`. `#/done` says «Це демо Fitsak Studio. Замовлення не створено, гроші не списано.»

**Analytics.** `js/config.js` → `DEMO_GA_MEASUREMENT_ID` (separate GA4 property; placeholder `G-XXXXXXXXXX`). On a demo page (`window.FS_PAGE.demo === true`, or `data-demo-niche` on `<html>`) `app.js` uses this ID instead of `GA_MEASUREMENT_ID`: the main fitsak.com GA4 is never loaded there, the placeholder means no `gtag.js` at all, Clarity is off and `scroll_depth` is not sent. Same Consent Mode v2 start and banner as the site. `app.js` exposes `window.FS_ANALYTICS.send(name, params)` on demo pages only; it sends **only after Accept** (`fs_consent` = `granted`) and returns `sent`, `no_consent` or `off` (no ID). The panel «Що бачить аналітика» (right column 340 px from 1024 px; below that a 40 px pill «📊 Аналітика (N)» opens a bottom sheet; the page has bottom padding for the pill, and while «У кошик», «Оформити» or «Підтвердити замовлення» passes under it the pill is lifted just above that button) shows every event with that status: «надіслано в GA4», «не надіслано: немає згоди», «не надіслано: демо-аналітика не підключена». The panel log (max 30) lives in sessionStorage `fs_demo_log_<niche>`.

Demo events (GA4 e-commerce schema, `currency: "UAH"`, `items[]` with `item_id`, `item_name`, `item_category`, `item_variant`, `price`, `quantity`; every event also carries `demo_niche` and `is_demo: true`, plus `page_language` = `ua` from `track()`; no personal data exists to send):

| Event | Extra parameters | Fires when |
| --- | --- | --- |
| `view_item_list` | `item_list_name` (`Каталог`), items with `index` | Home page catalogue is shown |
| `select_item` | `item_list_name` (`Каталог` or `Хіти`) | Click on a product card |
| `view_item` | `value` | Product page opened |
| `add_to_cart` | `value` | «У кошик» on the product page, or + in the cart |
| `remove_from_cart` | `value` | − or «Видалити» in the cart |
| `view_cart` | `value` | Cart opened |
| `begin_checkout` | `value` | Click on «Оформити» |
| `add_shipping_info` | `value`, `shipping_tier` | Checkout step shown |
| `purchase` | `transaction_id` (`DEMO-<timestamp>`), `value` (items), `shipping` | «Підтвердити замовлення» |
