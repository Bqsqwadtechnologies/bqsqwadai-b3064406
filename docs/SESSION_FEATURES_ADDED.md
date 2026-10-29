# Features added on main (this session) + what is still missing

## Added on website `main`

### Teams
- Create / join public & private teams, unique `@username` links `/t/{username}`
- Member group chat **without** AI or credits
- **Ask AI** / `@ai` only invokes the model; team credit pool charged
- Optional **member personal-credit contribution** (member must accept; min + daily max)
- Leave team + transfer ownership (server + functions)
- Recommend **White** community team (admin seeds once via `teamSeedWhite`)
- Navbar + AppMenu Teams / Tasks links

### Admin
- **Broadcast to all users** (Admin → Push notifications)
- Optional **require acknowledge** → blocks chat until user taps “I understand”
- Token/generation pricing already live (admin only — **not** team admins)

### Notifications
- Search inside the notification panel
- Extra kinds: team, task, sales, plan, credits
- Blocking overlay for admin broadcasts

### Credits UX
- Reload banner component when balance is 0 (midnight GMT+1 / Africa/Lagos)
- Micro-unit credit math helper (7 decimals)

### Other
- Theme anti-flash boot script
- BqLoader / stream text helpers
- Contact Sales creates sales pipeline + task when signed in
- My tasks page

## What “Seed White” means
One recommended public team named **White** with username `white`. Only a platform admin can create that reserved username once. Users then see it recommended on `/teams` and can join freely.

## Team admins cannot set credit prices
Confirmed by design: only the platform Admin Control Center configures prices. Team settings only allow member opt-in to spend **their own** credits.

## Still thin / next polish
- Wire Leave + Contribute toggles into team page UI buttons (API ready)
- Mount `CreditReloadBanner` on main chat composer
- Faster team message polling or realtime listeners
- Transparent logo asset
- Android native team routes
- Chat wallpaper charge path if not already 2 credits in generation pricing

## Missing feature ideas worth adding later
1. Team invite by email + deep links  
2. @mention a teammate (not only AI) with notification  
3. Team file board / shared attachments gallery  
4. Per-member spend dashboard for team owners  
5. Scheduled admin broadcasts  
6. Chat wallpaper presets marketplace  
7. Voice notes in team rooms  
8. Read receipts for team messages  
9. Export team project transcript  
10. Stronger rate limits on team Ask AI  
