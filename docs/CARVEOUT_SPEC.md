# CarveOut — Technische Zusammenfassung

**Intern / Stand: September 2026**

---

## 1. App-Überblick

CarveOut ist eine mobile-first Web-App für strukturierte Selbstoptimierung. Zielgruppe: Erwachsene (25–45), die Fitness, Tagesroutinen und mentale Balance in einer App zusammenführen wollen — ohne Abo-Chaos oder Datensilos.

Das Produkt basiert auf **4 Pillars** (Domänen), die einzeln freischaltbar sind:

| Pillar | Farbe | Funktion |
|---|---|---|
| **Workout** | `#E8642A` Orange | WOD-Datenbank (708 lokale JSON / live 905 total, **287 `is_visible=true`**), Timer (AMRAP/ForTime/EMOM/Tabata), Krafttraining-Modus (Satz-basierter Flow mit Gewichts-/Rep-Tracking), History, Highscores |
| **Routine** | `#4A90D9` Blau | Tagesroutinen, To-dos, Wochenübersicht; MoodCheck jetzt auf HomePage |
| **Mobilität** (Stretching) | `#7BC67E` Grün | 65 dreisprachige Übungen, 18 Routinen, Guided Session mit Progress-Ring + Timer, bilateral support, History + Supabase-Sync; Nav-Label: DE Mobilität / EN Mobility / ES Movilidad — DB-ID `stretching` unverändert |
| **Achtsamkeit** (Meditation) | `#9B7FD4` Lila | 20 geführte Meditationen (7 Kategorien), 8 Breathwork-Techniken, Custom Presets, Web Audio API (Gong, Klangschale, Regen, Wellen), Custom Timer, Screen Wake Lock, Gong am Session-Ende; Ambient-Sound-Dateien unter `public/audio/ambient/`; Nav-Label: DE Achtsamkeit / EN Mindfulness / ES Atención — DB-ID `meditation` unverändert |

Migrations-Hintergrund: Rebuild aus zwei Vorgänger-Apps (`wod-tracker/` Vanilla-JS-PWA mit ServiceWorker, `mein-tag/` v1.4.0 HTML). Beide Ordner liegen noch im Repo und bleiben unberührt.

---

## 2. Architektur

### Monorepo (Turborepo + npm Workspaces)

```
carveout/
├── apps/
│   ├── web/          # Haupt-React-App (@carveout/web)
│   └── landing/      # Landingpage — Placeholder (Phase 6)
├── packages/
│   ├── types/        # Shared TypeScript-Typen (@carveout/types)
│   ├── i18n/         # i18next-Setup + Locales (@carveout/i18n)
│   └── ui/           # Shared Components — Placeholder (@carveout/ui)
├── turbo.json
├── package.json      # Root-Workspace-Config
├── setup-server.sh   # Server-Provisioning-Skript
├── scripts/
│   ├── generate_icons.mjs  # Generiert icon-192.png / icon-512.png / apple-touch-icon.png aus icon-source.svg via @resvg/resvg-js
│   ├── generate_ping.mjs   # Generiert meditation-ping.wav (528 Hz Sinus, 1,4 s Decay) via Node
│   ├── generate_gong.mjs   # Generiert meditation-gong.wav (Mehrklang-Gong, 5,5 s) via Node
│   └── cleanup-single-exercise-workouts.sql  # Einmaliges DELETE für custom_workouts mit genau 1 Übung und created_at vor 2026-09-29 05:00 UTC. Dieselbe Grenze löscht die App pro User beim Laden. Neue Ein-Übungs-Workouts bleiben.
└── .github/
    └── workflows/
        └── deploy.yml
```

**turbo.json Tasks:**
- `build` → abhängig von `^build`, Output: `dist/**`
- `dev` → kein Cache, persistent
- `lint` → abhängig von `^lint`

### apps/web — Interne Struktur

```
apps/web/src/
├── App.tsx                    # Routing + Route Guards (ProtectedLayout / AuthLayout / AdminRoute)
├── main.tsx                   # React-Root
├── index.css                  # Tailwind-Import + @theme-Block
├── styles/tokens.css          # CSS Custom Properties (Pillar-Farben, Spacing, Radius)
├── lib/
│   ├── supabase.ts            # createClient; isSupabaseConfigured = true (Konstante). Fehlen VITE_SUPABASE_* → throw beim Import
│   ├── push.ts                # Push Notification Helpers (subscribeToPush, unsubscribeFromPush)
│   ├── adaptiveSuggestion.ts  # Pure Funktion `getSuggestedPillar(goal?: string | null): Pillar` — Empfehlung nach Uhrzeit (05–10 immer routine); Tiebreaker per goal: Mittag (10–17): `beweglichkeit`→stretching, `entspannen` ab 14h→meditation, sonst workout; Abend (17–21): `kraft`/`abnehmen`→workout, `entspannen`→meditation, sonst stretching; Nacht→meditation; **Loading-Fix**: `AdaptiveSuggestion` rendert erst wenn `profile` nicht null ist (Supabase-Delay-Guard); **TodayPillarTracker-Buttons**: Chip-Tap navigiert direkt zur Pillar-Route (nicht nur visuell)
│   ├── customWorkouts.ts      # CustomWorkout + CustomSession Typen; localStorage-Fallback-Funktionen: `loadLocalWorkouts` / `saveLocalWorkout` / `deleteLocalWorkout` (Key: carveout_custom_workouts); `equipment?: string[]` liegt im Supabase-`config`-JSON (keine neue Spalte); CustomSession bleibt localStorage-only; `home?: SessionHome` liegt im Supabase-`config` und bestimmt die Liste (Workout, Stretching, Meditation)
│   ├── wodExercises.ts        # `splitWodExercises(text)`: Katalog-Freitext → lesbare Zeilen (· / ; / Nummerierung / Komma-Listen, Ranges wie `21-15-9` bleiben eine Zeile)
│   └── timerLabels.ts         # TimerMode, TimerLabel, TIMER_LABELS (name/desc/emoji/color pro Modus), TIMER_MODE_LIST, WOD_TYPE_TO_MODE (DB-Typ → TimerMode)
├── store/
│   ├── authStore.ts           # Zustand-Store: user, session, loading, profile; signIn/signUp/signOut/initialize/fetchProfile/updateProfile; WorkoutLocation + DEFAULT_EQUIPMENT_BY_LOCATION + equipment_by_location
│   ├── audioStore.ts          # Zustand-Store (persist: 'audio-mute'): isMuted: boolean, toggleMute()
│   ├── sessionStore.ts        # Zustand-Store (kein persist): isSessionActive: boolean; setSessionActive(v: boolean); genutzt von TimerView + KraftTimerView um laufende Session app-weit zu tracken (Swipe-Sperre während Timer läuft oder Completion-Screen aktiv)
│   └── toastStore.ts          # Zustand-Store: toasts[], addToast(), removeToast(); ToastType: success|error|info|warning; max. 3 gleichzeitig
├── pages/
│   ├── LandingPage.tsx            # Marketing-Landingpage DE/EN; inline `useLang` (localStorage + Browser-Fallback, Default DE); Sektionen inkl. `ChatSessionSection` (Vorteil JSON-Import, Link `/session-import`); Fade-in on scroll via IntersectionObserver; öffentliche Route `/`
│   ├── SessionImportPage.tsx      # Öffentlich `/session-import`: Vorteil, Schritte, Kurzbeispiel, DE/EN, LandingNav + Footer
│   ├── ImpressumPage.tsx          # Impressum DE/EN; inline `useLang` (localStorage + Browser-Fallback, Default DE); nutzt LandingNav + LandingFooter; öffentliche Route `/impressum`
│   ├── DatenschutzPage.tsx        # Datenschutzerklärung DE/EN; inline `useLang`; nutzt LandingNav + LandingFooter; Abschnitte: Verantwortlicher, Daten, Zweck, Dritte, Rechte, Speicherdauer; öffentliche Route `/datenschutz`
│   ├── HomePage.tsx               # Dashboard: Greeting + i18n-Datum, OnboardingSlides-Overlay, WhatsNewBanner, AdaptiveSuggestion (nur wenn `carveout_show_motivation !== 'false'`), TodayPillarTracker, MoodCheck (useDailyLog), Tabs Routinen/To-Do/Woche. Kein TodaysWod — der steht nur im WODs-Tab. **WeekStrip**; `showMotivation` als `useState(() => localStorage.getItem(...) !== 'false')` (robuster als direkter Aufruf); WeekStats + RecentActivity entfernt
│   ├── HistoryPage.tsx            # Kombinierter Verlauf: Workout / Mobilität / Achtsamkeit; Filter nach Pillar (Alle + 3 Chips); chronologisch neueste zuerst; Eintrag: Pillar-Farbe, Name, Dauer/Score, Datum; nutzt useWodHistory + useStretchingLogs + useMeditationLogs; Route `/history`
│   ├── LoginPage.tsx
│   ├── RegisterPage.tsx
│   ├── OnboardingPage.tsx     # 4 Schritte: Sprache → Ziel → Equipment → Abbildung (Mann/Frau); Ziel und Equipment überspringbar; die Seite scrollt, der Abschluss-Button bleibt erreichbar; speichert per Update (Signup-Trigger hat die Zeile schon), Insert nur wenn die Zeile fehlt; ohne Session klare Fehlermeldung statt RLS-Fehler; Pillars immer alle 4 (`primary_pillar: 'workout'`)
│   ├── WorkoutPage.tsx        # Tabs: WODs / Timer / History. WODs-Tab: eine Leiste mit Meine Workouts, Session einfügen und Neues Workout (gleiche Schrift, gleiche Farbe), darunter das Workout des Tages, dann Standort-Dropdown (Alle/Home/Gym/Bodyweight/Outdoor), Suche und Filter, dann die Liste. Karten p-3, Listenabstand 8px. (früher: Workouts-Label, Location-Kacheln); Kategorie-Chips (Alle/CrossFit/HIIT/Kraft-Ausdauer/Kraft - Wenig Zeit/Krafttraining) als `flex flex-wrap` (kein overflow-x-scroll) über WodList; `wodCategory`-State → WodList-Prop; **Equipment-Filter**: `profile.equipment` → `userEquipment`; Location-Kacheln → `equipmentFilter`. Toggle "Alle anzeigen" (`showAllEquipment`) setzt `effectiveLocation` auf null (Kacheln unselektiert, beide Filter aus). Location-Klick bei aktivem Toggle schaltet den Toggle aus und wählt die Kachel. Timer-Tab idle-Zustand öffnet FreeTimerWizard (variant=adhoc) via "Timer konfigurieren"-Button; Krafttraining-Tab öffnet KrafttrainingView; timerConfig enthält exercises?: WizardExercise[]; handleWizardStart/handleAdhocStart nehmen 5. Param exercises auf; TimerView bekommt exercises={timerConfig.exercises}; `onShowHistory={() => setTab('history')}` an TimerView weitergegeben; Eigene-Tab zeigt CustomWorkoutsPage; **Tab-Sperre während Warmup**: `showWarmupTimer`-State sperrt Tab-Wechsel; `handleAdhocStart` setzt aktiven Tab explizit auf 'timer' (verhindert TimerView-Unmount + unterbrochene adHocLog-Kette)
│   ├── RoutinePage.tsx        # Titel: Routinen; Tabs: Routinen / Todo / Woche (kein WaterTracker, kein MoodCheck); hört auf `carveout:workout-completed` CustomEvent — auto-completed offene Todos deren Text `/workout|training|sport/i` matcht; TodoList via `display:none` gemountet statt konditionellem Unmount → activeList-State bleibt beim Tab-Wechsel erhalten; `todosLoading`-Prop an TodoList weitergereicht
│   ├── StretchingPage.tsx     # Stretching-Pillar (Phase 4); FilterBottomSheet (Goal/Kategorie inkl. Yoga-Subcategory + yoga_flow, Dauer); 5 Yoga Flows (YOGA_FLOWS-Array: Morgen-Flow/Hüft-Öffner/Rücken-Relief/Power-Flow/Schlaf-Flow) als clientseitige virtuelle Routinen — Exercises per Name-Hint-Match aus DB gelöst; `resolvedYogaFlows` useMemo; Flow-Cards mit Level-Badge + holdTime-Prop an GuidedSession
│   ├── MeditationPage.tsx     # Meditation-Pillar (Phase 5); Sub-Tabs im Meditieren-Tab: Ungeführt (UnguidedTimer, Hauptstart „Meditation starten“) / Geführt (GuidedPlayer + DB-Sessions); FilterBottomSheet (Kategorie + Dauer) nur im Geführt-Sub-Tab; **Hintergrundklang** (`AmbientPlayer`) und **Freie Meditation** stehen darunter als zugeklappte Zeilen, unabhängig vom Sub-Tab. Aufklappen zeigt die Ambient-Chips bzw. SOUND_OPTIONS + 5/10/20-min-Quick-Select + Start; view=free_meditation startet AdHocMeditationTimer mit gewähltem `sound`-Prop. Läuft ein Hintergrundklang, steht Name und „läuft“ in der zugeklappten Zeile.
│   ├── FavoritesPage.tsx      # Drei Sektionen (Workouts / Stretch & Yoga / Meditationen), URL-Param ?section=
│   ├── ProfilePage.tsx        # Datei noch im Repo, **nicht geroutet**. `/profile` → `/settings` inkl. Query (`?checkout=success`). CheckoutSuccess/Cancel-Pages existieren nicht.
│   ├── SettingsPage.tsx       # Submenüs: Allgemein (Sprache, Ziel, Equipment, E-Mail-Anzeige + Passwort-Reset via `supabase.auth.resetPasswordForEmail`), Pillar-Toggle (aktive Pillars + Primary Pillar Hinweis), Benachrichtigungen (Push), Training (Substitution-Toggle, Silent-Mode, **Toggle "Motivationstext anzeigen"** — localStorage Key: `carveout_show_motivation`, default on; steuert AdaptiveSuggestion auf HomePage), **Musik-Links** (3 Text-Eingaben für externe Musik-URLs; localStorage Keys: `carveout_music_workout`, `carveout_music_stretching`, `carveout_music_meditation`; kein Player — reine Link-Öffner), Weitere (Feedback); Abo-Status als zusätzliches Submenu; **Toggle "Inaktive Bereiche ausblenden"** (localStorage Key: `hide_inactive_pillars`; CustomEvent `hide_inactive_changed` → Sync zu BottomNav + Sidebar); SaveButton als Outline-Button (border accent, transparent background); liest `user` (zusätzlich zu `profile`) aus authStore; **Push-Fixes (Session AI)**: Permission-denied Check beim Mount → `pushError` sofort gesetzt wenn `Notification.permission === 'denied'`; Push-Präferenzen laden via `maybeSingle()` statt `single()` (kein 406-Fehler wenn Zeile fehlt)
│   └── admin/
│       ├── AdminDashboardPage.tsx
│       ├── AdminUsersPage.tsx
│       ├── AdminTasksPage.tsx
│       └── AdminPlaceholderPage.tsx
├── components/
│   ├── landing/
│   │   ├── LandingNav.tsx      # Sticky Header; Anchor-Links #features / #pricing; DE/EN-Toggle; Login + Start-CTA
│   │   ├── Hero.tsx            # Hero-Sektion mit Headline, Subline, Start-CTA; Pillar-Erwähnung als "Routine" (nicht Ritual)
│   │   ├── PersonaSection.tsx  # Zielgruppen-Karten (3 Personas)
│   │   ├── PillarSection.tsx   # 4 Pillar-Karten mit Farbe + Feature-Liste; Routine-Karte mit Label "Routine" (nicht Ritual)
│   │   ├── HowItWorks.tsx      # 3-Schritt-Erklärung
│   │   ├── ResultsTimeline.tsx # Timeline „Was du in 4 Wochen erreichst"
│   │   ├── PricingSection.tsx  # Pricing-Cards; Checkout via `useSubscription.startCheckout` (Edge Function). Keine In-App Success/Cancel-Routen.
│   │   ├── CtaSection.tsx      # Bottom-CTA mit Start-Button
│   │   └── LandingFooter.tsx   # Footer mit DE/EN-Toggle + Links
│   ├── layout/
│   │   ├── AppShell.tsx       # Layout mit <Outlet />, aktiver Pillar als Context; Mobile-Header (52px, bg: --color-bg-card + border): Links: CarveOut-Logo + Name; Rechts: Vorname als Link zu /settings (max-[360px]:hidden, aria-label "Einstellungen") · Mute · Favoriten · Settings-Link; MAIN_ROUTES-Reihenfolge: /home · /routine · /workout · /stretching · /meditation; Swipe-Navigation (TouchEvent, 50px-Threshold, 30px vertikale Drift-Grenze, active_pillars-aware Route-Reihenfolge); bei `isSessionActive` sind Mobile-Header und Bottom-Nav ausgeblendet; Soft Portrait via `usePreferPortrait` + `PortraitHint` im Querformat
│   │   ├── BottomNav.tsx      # 4 Tabs (versteckt ab lg): Mein Tag `/` (`--color-pillar-routine`), Training `/workout`, Mobilität `/stretching`, Achtsamkeit `/meditation`. Kein eigener Routine-Tab. Inaktive Pillars weiter ausblendbar.
│   │   ├── Sidebar.tsx        # Desktop-Sidebar (240px, ab lg); dieselben 4 Punkte wie BottomNav, Mein Tag auf `/`. Footer: ein Link zu /settings.
│   │   └── AdminLayout.tsx    # Layout-Wrapper für /admin/*
│   ├── home/
│   │   ├── TodayPillarTracker.tsx  # 4 Chips (Done/Open) aus useTodayPillars; dreisprachig; Header-Label: "Aktueller Stand von heute · N von 4" (de/en/es); Chip-Reihenfolge: Routine · Workout · Mobilität · Achtsamkeit; kurzer Tap → Pillar-Route (useNavigate); **Long-Press (500ms)** → Bottom-Sheet Context-Menu "Heute erledigt ✓" / "Already done" — schreibt in `pillar_manual_logs` via Supabase Upsert; zeigt "Bereits erledigt" wenn Pillar schon done; `longFiredRef` verhindert Navigation nach Long-Press
│   │   ├── AdaptiveSuggestion.tsx  # Empfehlungskarte nach Tageszeit; übergibt `profile.goal` + bereits erledigte Pillars (aus `useTodayPillars`) an `getSuggestedPillar()`; wenn `pillar === null` (alle Pillars erledigt) → "Alle Einheiten für heute erledigt 🎉"-Card (dreisprachig); sonst Pillar-Headline + Sub; kein separater Loading-Guard (profile-null wird von getSuggestedPillar als kein Ziel behandelt)
│   │   ├── TodaysWod.tsx           # Deterministischer Tages-WOD aus Editor's-Pick-Pool (`pickByDate`: Index = dayOfYear % pool.length); staleTime 1 h; Fallback auf `EDITORS_PICK_IDS`-Set wenn Supabase-Pool leer; **Mood-adaptive Logik**: liest letztes Mood (heute oder gestern) via Query `recent_mood_wod` aus `daily_logs` (auth-gated); LOW_MOODS={Müde, Gestresst} → Erholungs-Karte mit Navigation zu /stretching + /meditation statt WOD; HIGH_MOODS={Super} → normales WOD + "Push Hard 🔥"-Badge; kein Mood / anon → normales WOD; dreisprachig (DE/EN/ES)
│   │   ├── OnboardingSlides.tsx    # Fullscreen Produkttour (z-50 Overlay); lädt Slides aus `public/onboarding-slides.json`; guard: `carveout_tour_done` localStorage-Flag — zeigt sich nur einmalig; **Slide-Interface**: id/emoji/title/subtitle/pillarColor + `pillars?: SlidePillar[]` (farbige Pillar-Chips) + `subtitleExtra?: string` (prominente zweite Zeile, text-lg font-bold); Rendering: wenn `pillars` gesetzt → Chip-Reihe statt subtitle; wenn `subtitleExtra` gesetzt → subtitle + subtitleExtra; sonst nur subtitle (text-base); Navigation: Weiter/Zurück/Überspringen/"Los geht's!"; dreisprachig (SKIP/NEXT/START_LABEL); Props: lang (default 'de'); montiert in HomePage als erstes Element
│   │   ├── WhatsNewBanner.tsx      # Dismissible What's-New-Banner auf HomePage; lädt `public/whats-new.json` (Felder: version/emoji/title/text); localStorage Key: `carveout_whats_new_dismissed_v<version>` (pro Version einmalig); Styling: Routine-Blau (`#4A90D9`)
│   │   ├── WeekStrip.tsx           # 7-Tage-Aktivitäts-Widget auf Mein Tag (unter Pillar-Kacheln); farbige Dots (4 Pillars) pro Tag; Link zu `/history`; nutzt `useWeekPillars`; dreisprachig (DE: "Letzte 7 Tage", EN: "Last 7 Days"); ersetzt WeekStats + RecentActivity
│   │   ├── WeekStats.tsx           # **Entfernt aus HomePage** — ersetzt durch WeekStrip; Datei im Repo, nicht mehr gerendert
│   │   └── RecentActivity.tsx      # **Entfernt aus HomePage** — ersetzt durch WeekStrip; Datei im Repo, nicht mehr gerendert
│   ├── workout/
│   │   ├── WodCard.tsx        # zeigt `⭐` (title "Editor's Pick") wenn `wod.is_editors_pick = true`
│   │   ├── WodList.tsx        # sessionStorage-Persistenz für Suchbegriff (Key: wod_search) **und Filter-State** (Key: wod_filters — Typ/Kategorie/Schwierigkeit/Dauer/Equipment werden beim Verlassen der Seite erhalten); FilterBottomSheet (Typ, Kategorie, Schwierigkeit, Dauer Von-Bis, Equipment Exclude — Editor's-Pick-Filter **entfernt**); Würfel-Button für Random-WOD; empfängt `userEquipment`-Prop (→ useWods); `editorsPick`-State intern entfernt, nur noch `editorsPickProp` als externer Prop
│   │   ├── WodDetail.tsx      # enthält FavoriteButton (contentType="wod", color="#E8642A"); Detailansicht ohne Warmup-Akkordeon, ohne Warmup-Knopf und ohne Scaling; Warmup bleibt im Start-Wizard; läuft der Timer, bleiben nur die Zurück-Zeile mit dem Namen und der Timer; nutzt WOD_TYPE_TO_MODE aus timerLabels.ts; feuert `carveout:workout-completed` CustomEvent bei Timer-Ende; `setShowScore(true)` aus `onComplete` entfernt — Completion-Screen wird von TimerView selbst gehandelt; **adHocLog immer aktiv**: `adHocLog` und `workoutName` werden bedingungslos an `TimerView` übergeben — jeder Timer-Start in `WodDetail` (direkt oder via Warmup) erzeugt einen `wod_history`-Eintrag mit dem WOD-Namen; `startedViaWarmup`-State entfernt; **Custom-Workout-Ansicht (`!wod`-Zweig)**: wenn `wodName` keinem DB-/JSON-WOD entspricht, wird via `useCustomWorkouts` nach passendem Custom Workout gesucht (`name === wodName`); bei Treffer: Custom-Workout-Ansicht (Name, Modus-Badge, Übungsliste); Start-Button startet `TimerView` mit gespeicherten `exercises`; `adHocLog` + `exercises` werden wie im Standard-Pfad an `addEntry.mutate()` übergeben (History-Augmentierung); **Session-Anpassung (Katalog)**: nummerierte Übungsliste; „Temporär anpassen“ (Dauer ±, Textarea) nur session-lokal; Timer: ForTime-Cap = Session-Minuten wenn > 0, AMRAP = Minuten, EMOM/Tabata-Länge aus den Minuten; „Bei eigenen speichern“ → `custom_workouts` `{name} (angepasst)` inkl. Equipment im config JSON
│   │   ├── TimerView.tsx      # Nutzt timer.worker.js; AMRAP/ForTime/EMOM/Tabata konfigurierbar; adHocLog-Prop: auto-Log in wod_history ohne WOD aus DB; CountdownOverlay: 3-2-1-Go Einblendung vor Timer-Start (SVG-Puls-Animation); exercises-Prop (WizardExercise[]): zeigt Übungsliste unterhalb Timer-Controls (Nummer, Name, optional Detail); Reset-useEffect prüft `isComplete` — kein Reset nach Timer-Ende (Restart-Bug-Fix); **EMOM/Tabata Übungsrotation**: aktueller Übungsname prominent + `NextExercisePreview` (EMOM: letzte 10s des Intervalls; Tabata Work: letzte 10s; Tabata Rest: gesamte Phase); **autoStart**: wenn `initialMode` gesetzt → `autoStart=true` → Config-UI + Modus-Selektor ausgeblendet, Countdown startet direkt beim Mount (useEffect on []); **Beep 10s vor Ende**: Web Audio API, kurzer Warnton (880 Hz) bei `timeLeft === 10` (nur ForTime/AMRAP); **Completion-Screen**: `isComplete` → eigener Screen (Emoji, "Gut gemacht!" / "Well done!", Score, Buttons: Schliessen + "In History anzeigen"); `onShowHistory`-Prop; `isComplete` in `setSessionActive` eingeschlossen (Swipe auch während Completion-Screen gesperrt); **exercises-Logging**: übergibt `exercises` an `addEntry.mutate()` wenn `exercises.length > 0` (Session AR)
│   │   ├── ExerciseInfoButton.tsx # `i` in der Übungszeile; Sheet mit Name, Angabe, Equipment, Kurztext (de/en/es aus `exerciseBlurbs.json`), Trainings-Frames wenn vorhanden, externer YouTube-Suchlink.
│   │   ├── FreeTimerWizard.tsx  # Wizard, 4 Steps für alle Modi inkl. Kraft: Modus → Übungen → Konfiguration/Name → Warmup-Frage (Keins/Kurz/Standard/Kraft · 8:10 für jeden Modus, zehn Übungen à 40s, 10s Pause, zuletzt Jumping Jacks). variant='save' speichert via customWorkouts.ts; variant='adhoc' startet ohne Speichern. Gespeicherte und neue Kraft-Workouts fragen Warmup vor dem Start; onStart(mode, minutes, withWarmup?, kraftConfig?, exercises?: WizardExercise[], workoutName?, timerConfig?) → triggert TimerView; bei nicht-Kraft-Modi werden exercises übergeben (wenn nicht leer); Modus-Auswahl via TIMER_LABELS aus timerLabels.ts; **Step 2 Slider**: AMRAP/ForTime: `<input type="range" min=0/1 max=60>` neben +/−-Buttons; **Tabata Runden-Slider**: range 1–20 neben +/−-Buttons; **EMOM Runden-Slider**: range 1–30 neben +/−-Buttons; alle Slider mit `accentColor` der Modus-Farbe; `TimerInitConfig` Interface (tabataWork/tabataRest/tabataRounds/emomInterval/emomRounds); gespeicherte Workouts erscheinen in CustomWorkoutsPage; **onSaveOnly-Prop** (variant=adhoc): `onSaveOnly?: (config) => void` — "Nur speichern"-Button im letzten Schritt speichert Workout ohne Timer-Start; Name-Feld ist Pflichtfeld wenn `onSaveOnly` gesetzt; Button via `WizardShell.secondaryAction`
│   │   ├── WarmupTimer.tsx    # Fullscreen-Overlay (fixed inset-0, bg: --color-bg, overflow-y-auto); Presets 3/5/10 min + manuellem Input; Countdown-Ring (SVG, w-36); CountdownOverlay: 3-2-1-Go vor Timer-Start; Wake Lock; playGong + vibrate + Toast bei Ende; **Beep 10s vor Ende** (Web Audio API, kurzer 880 Hz Ton); **Übungsliste während Timer**: DEFAULT_EXERCISES-Array sichtbar, aktuell laufende Übung hervorgehoben (elapsed % TOTAL_EXERCISE_CYCLE_SEC → Index); eingebettet in WodDetail
│   │   ├── KrafttrainingView.tsx  # Satz-basierter Krafttraining-Flow; Übungsauswahl aus FreeTimerWizard-Übungsliste; pro Satz: Gewicht (kg) + Wiederholungen; Satz-Abschluss per Tap; Rest-Timer zwischen Sätzen; Session-Log am Ende; **Completion-Screen** (phase=done): zeigt "Gut gemacht!" / "Well done!" (DE/EN); `setSessionActive(phase !== 'idle')` → Swipe auch im Done-Screen gesperrt
│   │   ├── CustomWorkoutsPage.tsx  # Schlanke Liste eigener Workouts; Suche „Name oder Equipment“ (Name, config.equipment, Übungsnamen); Zeile: Name + Meta links, Aktionen ▶/✎/✕ rechts; Name nur im Bearbeiten-Wizard, kein eigener Umbenennen-Button; nutzt `useCustomWorkouts`
│   │   ├── WodHistoryList.tsx  # zeigt Exercise-Namen als kompakte Zeile (`exercises.map(e => e.name).join(" · ")`) im History-Card wenn `entry.exercises?.length > 0` (Session AR)
│   │   └── ScoreInput.tsx
│   ├── routine/
│   │   ├── RoutineItem.tsx    # farbige Left-Border + Punkt-Indikator bei linked_pillar; Tap → Pillar-Navigation; Bleistift öffnet Edit
│   │   ├── RoutineList.tsx    # inkl. Routine-Create-Modal (RoutineEditModal); Vorschläge-Label "Vorgeschlagene Routinen"; Dismiss-Button pro Vorschlags-Item (localStorage Key: dismissed_suggestions); Drag & Drop via @dnd-kit/core+sortable (sort_order Supabase-Sync via onReorder-Prop)
│   │   ├── RoutineEditModal.tsx  # Felder: Name, Beschreibung, Wochentage, Uhrzeit (type=time, time: string|null), Pillar-Selektor (4 farbige Chips + Keine); Toast nach Speichern (erster aktiver Wochentag)
│   │   ├── WaterTracker.tsx
│   │   ├── MoodCheck.tsx
│   │   ├── TodoList.tsx       # Bug-Fix Session L: leere Todo-Liste zeigte Fehler statt Empty-State; Null-Guard ergänzt; Loading-Spinner wenn todosLoading && todos.length === 0 (kein falsches "Keine Aufgaben" während initialem Fetch)
│   │   └── WeekView.tsx
│   ├── stretching/            # Alle Stretching-Komponenten
│   │   ├── GuidedSession.tsx   # (bestehend) + `defaultExerciseDuration`-Prop (überschreibt config-Default, genutzt von Yoga Flows mit flow.holdTime); Yoga-Atemhinweis (subcategory=yoga_flow); ExerciseKeyframes integriert (Bild-Crossfade pro Übung); per-exercise `duration_sec` überschreibt globales `exerciseDuration` (Fallback wenn 0); Duration-Default wenn kein `defaultExerciseDuration`: Median der `duration_sec`-Werte der Übungen (Fallback 30s); Übungsname in `text-2xl`; Next-Up-Banner via `NextExercisePreview`: letzte 10s der Exercise-Phase + gesamte Rest-Phase (wenn `pauseDuration >= 5`); **Bilateral-Fix**: jede Seite nutzt volle `exerciseDuration` (nicht mehr `Math.floor(total/2)`); Phasenlogik (switch: left→right→pause) bleibt intakt; **Musik-Button**: öffnet `carveout_music_stretching`-Link (localStorage) in neuem Tab — nur sichtbar wenn Link gesetzt
│   │   └── SessionCreator.tsx  # 3-Step Wizard (Auswählen nach muscle_group → Reihenfolge → Name); erstellt virtuelle StretchingRoutine; speichert benannte Sessions via customWorkouts.ts
│   ├── wizard/
│   │   ├── WizardShell.tsx    # Full-Screen-Wizard, `h-dvh max-h-dvh overflow-hidden`, Inhalt `min-h-0` scrollbar, Footer bleibt auf dem Phone-Viewport; Progress-Bars, Back/Next/Close, canNext-Guard; `secondaryAction` für "Nur speichern"
│   │   └── ExerciseListEditor.tsx  # Reorderable Liste (↑/↓/✕) + optionales Add-Input. `fromCatalog`: Vorschläge nur Katalog, unter der ersten Zeile. Eigener Name ist diese erste Zeile (orange, Label „Eigener Name“). Eindeutiger Treffer übernimmt den Katalognamen. Enter fügt frei nur hinzu, wenn die Vorschlagsliste leer ist.
│   ├── meditation/            # Alle Meditation-Komponenten (inkl. AdHocMeditationTimer.tsx — circular progress, gong, vibrate, wake lock, session-log, **sound-Prop** [SoundKey, default `silence`] — startet/stoppt Ambient-Sound via `useAudio().startBackground/stopBackground` synchron zu Timer-Status running/paused/done/unmount); **UnguidedTimer.tsx** (Phasen-Timer: 5 Typen breathing/box_breathing/body_scan/focus/open_awareness, 5–20 min, dreisprachig TYPE_LABELS, PHASES-Map); **GuidedPlayer.tsx** (lädt `public/audio/sessions/sessions.json`, MP3-Player mit Progress, `available`-Flag — Placeholder bis Audiodateien vorhanden); **AmbientPlayer.tsx** (10 Ambient-Sounds, Lautstärke-Slider, localStorage-Persist `meditation_ambient_sound`, trackt `ambient_sound_selected` via useAnalytics; kein `unavailable`-State — Buttons immer klickbar, Fehler stoppt nur Playback); **MeditationSession**: Musik-Button öffnet `carveout_music_meditation`-Link (localStorage) in neuem Tab — nur sichtbar wenn Link gesetzt
│   ├── shared/
│   │   ├── ExerciseKeyframes.tsx  # Bild-Crossfade-Komponente (interval-basierter Opacity-Wechsel, Props: exerciseId, frames, interval=2000ms); gibt null zurück wenn frames leer — kein Render bis Bilder vorhanden
│   │   ├── NextExercisePreview.tsx  # Opacity-Fade-Banner "Als nächstes: <Name>"; Props: name, visible, color; opacity-Transition 0.3s; rendert immer (opacity 0 wenn nicht visible/kein name)
│   │   └── WorkoutCountdown.tsx   # Wiederverwendbarer 3-2-1-Go Countdown-Overlay (SVG-Puls-Animation); Props: onComplete(); genutzt von WodDetail (Warmup-Pfad) + TimerView
│   ├── ui/
│   │   ├── Button.tsx
│   │   ├── Card.tsx
│   │   ├── Input.tsx
│   │   ├── FavoriteButton.tsx # SVG-Herz, 44×44 Touch-Target, Pillar-Farbe
│   │   ├── FilterBottomSheet.tsx # Generisches Filter-Sheet (Draft-State, CSS-Transition, Apply/Reset/Backdrop-Close)
│   │   └── FeedbackModal.tsx  # Bottom-Sheet: Bug/Idee/Lob Chips + Textarea; schreibt in feedback-Tabelle; geöffnet via SettingsPage
│   └── AdminRoute.tsx         # Role-Guard (admin/moderator)
├── hooks/
│   ├── useTodayPillars.ts     # 5 parallele Supabase-Queries (wod_history/stretching_logs/meditation_logs/routine_logs + pillar_manual_logs) → TodayPillars { workout, routine, stretching, meditation, total }; OR-Logik pro Pillar (DB-Eintrag ODER manueller Log); staleTime 5 min
│   ├── useRoutines.ts         # CRUD Routinen
│   ├── useRoutineLogs.ts      # Completion-Logs
│   ├── useDailyLog.ts         # Tages-Mood, Wasser; **auth-gated**: `enabled: !!userId`; queryKey `['daily_log', userId ?? 'anon', date]`; userId aus Store; **setMood.onSuccess** invalidiert zusätzlich `['recent_mood_wod']` → TodaysWod reagiert sofort auf Mood-Änderung
│   ├── useTodos.ts            # To-do-Liste; staleTime 0 (refetcht bei jedem Window-Focus → Cross-Device-Sync); retry: 1 (transiente Netzwerkfehler erholen sich automatisch)
│   ├── useWods.ts             # Dual-Schema via `mapRawToWod` (DE-JSON + EN-Supabase). Filter: equipmentFilter, silentMode, editorsPick, excludeEquipment, **userEquipment** (equipment_tags ⊆ userEquipment; sonst `equipment`; `normEq`: dumbbells→dumbbell, resistance bands→resistance band, rowing machine→rower, assault bike→bike; bodyweight immer allowed). minDuration, maxDuration, wodCategory (crossfit|hiit|kraft_ausdauer|kraft_wenig_zeit|krafttraining). Query `.eq('is_visible', true)`. **`forceSupabase`**: wodCategory/editorsPick immer Supabase (sonst JSON-Fallback ohne diese Felder). **Bei forceSupabase + complex filters** (Equipment/Dauer/SilentMode): voller Programm-Satz, map, `applyLocalFilters`, Pagination lokal (20) — vorher ignorierte der SQL-Pfad Equipment still. Ohne complex filters: paginierte SQL. `category`-Filter übersprungen wenn wodCategory aktiv. `pickRandomWod()` läuft über `fetchMatchingWods` (live Supabase, Limit 2000, inkl. wodCategory); JSON-Fallback nur ohne forceSupabase.
│   ├── useCustomWorkouts.ts   # TanStack Query + Supabase Dual-Write für Custom Workouts (Supabase primary, localStorage Fallback); **auth-gated**: `enabled: isSupabaseConfigured ? !!userId : true` (kein leerer Cache für unauthenticated State); queryKey enthält userId; Mutations: addWorkout / updateWorkout / deleteWorkout; dbToWorkout / workoutToDb Mapping; staleTime 5 min
│   ├── useWodHistory.ts       # localStorage + Supabase Dual-Write, personalBest; **auth-gated**: `enabled: isSupabaseConfigured ? !!userId : true`; queryKey 3-teilig `['wod_history', userScope, wodName ?? '_all']` (userScope = userId oder 'anon' oder 'local'); userId aus Store (nicht mehr via `getSession()`); onSuccess: setQueryData auf _all + wod_name Keys für sofortige Cache-Aktualisierung; **_fromLocal-Pattern**: bei lokalem Fallback wird `{ _fromLocal: true }` an Entry gehängt → `invalidateQueries` wird übersprungen; Duplikat-Guard in setQueryData (`.filter(e => e.id !== data.id)` vor Prepend); **WodHistoryEntry.exercises**: `exercises?: WizardExercise[]` — optional, aus `lib/customWorkouts`
│   ├── useHighscores.ts       # Top-10 pro WOD (Supabase oder local)
│   ├── useWeekPillars.ts      # letzte 7 Tage: 5 Supabase-Queries (wod_history, stretching_logs, meditation_logs, routine_logs, pillar_manual_logs) → Map\<dateKey, Set\<PillarId\>\>; genutzt von WeekStrip
│   ├── useStretching.ts       # Stretching-Übungen, Routinen, Logs; `useStretchingExercises` + `useStretchingRoutines`: userId in queryKey (verhindert stale-empty-Cache-Poisoning beim Auth-Race auf erstem Mount); staleTime 5 min (war: 30 min)
│   ├── useStretchingLogs.ts   # localStorage + Supabase Dual-Write für Stretching-Sessions; **auth-gated**: `enabled: !!user`; **_fromLocal-Pattern** (wie useWodHistory): lokaler Fallback markiert Entry mit `_fromLocal: true` → `invalidateQueries` übersprungen; **UUID-Validierung** vor FK-Insert (`routine_id`): Custom-Session-IDs ohne gültiges UUID-Format → routine_id auf null gesetzt (verhindert FK-Fehler); `setQueryData` statt nur `invalidateQueries` bei lokalem Fallback (sofortige Cache-Aktualisierung)
│   ├── useMeditations.ts      # Meditationen, Session-Logs; **auth-gated** in useMeditationLogs: `enabled: !!user`
│   ├── useBreathworkTechniques.ts  # Breathwork-Techniken
│   ├── useFavorites.ts        # localStorage + Supabase Dual-Write, optimistic UI; content_type: wod | stretching_routine | meditation
│   ├── useSubscription.ts     # Liest `subscription_status` + `trial_ends_at` aus `user_profiles` (authStore); gibt zurück: `status`, `isActive`, `isTrial`, `isExpired`, `trialDaysLeft`, `startCheckout(priceId)` (POST `/api/stripe/checkout` → redirect)
│   ├── useAudio.ts            # `playGong` spielt `meditation-gong.wav` (Fallback: Oszillator); `playBeep` (0,3 s) / `playLongBeep` (~1 s, 880 Hz, Block-Übergänge) / `playComplete` Web Audio API; Ambient/`startBackground` bleibt unangetastet; **`startBackground`/`stopBackground` nutzen `<audio loop>` mit MP3s** (`AMBIENT_FILE`-Map → `public/audio/ambient/*.mp3`); `SoundKey`: `bowl` `rain` `forest` `waves` `white_noise` `fire` `night` `wind` `harp` `zen_guitar` `deep_om` plus `silence`; isMuted-Check via audioStore
│   ├── useAnalytics.ts        # Wrapper um posthog.capture: track(event, props?) — Events: meditation_started, yoga_flow_started, workout_completed, ambient_sound_selected
│   └── useToast.ts            # Wrapper um toastStore: toast.success/error/info/warning/show
├── sw.ts                      # Service Worker (Workbox injectManifest; **NavigationRoute+NetworkFirst vor precacheAndRoute registriert** → kein Blank-Screen nach Cache-Clear; **StaleWhileRevalidate-Route für `/audio/ambient/*.mp3`** (cacheName `ambient-audio`, Offline-Cache); precaching + Push-Handler; gebaut zu dist/sw.js via vite-plugin-pwa)
└── public/
    ├── wods.json              # 708 WODs lokal (aus wod-tracker migriert, 7 Duplikate bereinigt, 88 einbewegungige Tabata/EMOM-Füll-WODs entfernt)
    ├── timer.worker.js        # Drift-korrigierter Web Worker
    ├── favicon.svg            # SVG C-Bogen (Pfeil entfernt seit Session P)
    ├── icon-source.svg        # Master-SVG für Icon-Generierung (C-Logo, Hintergrund #0D0D14)
    ├── icon-192.png           # PWA-Icon 192×192 (generiert via scripts/generate_icons.mjs)
    ├── icon-512.png           # PWA-Icon 512×512 (generiert via scripts/generate_icons.mjs)
    ├── apple-touch-icon.png   # Apple Touch Icon 180×180 (generiert via scripts/generate_icons.mjs)
    ├── icons.svg
    ├── manifest.json          # PWA-Manifest (name/short_name CarveOut, theme_color #0D0D14, SVG-Icon)
    ├── onboarding-slides.json  # 5 Produkttour-Slides; Felder: id/emoji/title/subtitle/pillarColor + `pillars[]` (SlidePillar: label/color/emoji — Slide 2) + `subtitleExtra` (Slides 3+4); JSON-Datei, von OnboardingSlides.tsx geladen
    ├── whats-new.json          # What's-New-Daten (version/emoji/title/text); pro Release manuell aktualisieren
    └── audio/
        ├── ambient/           # 11 MP3s: 7 CC0 (bowl/rain/forest/waves/whitenoise/fire/night) + 4 generierte Loops (wind/harp/zen_guitar/deep_om); Quelle `SOURCES.txt`
        └── sessions/
            ├── sessions.json  # 7 geführte Sessions (body_scan/breathing/focus/sleep/morning/stress_relief); title und files je de/en; available sobald beide MP3s da sind
            ├── meditation-ping.wav  # 528 Hz Sinus-Ping (1,4 s Decay), generiert via scripts/generate_ping.mjs
            └── meditation-gong.wav  # Mehrklang-Gong (5,5 s), generiert via scripts/generate_gong.mjs
```

### PWA-Konfiguration

`apps/web/index.html`:
- `<title>CarveOut</title>`
- `<link rel="manifest" href="/manifest.json" />`
- `<meta name="theme-color" content="#0D0D14" />`
- Apple-Meta-Tags: `mobile-web-app-capable (ersetzt deprecated apple-mobile-web-app-capable)`, `apple-mobile-web-app-status-bar-style` (black-translucent), `apple-mobile-web-app-title` (CarveOut)

`apps/web/public/manifest.json`:
- `name` / `short_name`: CarveOut
- `display`: standalone
- `background_color` / `theme_color`: `#0D0D14`
- Icon: `/favicon.svg` (type `image/svg+xml`, sizes `any`)

### Routing (App.tsx)

```
/                              → RootLayout (nicht-auth: LandingPage; auth: HomePage, Mein Tag inkl. Routinen)
/impressum                     → ImpressumPage (öffentlich, kein Auth nötig)
/datenschutz                   → DatenschutzPage (öffentlich, kein Auth nötig)
/session-import                → SessionImportPage (öffentlich): Vorteil des JSON-Imports, Schritte, Kurzbeispiel. Verlinkt von der Landing (`ChatSessionSection` + Footer) und vom Newsletter-Standardtext.
/login, /register              → AuthLayout (kein Auth nötig; auth: Redirect /)
/home, /routine                → Redirect /
/                                → HomePage in AppShell (Begrüssung, Pillar-Stand, Mood + Wasser, Tabs Routinen/To-Do/Woche). Workout des Tages nur im WODs-Tab.
  /onboarding
  /workout
  /workout/custom
  /workout/:wodName
  /routine
  /stretching
  /meditation
  /favorites
  /history
  /settings
  /profile                      → Navigate to="/settings" + Query (kein eigener Render)
/admin → AdminLayout (AdminRoute: role admin/moderator)
  /admin
  /admin/users
  /admin/tasks
  /admin/push
  /admin/emails
  /admin/feedback
  /admin/wods
```

Stripe Checkout: keine In-App-Success/Cancel-Pages. `useSubscription.startCheckout` sendet `success_url` = `{origin}/settings?checkout=success`. Edge-Function-Default ebenfalls `/settings?checkout=success`. `/profile` leitet Query mit. `SettingsPage` zeigt Toast + Abo-View bei `?checkout=success`. Edge Function muss nach Deploy neu ausgerollt werden, sonst gilt der Client-Body trotzdem.

### Route Guards (App.tsx)

- `LandingPublicRoute` — öffentlich; eingeloggte User werden nach `/home` redirected
- `AuthLayout` — Login/Register; eingeloggte User werden nach `/home` redirected
- `ProtectedLayout` — alle App-Routen; nicht-eingeloggte User → `/login`; nicht-ongeboardete User → `/onboarding`

### Fallback-Logik (`isSupabaseConfigured`)

`apps/web/src/lib/supabase.ts` exportiert `isSupabaseConfigured = true` (Konstante, keine Funktion). Fehlen `VITE_SUPABASE_URL` oder `VITE_SUPABASE_ANON_KEY`, wirft das Modul beim Import — die App rendert dann nicht. Die Data-Hooks haben noch `if (!isSupabaseConfigured)`-Zweige (localStorage / `wods.json`); die sind mit der Konstanten tot. Cloud-Agent-Install kann `apps/web/.env` aus `.env.example` anlegen (Platzhalter), dann startet Vite, Login/echte Daten brauchen echte Secrets.

---

## 3. Tech Stack

| Bereich | Technologie | Version |
|---|---|---|
| Framework | React | 19.2.5 |
| Bundler | Vite | 8.0.10 |
| Sprache | TypeScript | ~6.0.2 |
| Styling | Tailwind CSS | 4.2.4 (kein `tailwind.config.js`, nutzt `@theme`) |
| Routing | React Router | 7.14.2 |
| State | Zustand | 5.0.13 |
| Async State | TanStack React Query | 5.100.9 |
| Drag & Drop | @dnd-kit/core + @dnd-kit/sortable | — |
| Backend | Supabase JS | 2.105.3 |
| i18n | i18next + react-i18next | 26.0.8 / 17.0.6 |
| Monorepo | Turborepo | 2.9.9 |
| Hintergrund-Timer | Web Workers | nativ |
| Audio | Web Audio API + `<audio>` (MP3) | nativ — Gong/Beep/Complete via Web Audio API (Oszillator); Ambient-Sounds (Schale/Regen/Wald/Wellen/Rauschen/Feuer/Nacht) via MP3-Loop |
| Screen Wake Lock | Screen Wake Lock API | nativ (verhindert Display-Timeout während Timer läuft) |
| Push | Web Push API + Service Worker | nativ |
| Payments | Stripe JS + Stripe Node | Checkout Sessions + Webhooks; Customer Portal / In-App Success-Route noch offen |
| Analytics | PostHog JS | EU-Cloud (`eu.i.posthog.com`), `person_profiles: 'never'`, `persistence: 'memory'` — kein Cookie-Banner nötig |
| Linting | ESLint + TypeScript | — |
| Node.js | (CI/Server) | 20 LTS |

**WOD-Felder — zwei Schemas, Mapping in `useWods.mapRawToWod`:**
- Lokales `wods.json`: deutsch (`typ`, `kategorie`, `beschreibung`, `uebungen`, `dauer`, `schwierigkeit`, `equipment` als Komma-String).
- Live-Supabase: englisch (`type`, `category`, `description`, `exercises`, `estimated_minutes`, `difficulty`); `equipment` oft `null`, Tags in `equipment_tags` (text[]).
- Mapper liest beide; `equipment` wird immer zum Array (String-Split, Array, sonst `equipment_tags`, sonst `[]`). Ungemappte Rows crashen `WodDetail` (`equipment.length` auf `null`).

**Wod-Interface (useWods.ts) — zusätzliche Felder:**
- `wod_category?: string` — Trainings-Stil (crossfit | hiit | kraft_ausdauer | kraft_wenig_zeit | krafttraining)
- `equipment_tags?: string[]` — Tag-Array (GIN-Index, Migration 016)

---

## 4. Backend — Supabase

**Projekt:** `ipkazxttlkiufgsdyjdw`
**Region:** EU Frankfurt (`eu-central-1`)
**Auth:** Supabase Auth (Email/Password; JWT)
**Login-Links:** Redirect-URLs sind eine Einstellung im Supabase-Dashboard (Authentication → URL Configuration), kein App-Code. Site URL `https://carveout.app`, zusätzliche Redirect-URL `https://carveout.app/**`. Der Passwort-Reset schickt `redirectTo` auf `{origin}/login`.
**Datenbank:** PostgreSQL mit Row Level Security (RLS) auf allen User-Tabellen

### Tabellen

| Tabelle | Beschreibung |
|---|---|
| `user_profiles` | Nutzer-Metadaten: language, activePillars, primaryPillar, colorTheme, subscriptionStatus, **trial_ends_at** (timestamptz NULL), **role** (admin/moderator/user), **subscription_status** (trial\|active\|expired\|cancelled), **stripe_customer_id** (text NULL), **stripe_subscription_id** (text NULL), **equipment** (string[]), **equipment_by_location** (JSONB: Record\<WorkoutLocation, string[]\>), **goal** text NULL (Migration 015) |
| `routines` | Rituale eines Nutzers (Name, Beschreibung, Pillar, Uhrzeit, Wochentage, `linked_pillar` VARCHAR NULL — Migration 012) |
| `routine_logs` | Completion-Einträge pro Routine + Datum |
| `todos` | To-do-Liste pro Nutzer + Datum |
| `daily_logs` | Tageseinträge: Mood, Wasserkonsum, Notizen; wird von `TodaysWod` für mood-adaptive Erholungs-Karte ausgelesen (Query `recent_mood_wod`); **bestätigt aktiv** (Screenshot 2026-05-30: Müde/Gestresst → "Gönn dir heute Erholung" + Mobilität/Achtsamkeit-CTA) |
| `wods` | WOD-Stammdaten (bis zu 981 Einträge, statisch, read-only für Users); `is_editors_pick` bool (Migration 010); `wod_category` text CHECK (crossfit\|hiit\|kraft_ausdauer\|kraft_wenig_zeit\|krafttraining), Default crossfit (Migration 015); `is_visible` bool NOT NULL DEFAULT true — Soft-Delete (Migration 015); `equipment_tags` text[] NOT NULL DEFAULT '{}', GIN-Index (Migration 016); lokaler Fallback: `EDITORS_PICK_IDS` Set in `useWods`; Migration 021: 183 neue WODs (hiit 60, kraft_ausdauer 50, kraft_wenig_zeit 30, krafttraining 43); Migration 022: CrossFit-WODs außer Girls/Heroes auf is_visible=false; **Migration 023**: partieller Index auf `is_editors_pick = true` (Spalte existiert seit Migration 010, Index neu für schnelle Editor's-Pick-Queries) |
| `wod_history` | Workout-Logs pro Nutzer (WOD, Score, Datum, Notizen); **Migration 029**: `exercises` JSONB NOT NULL DEFAULT '[]' — Übungsliste der Session. Kraft schreibt sie mit (Sätze, Reps, Gewicht, optionaler Hinweis, Supersatz). Die History-Karte zeigt daraus `5×5 Kniebeuge · Supersatz …`, nicht nur den Titel. |
| `stretching_exercises` | 65 Übungen (dreisprachig, bilateral_support, category, `subcategory` VARCHAR NULL — Migration 011; Yoga-Tagging via keyword-basiertem UPDATE — Migration 019) |
| `stretching_routines` | 18 Routinen mit exercise_ids; `subcategory` VARCHAR NULL (Migration 011, Yoga-Seed) |
| `stretching_logs` | Completion-Logs pro Nutzer |
| `meditations` | 20 Einträge (name/description/instructions als JSONB, category, duration_min, difficulty, background_sound) |
| `breathwork_techniques` | 8 Techniken (inhale_sec, hold_in_sec, exhale_sec, hold_out_sec, cycles) |
| `meditation_logs` | Session-Logs pro Nutzer |
| `push_subscriptions` | Web Push Subscription JSON pro User; Migration `034_push_subscriptions.sql` (früher ohne Nummer, in der Live-DB schon angewendet, nicht erneut ausführen) |
| `push_preferences` | Reminder-Einstellungen (morning/evening/wod/inactivity + Zeiten); Migration `030_push_preferences.sql`, RLS mit USING und WITH CHECK |
| `favorites` | Favoriten pro Nutzer: `content_type` (wod \| stretching_routine \| meditation), `content_id` (string); DDL als Kommentar in `useFavorites.ts` |
| `feedback` | User-Feedback: `category` (bug \| idee \| lob), `message` text; RLS: User kann nur eigene Einträge einfügen + lesen (Migration 014); DB-Webhook auf INSERT → `notify-feedback` Edge Function (Migration 020) |
| `custom_workouts` | Custom Workouts pro Nutzer: `id` UUID PK, `user_id` UUID FK, `name` text, `mode` text, `config` JSONB (minutes/rest/tabata/emom-Parameter, `blocks`, `directStart`, `home`: `workout` | `stretching` | `meditation`), `exercises` JSONB, `with_warmup` bool, `created_at`/`updated_at` timestamptz; RLS: User verwaltet nur eigene Einträge; GIN-Index auf user_id (Migration 026) |
| `pillar_manual_logs` | Manuelle Pillar-Completions: `user_id` UUID FK, `pillar` text, `date` date, `source` text ('manual'); RLS: User verwaltet nur eigene Einträge; Upsert-Schutz (Migration 027) |

DDL + RLS für `wods` und `wod_history`: `supabase/seed-wods.sql`

**Migration 029** (`supabase/migrations/029_wod_history_exercises.sql`): `ALTER TABLE wod_history ADD COLUMN IF NOT EXISTS exercises JSONB NOT NULL DEFAULT '[]'`

### TypeScript-Typen (packages/types)

```typescript
type PillarId = 'workout' | 'routine' | 'stretching' | 'meditation'
type Language = 'en' | 'de' | 'es'
type SubscriptionStatus = 'trial' | 'active' | 'expired' | 'cancelled'
type UserRole = 'admin' | 'moderator' | 'user'

// packages/types — DbProfile (authStore)
interface DbProfile {
  id: string
  display_name: string | null
  language: Language
  primary_pillar: PillarId | null
  active_pillars: PillarId[]
  equipment: string[]
  equipment_by_location: Record<WorkoutLocation, string[]> | null
  goal: string | null
  substitution_enabled: boolean
  role: UserRole | null
  subscription_status: SubscriptionStatus | null
  trial_ends_at: string | null
  stripe_customer_id: string | null
  stripe_subscription_id: string | null
  created_at: string
  updated_at: string
}

type WorkoutLocation = 'home' | 'gym' | 'bodyweight' | 'outdoor'
```

---

## 5. Equipment-Kategorien (WOD-Klassifikation)

| Kategorie | Farbe | Keywords |
|---|---|---|
| Barbell | `#E8642A` Orange | — |
| Bodyweight | `#7BC67E` Grün | — |
| Dumbbell | `#4A90D9` Blau | — |
| Kettlebell | `#F5A623` Gelb | — |
| Gymnastic | `#9B7FD4` Lila | — |
| **Laufen** | `#06b6d4` Cyan | run, meter, 400m, 800m, mile, 1km, lauf + Aufwärm-Routine |
| **Sandbag** | — | sandbag |
| **Gewichtsweste** | — | weighted vest, weight vest, gewichtsweste |

### Location-basierte Equipment-Presets (`DEFAULT_EQUIPMENT_BY_LOCATION`)

| Location | Standard-Equipment |
|---|---|
| **Home** | Dumbbells, Kettlebell, Pull-up Bar, Resistance Bands |
| **Gym** | Barbell, Dumbbells, Pull-up Bar, Rings, Rower, Bike, Kettlebell |
| **Bodyweight** | nur Körpergewicht |
| **Outdoor** | Bodyweight, Pull-up Bar, Laufen |

Ohne gewählte Kachel zeigt die Liste alle sichtbaren Workouts. Eine Kachel filtert auf Workouts, die an diesem Ort machbar sind; dasselbe Workout kann auf mehreren Kacheln liegen (Körpergewicht liegt auf allen, die es erlauben). „oder“ im Ablauf braucht nur eine der Optionen. Das Profil-Equipment aus den Einstellungen filtert die Liste nicht mehr. `equipment_by_location` bleibt in den Settings gespeichert, steuert die Kacheln aber nicht.

---

## 6. Timer-Konfiguration

| Modus | Konfigurierbare Parameter |
|---|---|
| **AMRAP** | Gesamtzeit (frei wählbar) |
| **ForTime** | Optionaler Zeit-Cap |
| **EMOM** | Intervall-Dauer + Anzahl Runden. Im Wizard ist die Rundenzahl ein Vielfaches der Übungen (4 Übungen → 12 Runden als Default, gespeicherte Vielfache bleiben). Ein EMOM aus dem Session-Import spielt `rounds` genau so ab und rundet nicht auf einen Durchgang. |
| **Tabata** | Work-Zeit / Pause-Zeit / Anzahl Runden |

Alle Modi nutzen den drift-korrigierten `timer.worker.js` im Hintergrund.

**Teile:** Im letzten Wizard-Schritt, über dem Warm-up, lassen sich weitere Teile anfügen, verschieben und entfernen: Kraft, Pause, EMOM, AMRAP, For Time, Tabata. Die Reihenfolge ist frei. Ab zwei Arbeitsteilen läuft `BlockSession` sie nacheinander, analog zum Warm-up. Zwischen zwei Arbeitsteilen liegt eine Pause (die eingefügte Pause, sonst 60 Sekunden). Nach Ablauf der Pause startet der nächste Teil **nicht** von selbst: „Weiter mit {nächster Teil}“ muss bestätigt werden (auch nach Warm-up). Der Gate zeigt die Übungsübersicht des kommenden Teils **während Pause und Bestätigung** (`blockPreviewLines`: Name + Sätze/Reps/Zeit bzw. Flow-Sekunden, optional Scheme/Summary; Kraft-Supersätze mit Label „Supersatz“) — gilt für JSON-Import und manuellen Multi-Block-Wizard gleich. „Weiter“ ist schon in der Pause tippbar; deshalb darf die Liste nicht erst auf „Bereit?“ warten. „Überspringen“ lässt den nächsten Arbeitsteil aus und schreibt keinen Verlauf. Jeder gelaufene Teil schreibt einen eigenen `wod_history`-Eintrag (`Name · EMOM`). Ein einzelnes Teil bleibt der bisherige Timer. Die Kette liegt in `custom_workouts.config.blocks`. Ein zusätzlicher Kraft-Teil hat eigene Sätze, Reps und Gewicht (`KraftExerciseEditor`), nicht fest 3×8. Der erste Kraft-Teil bleibt im Übungs-Schritt.

**Hinweis und Supersatz:** Jede Übung kann optional `note` tragen (Ausführung, Tempo, Form). Im Kraft-Timer steht der Hinweis unter dem Namen, im Metcon-Timer unter der Angabe und im Info-Sheet. Ein Supersatz sind mindestens zwei aufeinanderfolgende Übungen mit derselben `supersetId`. Pro Runde je ein Satz direkt hintereinander, Pause erst danach (`restBetweenSets`). Die Sätze gelten für den ganzen Supersatz, die Reps bleiben pro Übung. „Supersatz mit der nächsten“ verbindet, „Supersatz lösen“ trennt.

**Session-Import:** „Session einfügen“ im WODs-Tab neben „+ Neues Workout“ und im Timer-Tab. Derselbe Dialog, derselbe Parser (`parseSessionImport`). Die leere Ansicht erklärt den Vorteil und verlinkt `/session-import`. Nach gültigem JSON ist die Übersicht editierbar (`ImportSessionEditor`): Name, Teil-Reihenfolge, Teil hinzufügen/löschen (Chips: Warm-up/Kraft/Metcon/Mobilität/Ablauf/Pause/Atem/Meditation), Übungen hinzufügen/löschen/umsortieren (`ExerciseListEditor` / `KraftExerciseEditor` / Flow-Liste), Zeiten, Hinweise, Last, bei Atem die vier Phasen und die Zyklen, bei der Sitzmeditation Minuten und Klang. „JSON anpassen“ ersetzt diese Änderungen. Text oder JSON-Datei. Die Struktur und das Beispiel für einen Chatbot stehen in `docs/SESSION_IMPORT.md`. Der Text wird zu `WorkoutBlock[]` und läuft in `BlockSession`. Neu ist der Teil `flow`: Übungen mit Sekunden, Hinweis und optional `sides: 2` (zweite Runde „andere Seite“). `role: warmup` schreibt keinen Verlauf; der Übergang zum nächsten Teil braucht wie bei jedem anderen Arbeitsteil die Bestätigung („Weiter mit …“). `role: mobility` hakt Mobilität ab und schreibt `stretching_logs`. `role: flow` schreibt einen Workout-Verlauf. `kind: breath` spielt `BreathworkSession` (vier Phasen, Zyklen, Hinweis). Box Breathing ist `4-4-4-4`, kein eigenes Kind. `kind: meditation` spielt `AdHocMeditationTimer` (Minuten, `SoundKey`, Hinweis). Beide starten in der Kette von selbst, schreiben `meditation_logs` (`breathwork` bzw. `custom_timer`), haken Achtsamkeit ab und gehen ohne Fertig-Screen weiter. Sie sind Arbeitsteile: ohne gesetzte Pause kommt die 60-Sekunden-Frage. Der Wizard zum Anfügen von Teilen bleibt bei Kraft, Pause, EMOM, AMRAP, For Time und Tabata. Warm-up, Mobilität und Ablauf haben Pause und „Übung überspringen“. Die Kraft-Satzpause lässt sich anhalten und die Übung überspringen. For Time hat Pause neben Done. `weight` nimmt Kilogramm (`100`, `"22.5 kg"`), einen kurzen Last-Text (`"2x 20-22.5 kg"`, `"Bodyweight"`) und weiter `leicht`, `mittel`, `schwer`. Freie Namen sind erlaubt. Ohne Katalogtreffer zeigt die Vorschau eine Warnung, der Start bleibt frei. Fehler in der Struktur blockieren den Start. „Auch sichern“ legt die Liste in `custom_workouts` mit `directStart` und `config.home` (`sessionHome`). Nur Atem und Sitzmeditation: `meditation`, Eigene Sessions auf der Meditationsseite (Sitz im Tab Meditieren, Atem im Tab Breathwork, beides wenn die Kette beides hat), Start über `BlockSession`. Nur Mobilität (`flow` mit `role: mobility`, Warm-up zählt nicht): `stretching`, dieselbe Liste unter Stretching → Eigene Sessions. Ein Kraft-, Metcon- oder Ablauf-Teil hält die ganze Kette bei `workout` (Meine Workouts). Fehlt `home` bei älteren Zeilen, entscheidet `savedSessionHome` aus den Teilen. Der erneute Start überspringt den Wizard. Meditation- und Mobilitäts-Ketten erscheinen nicht in Meine Workouts und nicht als Custom-Workout in `WodDetail`. Nach dem Sichern erscheint ein Toast mit dem Ort. Der Speichern-Haken ist in der Übersicht hervorgehoben. Gespeicherte Ketten auf Meditation/Stretching lassen sich mit „← Zurück“ verlassen; der Fertig-Screen führt zum jeweiligen Pillar. War die Import-Session gesichert, führt Abbruch („← Zurück“) zur passenden Liste statt zurück in das Import-Sheet. Toast sitzt während aktiver Session höher (ohne Header-Offset). Der Stift zum Bearbeiten fehlt bei diesen Einträgen. Ist der erste Arbeitsteil Atem oder Sitzmeditation, bleibt der gespeicherte Modus `fortime` und die Übungsliste leer. Die Kette selbst liegt in `config.blocks`. Ein importiertes EMOM übergibt `rounds` unverändert an den Timer (`emomRounds` im Worker). Drei Runden bleiben drei Intervalle, auch bei vier Übungen. Eine Kraft-Übung ist gültig mit `reps` oder `seconds` oder beidem. `reps` ist nicht nötig, wenn `seconds` gesetzt ist. Der Kraft-Timer zeigt die Haltezeit und zählt sie herunter, ohne `undefined` und ohne die Standard-8 Wiederholungen.

**CountdownOverlay:** `TimerView` und `WarmupTimer` zeigen vor Timer-Start eine 3-2-1-Go-Einblendung (SVG-Puls-Animation). Die Zählung läuft im selben Worker-Takt; Wake Lock ist während des Countdowns bereits aktiv.

**Screen Wake Lock:** Solange eine Session läuft, aktivieren die Timer die Screen Wake Lock API (`navigator.wakeLock.request('screen')` über `useWakeLock`), damit das Display nicht ausgeht. Der Lock bleibt bei Pause und im Countdown an und wird neu geholt, wenn die App wieder in den Vordergrund kommt. `BlockSession` hält ihn für die ganze Kette, auch in der Zwischenpause zwischen zwei Teilen. Einzeln halten ihn `TimerView`, `KraftTimerView`, `FlowTimerView`, `WarmupTimer`, `GuidedSession`, `MeditationSession`, `CustomTimer`, `AdHocMeditationTimer` und `BreathworkSession`. Freigabe erst, wenn die Session fertig ist oder die Ansicht verschwindet. Geräte ohne Wake-Lock-Support werden still ignoriert.

**Kacheln nach der Session:** Jeder Log für Meditation, Breathwork, den eigenen Timer und den Standard-Timer ohne Führung (`UnguidedTimer`, `useMeditationLogs.addLog`) sowie jede Mobilität (`useStretchingLogs.addLog`, inklusive `role: mobility` in der Kette) schreibt `carveout_pillar_done` und lädt `today_pillars` sowie `week_pillars` neu. Danach werden heutige Routinen mit passendem `linked_pillar` abgehakt, und erst dann lädt die Routine-Liste neu. `completed_at` ist das lokale Datum (`todayKey`), passend zur Kachel auf Mein Tag.

**Töne und Überspringen:** Warm-up, Mobilität und Ablauf piepen in den letzten 3 Sekunden und kurz beim Wechsel; am Teil-Ende spielt `FlowTimerView` einen längeren Piep (`playLongBeep`, ~1 s), keinen Gong. Die Pause zwischen zwei Teilen piept in den letzten 3 Sekunden; wenn die Pause abgelaufen ist und auf Bestätigung wartet, spielt `BlockSession` einmal `playLongBeep` (nicht den Meditations-Gong), damit Ambient-Musik weiter hörbar bleibt. Kraft spielt am Ende einen Ton. EMOM, AMRAP, Tabata und For Time mit Zeit-Cap piepen in den letzten 3 Sekunden der Phase. „Übung überspringen“ liegt in `SessionChromeBar` rechts unten (gleiche Höhe wie Config links): im Ablauf, in der Mobilität, bei Kraft, For Time und AMRAP, und bei EMOM und Tabata springt es ins nächste Intervall. Pause/Skip-Rest und Satz-fertig bleiben die Hauptaktionen; Überspringen und Config sind bewusst zurückgenommen.

**Gong am Session-Ende:** `playGong()` spielt `public/audio/sessions/meditation-gong.wav` (Mehrklang-Gong, generiert via `scripts/generate_gong.mjs`); Fallback ist der alte Oszillator. In Multi-Block-Sessions nur nach Meditation (`AdHocMeditationTimer`) und Atemtechnik (`BreathworkSession`). Ausserdem: `GuidedSession.finishSession()`, `MeditationSession`, `CustomTimer`, `UnguidedTimer` und `GuidedPlayer` (Audio-`ended`).

**Zurück zur Config:** Während `BlockSession` (JSON-Import und Multi-Block-Wizard) liegt „← Zurück zur Config“ klein unten links (`SessionChromeBar`). Tippen fragt `Übung abbrechen?` (nicht bei Pause/Überspringen, nicht auf dem Fertig-Screen, kein Warnen beim App-Wechsel). Bestätigung öffnet die vorherige Config mit erhaltenem Draft: Import → `SessionImportSheet` mit `initialDraft`; Wizard → `FreeTimerWizard` auf dem Teile-Schritt.

**Soft Portrait:** Solange `sessionStore.isSessionActive`, ruft `usePreferPortrait` best-effort `screen.orientation.lock('portrait')` auf und gibt bei Ablehnung still nach. Liegt das Gerät quer, zeigt `PortraitHint` in `AppShell` einen schließbaren Hinweis (DE/EN). Kein erzwungenes Lock, kein Landscape-Umbruch der Timer-Layouts.

**Beep vor Ende:** `TimerView` (ForTime/AMRAP) und `WarmupTimer` spielen bei `timeLeft === 10` einen kurzen Warnton (880 Hz, Web Audio API). Kein Beep bei EMOM/Tabata (dort regelt der Intervall-Wechsel die Orientierung). Mute-Toggle (`audioStore.isMuted`) unterbindet auch den Beep.

**Vibration:** `TimerView`, `GuidedSession`, `MeditationSession`, `CustomTimer`, `WarmupTimer` rufen `navigator.vibrate()` auf — Intervall: `[200,100,200]`, Ende: `[500,100,500]`. Geräte ohne Vibration-Support werden per Feature-Detection still ignoriert.

**Mute-Toggle:** `useAudioStore` (persist: `audio-mute`) hält `isMuted`-State. `useAudio.ts` prüft `isMuted` in allen `play*`-Funktionen und `startBackground` — bei `isMuted: true` kein Audio-Output. Mute-Button im Mobile-Header (`AppShell.tsx`) neben dem Favoriten-Button.

---

## 7. Desktop Layout

Ab dem `lg`-Breakpoint (≥ 1024 px):
- `Sidebar.tsx` (240 px breit) ersetzt die `BottomNav`
- `BottomNav` wird ausgeblendet (`hidden lg:hidden`)
- AppShell passt den Content-Bereich entsprechend an

Inhaltsbreite: `.page-frame` (`width: 100%`, `min-width: 0`, `max-width: 100%`) auf der Shell und den Pillar-Seiten. Die Spalte folgt der verfügbaren Breite. Ein fixes `max-w-lg` (32rem) wurde zum Mindestmaß des Flex-Items und hat im Hochformat die Zeilenaktionen abgeschnitten; im Querformat blieb die Liste schmal.

---

## 8. Admin-Bereich

Zugangsbedingung: `user_profiles.role IN ('admin', 'moderator')`, geprüft von `AdminRoute.tsx`, erst nachdem das Profil geladen ist. `onAuthStateChange` fragt das Profil erst nach dem Callback ab, damit ein Refresh nicht am Auth-Lock hängen bleibt. Die Login-Seite bleibt sichtbar, während die Session lädt, und der Login wartet nicht auf das Profil. Ein Refresh zeichnet sofort mit der gespeicherten Anmeldung. Der Browser-Lock wird nicht verwendet. REST-Abfragen nehmen das gespeicherte Access-Token, damit Profil, Equipment und Favoriten nicht leer wirken. Kommt `getSession()` später an, werden Profil und Favoriten nachgeladen. Eine leere Favoriten-Antwort überschreibt den lokalen Stand nicht. Auth-Antworten cached der Service Worker nicht.

| Route | Seite |
|---|---|
| `/admin` | AdminDashboardPage — Übersicht, KPIs |
| `/admin/users` | AdminUsersPage — Nutzerverwaltung |
| `/admin/tasks` | AdminTasksPage — Manuelle Aufgaben + Markdown-Export |
| `/admin/push` | AdminPlaceholderPage — Server-Side Push (offen) |
| `/admin/emails` | AdminPlaceholderPage — E-Mail-Verwaltung (offen) |
| `/admin/feedback` | AdminPlaceholderPage — Feedback-Übersicht (offen) |
| `/admin/wods` | AdminWodsPage — Supabase-Tabelle + is_editors_pick Toggle pro WOD |

Layout: `AdminLayout.tsx` mit eigenem Navigations-Wrapper.

---

## 9. Push Notifications (Client-Side)

Implementiert in `lib/push.ts`:
- Service Worker (`src/sw.ts`, via vite-plugin-pwa zu `dist/sw.js` gebaut) registriert + verwaltet; Workbox precaching (6 Einträge) + NetworkFirst (Supabase) + StaleWhileRevalidate (lokale JSON-Dateien)
- `subscribeToPush()` — erzeugt Web Push Subscription, persistiert in `push_subscriptions`; SW-Registrierung + pushManager.subscribe je in eigenem try/catch → return false statt throw (kein unhandled rejection)
- `unsubscribeFromPush()` — entfernt Subscription aus DB und Browser
- Settings-UI mit Toggles pro Reminder-Typ (morning / evening / wod / inactivity) inkl. Zeitauswahl
- `pushError: string | null` State in `SettingsPage` — zeigt Fehlermeldung wenn `subscribeToPush()` false zurückgibt (z.B. Permission denied); Toggle-Buttons mit `type="button"` + `cursor: pointer`; handleTogglePush + handleSavePushPrefs je try/catch/finally — setPushLoading(false) / setSavingPush(false) garantiert in finally; handleSavePushPrefs early-return wenn !pushEnabled
- Preferences gespeichert in `push_preferences` (Supabase)
- VAPID Public Key via `VITE_VAPID_PUBLIC_KEY` (GitHub Secret, im CI-Build-Env seit Session Y)

Server-Side Broadcast (Admin → alle User) ist noch offen (siehe Roadmap).

---

## 10. Infrastruktur

### Server

| Eigenschaft | Wert |
|---|---|
| Anbieter | Hetzner Cloud |
| IP | `178.105.63.185` |
| OS | Ubuntu 24.04 LTS |
| Webserver | Nginx |
| SSL | Let's Encrypt (Certbot) |
| Domain | `carveout.app`, `www.carveout.app` |
| Webroot | `/var/www/carveout/` |

**Nginx-Konfiguration:**
- SPA-Routing: `try_files $uri $uri/ /index.html`
- Asset-Caching: 1 Jahr für `*.js`, `*.css`, `*.woff2`, Bilder
- Gzip-Kompression aktiviert

**Firewall (UFW):** SSH, HTTP (80), HTTPS (443)

### CI/CD (.github/workflows/deploy.yml)

Trigger: `push` auf `main`

```
1. Checkout
2. Node.js 20 setup (npm cache)
3. npm ci (root)
4. cd apps/web && npm run build
   Build-Env (Secrets): VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_POSTHOG_KEY, VITE_POSTHOG_HOST,
   VITE_STRIPE_PUBLISHABLE_KEY, VITE_STRIPE_PRICE_MONTHLY_CHF, VITE_STRIPE_PRICE_ANNUAL_CHF,
   VITE_STRIPE_PRICE_MONTHLY_EUR, VITE_STRIPE_PRICE_ANNUAL_EUR, VITE_VAPID_PUBLIC_KEY
5. rsync dist/ → Server:/var/www/carveout/
   (via DEPLOY_SSH_KEY + DEPLOY_HOST Secrets)
6. nginx -s reload (via SSH)
```

Kein Container, kein Docker — direktes rsync des Vite-Build-Outputs.

### MCP / Entwicklungs-Tools (Stand Mai 2026)

| Tool | Status | Verwendung |
|---|---|---|
| **Supabase MCP** | ✅ Verfügbar | Tabellenliste + Schema-Queries direkt aus Claude Code (Anon-Key in `apps/web/.env` eingetragen) |
| **Playwright / Puppeteer MCP** | ✅ Verfügbar | Screenshots via Python Playwright + System-Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`); Chromium-Download via npm schlägt wegen SSL-Zertifikat fehl — System-Chrome als Workaround (`PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`) |

---

## 11. Internationalisierung (packages/i18n)

Sprachen: `en`, `de`, `es`
Init: `initI18n(language: Language)` — konfiguriert i18next mit den passenden Ressourcen.

Namespace-Schlüssel: `app`, `nav`, `pillars`, `onboarding`, `common`

Stretching-Übungen sind vollständig dreisprachig (name/description/instructions als JSONB).
WODs (708 lokal / live 905 total, 287 sichtbar) aktuell nur Deutsch — Übersetzungen EN/ES offen (siehe Roadmap).

---

## 12. Roadmap-Status

### Abgeschlossen

| Phase | Inhalt |
|---|---|
| **Phase 0** | Turborepo-Scaffold, packages/types, packages/i18n, packages/ui (Stub), CI/CD-Pipeline, Server-Setup-Skript |
| **Phase 1** | Supabase-Client, Zustand Auth-Store, Login/Register/Onboarding-Pages, AppShell + BottomNav, Button/Card/Input-Components, Route Guards |
| **Phase 2** | Routine-Pillar (RoutinePage, hooks: useRoutines/useRoutineLogs/useDailyLog/useTodos, Komponenten: RoutineList/WaterTracker/MoodCheck/TodoList/WeekView) |
| **Phase 3** | Workout-Pillar (WorkoutPage, 796 WODs lokal / 798 Supabase, drift-korrigierter Web Worker Timer mit AMRAP/ForTime/EMOM/Tabata-Konfiguration, alle WOD-Komponenten, Supabase-DDL für wods + wod_history, Equipment-Kategorien Laufen/Sandbag/Gewichtsweste, Location-basierter Equipment-Filter mit `DEFAULT_EQUIPMENT_BY_LOCATION`, Screen Wake Lock während Timer-Lauf) |
| **Phase 4** | Stretching-Pillar — 65 dreisprachige Übungen, 18 Routinen, Guided Session mit Progress-Ring + Timer, bilateral support, History + Supabase-Sync |
| **Phase 5** | Meditation-Pillar — 20 geführte Meditationen (7 Kategorien), 8 Breathwork-Techniken, Custom Presets, Web Audio API (Gong, Klangschale, Regen, Wellen), Custom Timer |
| **Desktop Layout** | Sidebar (240px) ab lg-Breakpoint, BottomNav wird ausgeblendet |
| **Admin-Bereich** | /admin/* mit AdminRoute (role-guard), AdminLayout, Dashboard, Users, Manual Tasks + Markdown-Export |
| **Push Notifications (Client)** | Service Worker, subscribeToPush/unsubscribeFromPush, Settings-Toggles pro Reminder-Typ |
| **Phase 7-9 Cleanup** | Zeit-Filter (`minDuration`/`maxDuration` in `useWods`), Substitution-Toggle (SettingsPage + WodDetail-Gate, localStorage), Silent Mode / Parent Mode (`is_jumping`-Flag auf WOD-Ebene, Keyword-Sweep 251 WODs, SettingsPage-Toggle + WodList-Filter), Stretching & Yoga Rebranding (i18n DE/EN/ES), Hybrid-Labels für WOD-Typen (`wodTypeLabels.ts`, WodCard + WodList + TimerView sprachabhängig), BottomNav i18n, LogoIcon SVG (C-Bogen + Pfeil, Sidebar + favicon.svg — Pfeil entfernt in Session P) |
| **Wake Lock (Stretching + Meditation)** | Screen Wake Lock in `GuidedSession`, `MeditationSession`, `CustomTimer` — selbes Pattern wie `TimerView` |
| **Gong am Session-Ende** | `playGong()` nutzt `meditation-gong.wav`; `GuidedSession`, `MeditationSession`, `CustomTimer`, `AdHocMeditationTimer`, `UnguidedTimer`, `BreathworkSession`, `GuidedPlayer` spielen Gong am Ende |
| **Routine-Create Modal** | Custom Routine direkt aus `RoutineList` erstellen via `RoutineEditModal`, optimistic Insert in `useRoutines` + `useTodos`; `useRoutines` (update + delete) und `useTodos` (complete) vollständig optimistic (onMutate/onError rollback/onSettled) |
| **Favoriten-System** | `useFavorites` (localStorage + Supabase Dual-Write), `FavoriteButton`, `FavoritesPage` (/favorites), drei Sektionen (Workouts / Stretch & Yoga / Meditationen), AppShell-Header-Badge + Sidebar-Eintrag |
| **PWA-Manifest** | `manifest.json` (standalone, theme `#0D0D14`, SVG-Icon), `index.html` Title + Apple-Meta-Tags |
| **Session D: Polish** | Duration-Filter-Chips in `WodList` (Alle/≤15/≤20/≤30 min) + `StretchingPage` (Alle/≤5/≤10/≤20 min); WOD-Suche sessionStorage-persistent (Key: `wod_search`); Push-Fehlerbehandlung (`pushError` State in `SettingsPage`); Optimistic Updates: `useRoutines` (update+delete) + `useTodos` (complete); 7 Duplikat-WODs aus lokalem JSON bereinigt (796 lokal / 798 Supabase) |
| **Session E: Polish II** | `audioStore` (Zustand persist: `isMuted`/`toggleMute`), Mute-Button im Mobile-Header (`AppShell`); Vibration-Feedback in `TimerView`/`GuidedSession`/`MeditationSession`/`CustomTimer`; `RoutineEditModal` Uhrzeit-Feld (`time: string\|null`); `FavoriteButton` in `WodDetail`; `MeditationPage` `duration_min > 0` Guard; `FavoriteButton` fix: Sichtbarkeit + Tag-Overflow-Schutz auf Cards |
| **Session F** | **Editor's Pick** (`is_editors_pick` auf `wods`, Migration 010, lokaler Fallback via `EDITORS_PICK_IDS`; `AdminWodsPage` mit Toggle); **Random-WOD-Picker** (Würfel-Button in `WodList`, `pickRandomWod()` mit allen aktiven Filtern, Toast); **FilterBottomSheet** (`components/ui/FilterBottomSheet.tsx`; Draft-State, Apply/Reset/Backdrop-Close; ersetzt Chip-Reihen in `WodList`/`StretchingPage`/`MeditationPage`; `WodList`: Typ/Kategorie/Schwierigkeit/Editor's Pick/Dauer Von-Bis/Equipment Exclude); **Yoga-Subcategory** (`subcategory` auf `stretching_exercises`+`stretching_routines`, Migration 011, `StretchingPage` filtert via `r.goal === filter \|\| r.subcategory === filter`); **Routine linked_pillar** (Migration 012, `RoutineEditModal` Pillar-Selektor, `RoutineItem` farbige Left-Border + Pillar-Navigation); **Workbox sw.ts** (`src/sw.ts` via `vite-plugin-pwa injectManifest`; precaching + NetworkFirst/StaleWhileRevalidate; `public/sw.js` gelöscht); **Toast-System** (`toastStore` + `useToast.ts`, kein Package); **Ad-hoc Timer-Log** (`TimerView.adHocLog`-Prop); **Freie Meditation** (`AdHocMeditationTimer`, `view=free_meditation` in `MeditationPage`) |
| **Session G** | **Dashboard-Familie** — Route `/` zeigt `HomePage` (kein Redirect mehr auf `/workout`); `TodayPillarTracker` (4 Chips Done/Open via `useTodayPillars`); `AdaptiveSuggestion` (Empfehlungskarte nach Tageszeit, `adaptiveSuggestion.ts`); `TodaysWod` (deterministisch aus Editor's-Pick-Pool via `pickByDate`); `WeekStats` (Session-Counts Workout/Stretching/Meditation letzte 7 Tage); `RecentActivity` (letzte 3 WOD-Einträge, relatives Datum); BottomNav + Sidebar: Home-Item als erstes Item; Sidebar `isActive`-Fix für `/` |
| **Session H** | **Rebrand + UX-Polish** — Home-Nav-Item umbenennen (de: Mein Tag / en: My Day / es: Mi Día); Routine-Pillar umbenannt zu Ritual/Rituale (i18n, RoutinePage-Titel, RoutineEditModal, RoutineList-Vorschläge-Label) — **rückgängig gemacht in Session W**: Label zurück zu Routine/Routinen; **Swipe-Navigation** in `AppShell` (TouchEvent 50px-Threshold, 30px vertikale Drift-Grenze, `active_pillars`-aware Route-Reihenfolge); **Dismiss-Funktion** für Vorschlags-Items in `RoutineList` (localStorage Key: `dismissed_suggestions`); **MoodCheck** von `RoutinePage` → `HomePage` (zwischen `TodayPillarTracker` und `AdaptiveSuggestion`); **WaterTracker** aus `RoutinePage` entfernt (UI only, DB unberührt) |
| **Session I** | **Nav-Reihenfolge** — `BottomNav` + `Sidebar` + `AppShell MAIN_ROUTES`: neue Reihenfolge Mein Tag · Routine · Workout · Stretching · Meditation; **Settings aus BottomNav entfernt** (jetzt nur noch im Mobile-Header als Icon); **Mobile-Header-Redesign** (52px, bg: `--color-bg-card` + border; Links: CarveOut-Logo + Name; Rechts: Vorname (max-[360px]:hidden) · Mute · Favoriten · Settings-Link); **TodayPillarTracker** — Header-Label geändert zu "Aktueller Stand von heute · N von 4" (de/en/es); Chip-Reihenfolge: Routine · Workout · Stretching · Meditation |
| **Session G2** | **Wizard-Framework + Custom Workouts** — `lib/customWorkouts.ts` (CustomWorkout + CustomSession Typen, localStorage CRUD); `wizard/WizardShell` (generischer 3-Step Full-Screen Wizard, Progress-Bars, canNext-Guard); `wizard/ExerciseListEditor` (reorderable Liste mit ↑/↓/✕ + Add-Input); **FreeTimerWizard** (3-Step: Modus → Übungen → Konfiguration/Name, speichert benannte Workouts, triggert TimerView); **SessionCreator** (3-Step: Auswählen → Reihenfolge → Name, erstellt virtuelle StretchingRoutine); **WarmupTimer** (Bottom-Sheet, Presets 3/5/10 min + manuell, Countdown-Ring, Wake Lock, Gong + Vibrate + Toast); `WorkoutPage` "Eigene Workouts"-Sektion; `StretchingPage` "Eigene Sessions"-Sektion; `WodDetail` Warmup-Timer-Button |
| **Session J** | **Bugfixes + neue Features** — Bug MoodCheck: localStorage-Cache + useEffect-Sync für async Supabase-Daten; **Drag & Drop RoutineList** (`@dnd-kit/core` + `@dnd-kit/sortable`, `sort_order` Supabase-Sync); Bug SessionCreator Step 0: Loading/Empty-State; **FreeTimerWizard** Schrittgröße 1 min (1–120 min), neuer `variant='adhoc'` (4. Schritt: Warmup-Frage); **Timer-Tab idle-Zustand** ("Timer konfigurieren"-Button öffnet Ad-hoc-Wizard); **ProfilePage** (`/profile`: Name + Sprache bearbeiten, Passwort-Reset via E-Mail, Abo-Placeholder, Abmelden); **FeedbackModal** (`components/ui/FeedbackModal.tsx`: Bug/Idee/Lob Chips + Textarea, schreibt in `feedback`-Tabelle); SettingsPage Feedback-Button; AppShell Vorname als Link zu `/profile`; **Migration 013**: `user_profiles` RLS defensive Re-Apply + `handle_new_user()`-Trigger; **Migration 014**: `feedback`-Tabelle mit RLS |
| **Session K** | **WOD-Katalog-Onboarding** — **Migration 015**: `wods.wod_category` (crossfit/hiit/kraft_ausdauer/kraft_wenig_zeit [ursprünglich kraft_auf_zeit, via Migration 017 umbenannt], Default crossfit) + `wods.is_visible` (Soft-Delete bool) + `user_profiles.goal` text; **Migration 016**: `wods.equipment_tags` text[] GIN-Index; **`timerLabels.ts`** (`lib/`): zentrale Quelle für Timer-Modus-Labels (TimerMode, TimerLabel, TIMER_LABELS, TIMER_MODE_LIST, WOD_TYPE_TO_MODE); `FreeTimerWizard` nutzt TIMER_LABELS statt altes MODES-Array; `WodDetail` nutzt `WOD_TYPE_TO_MODE`; **WorkoutPage** Kategorie-Chips (Alle/CrossFit/HIIT/Kraft-Ausdauer/Kraft - Wenig Zeit) + Tab-Label "WODs" → "Workouts"; **`WodList`** empfängt `wodCategory`-Prop; **`useWods`** `wodCategory`-Filter + Supabase-Query mit `is_visible=true`; **Onboarding-Overhaul**: 4 Schritte (Sprache/Ziel/Equipment/Pillars), 6 Ziel-Optionen, 14 Equipment-Optionen, Pillars multi-select, speichert `goal`; **`scripts/tag-wod-equipment.ts`**: One-time-Script zur Befüllung von `equipment_tags`; **`supabase/functions/notify-feedback`**: Deno Edge Function — DB-Webhook auf `feedback`-INSERT → Resend API E-Mail-Benachrichtigung |
| **Session L** | **Krafttraining-Modus** — `KrafttrainingView` (Satz-basierter Flow: Übungsauswahl, Gewicht/Rep-Tracking pro Satz, Rest-Timer, Session-Log); neues Kategorie-Chip "Krafttraining" in `WorkoutPage` + `wodCategory`-Filter in `useWods`; `wod_category` CHECK-Constraint erweitert um `krafttraining`; **Migration 017**: kraft_auf_zeit → kraft_wenig_zeit (ALTER TABLE DROP/ADD CONSTRAINT + UPDATE); **CountdownOverlay** in `TimerView` + `WarmupTimer` (3-2-1-Go SVG-Animation vor Timer-Start, Wake Lock bereits aktiv); **TodoList-Bug-Fix** (Null-Guard: leere Liste zeigte Fehler statt Empty-State) |
| **Session M** | **Pillar-Tabs immer sichtbar** — `BottomNav` + `Sidebar`: alle 5 Tabs sichtbar, inaktive Pillars gedimmt + Alert-Modal beim Antippen; **Toggle "Inaktive Bereiche ausblenden"** in `SettingsPage` (localStorage `hide_inactive_pillars`, CustomEvent `hide_inactive_changed`); aktive Pillars aus `user_profiles.active_pillars` — in Session Z in Settings editierbar gemacht; **userEquipment-Filter** — `useWods.WodFilters` + `userEquipment`-Prop in `WodList`/`WorkoutPage`; Toggle-Button "Equipment-Filter aktiv / aus" (`showAllEquipment`-State); **goal-aware Suggestion** — `getSuggestedPillar(goal?)` mit Tiebreaker-Logik; `AdaptiveSuggestion` zeigt dreisprachige Ziel-Hinweis-Zeile (`GOAL_HINT`/`GOAL_PILLAR`); **Yoga-Tagging** — Migration 019: keyword-basiertes UPDATE auf `stretching_exercises.subcategory='yoga'`; **Migration 020**: DB-Webhook auf `feedback`-INSERT verknüpft mit `notify-feedback` Edge Function |
| **Session N** | **WOD-Katalog-Erweiterung + Filter-Fixes** — Migration 021: 183 neue WODs (hiit 60, kraft_ausdauer 50, kraft_wenig_zeit 30, krafttraining 43; equipment_tags: bodyweight/dumbbell/kettlebell/barbell); Migration 022: CrossFit-WODs außer Girls (20) + Heroes (88) auf is_visible=false; **Equipment-Filter-Fix** in useWods: Normalisierung lowercase + Mapping dumbbells→dumbbell, bodyweight immer erlaubt; **Timer-Exercise-Anzeige**: FreeTimerWizard.onStart erhält 5. Parameter exercises?: WizardExercise[]; TimerView zeigt Übungsliste unterhalb Timer-Controls; WorkoutPage.timerConfig erweitert um exercises |
| **Session O** | **Loading-Fix + AdaptiveSuggestion + Editor's Pick + Ambient Sounds** — **AdaptiveSuggestion Loading-Guard**: `adaptiveSuggestion.ts` Hinweis + `AdaptiveSuggestion.tsx` rendert null solange `profile` null (Supabase-Delay beim ersten Render); **TodaysWod `pickByDate`**: deterministischer Index (dayOfYear % pool.length), Fallback auf `EDITORS_PICK_IDS` wenn DB-Pool leer; **Migration 023**: partieller Index auf `wods.is_editors_pick = true` (Spalte seit Migration 010, Index neu); **Ambient Sounds Slot**: `public/audio/ambient/` als manueller Ablageort für Meditation-Ambient-Dateien |
| **Session P** | **Meditation Sub-Tabs + Yoga Flows + ExerciseKeyframes** — **Logo-Fix**: Pfeil aus `LogoIcon.tsx` + `favicon.svg` entfernt, nur C-Bogen bleibt; **Meditation Ungeführt/Geführt**: `MeditationPage` hat Sub-Tabs im Meditieren-Tab; **UnguidedTimer**: Phasen-Timer (5 Typen: breathing/box_breathing/body_scan/focus/open_awareness, 5–20 min, dreisprachig); **GuidedPlayer**: lädt `sessions.json`, MP3-Player-Struktur mit `available`-Flag (7 Placeholder-Sessions); `public/audio/sessions/sessions.json` angelegt; **ExerciseKeyframes**: Shared-Komponente Bild-Crossfade, gibt null zurück bis Bilder vorhanden; **GuidedSession**: `defaultExerciseDuration`-Prop + Yoga-Atemhinweis + ExerciseKeyframes integriert; **Yoga Flows** in `StretchingPage`: 5 clientseitige virtuelle Flows (Morgen/Hüft/Rücken/Power/Schlaf), Exercises per Name-Hint aus DB gelöst, Filter `yoga_flow` zeigt Flow-Cards statt Routine-Liste |
| **Session Q** | **PostHog Analytics + PWA-Icons + Meditation-Ping** — **PostHog EU**: Init in `main.tsx` (`person_profiles: 'never'`, `persistence: 'memory'` — kein Cookie-Banner); **`useAnalytics.ts`**: schlanker Hook (`track(event, props?)`); Events: `meditation_started` (UnguidedTimer + GuidedPlayer), `yoga_flow_started` (GuidedSession), `workout_completed` (WodDetail), `ambient_sound_selected` (AmbientPlayer); **AmbientPlayer.tsx**: 10 Ambient-Sounds, Lautstärke-Slider, localStorage-Persist; **PWA-Icons neu generiert**: `icon-192.png` / `icon-512.png` / `apple-touch-icon.png` aus `icon-source.svg` via `scripts/generate_icons.mjs` (@resvg/resvg-js); **meditation-ping.wav**: 528 Hz Sinus (1,4 s Decay) via `scripts/generate_ping.mjs`; `.env.example` ergänzt um `VITE_POSTHOG_KEY` / `VITE_POSTHOG_HOST` |
| **Session R** | **Marketing Landing Page** — `LandingPage.tsx` (`pages/`) mit 8 Sektionen (LandingNav, Hero, PersonaSection, PillarSection, HowItWorks, ResultsTimeline, PricingSection, CtaSection, LandingFooter); inline `useLang` (localStorage + Browser-Fallback, Default DE); DE/EN-Toggle; Fade-in on scroll via IntersectionObserver; PricingSection mit disabled CTAs + Tooltip; **Route `/`** öffentlich via `LandingPublicRoute` (auth → Redirect `/home`); **HomePage verschoben auf `/home`**; alle internen Redirects (`AuthLayout`, `ProtectedLayout`, `AppShell`, `BottomNav`, `Sidebar`) aktualisiert |
| **Session T** | **Timer-Restart-Bug-Fix** — `TimerView` Reset-useEffect prüft zusätzlich `isComplete` (Guard: kein Reset nach Timer-Ende); **Equipment-Filter-Fix** — `useWods.mapRawToWod` ergänzt `.filter(Boolean)` beim `equipment`-Splitting; **Category-Chips Wrap** — `WorkoutPage` Chip-Reihe: `overflow-x-auto` → `flex flex-wrap`; **AmbientPlayer** — `unavailable`-State + `disabled`-Logik entfernt (Buttons immer klickbar, Fehler stoppt nur Playback); **Ritual Auto-Check** — `RoutinePage` hört auf `carveout:workout-completed` CustomEvent + auto-completed Todos deren Text `/workout\|training\|sport/i` matcht; **WodDetail** — feuert `carveout:workout-completed` CustomEvent bei Timer-Ende (`onComplete`-Callback); **GuidedSession per-exercise duration** — `duration_sec`-Feld pro Übung überschreibt globales `exerciseDuration` (Props-Default bleibt als Fallback); **GuidedSession Next-Up-Banner** — zeigt nächste Übung wenn `phase === 'exercise' && timeLeft <= 10` |
| **Session U** | **Equipment-Filter-Normalisierung** — `normEq()`-Funktion in `useWods` zentralisiert + erweitert (resistance bands→resistance band, rowing machine→rower, assault bike→bike); `equipmentFilter` nutzt jetzt ebenfalls `normEq` + bodyweight immer erlaubt; **GuidedSession Duration-Default** — kein `defaultExerciseDuration` → Median der `duration_sec`-Werte der Übungen (Fallback 30s); Übungsname auf `text-2xl`; **`NextExercisePreview.tsx`** — neue Shared-Komponente (opacity-Fade, Props: name/visible/color, rendert immer mit opacity 0 wenn inaktiv); **GuidedSession Next-Up via `NextExercisePreview`** — zeigt auch während gesamter Rest-Phase (wenn `pauseDuration >= 5`); **TimerView EMOM/Tabata Übungsrotation** — aktueller Übungsname + `NextExercisePreview` (EMOM letzte 10s; Tabata Work letzte 10s / Tabata Rest gesamte Phase) |
| **Session V** | **Legal Pages** — `ImpressumPage.tsx` + `DatenschutzPage.tsx` (je DE/EN, inline `useLang`, nutzen LandingNav + LandingFooter); öffentliche Routen `/impressum` + `/datenschutz` in `App.tsx` (kein Auth nötig) |
| **Session W** | **Ritual → Routine Rename** — Routine-Pillar-Label durchgängig zurück zu "Routine/Routinen" (rückgängig machen der Session-H-Umbenennung in Ritual/Rituale); betrifft: `BottomNav` (de: Routinen, en: Routines, es: Rutinas), `Sidebar`, `RoutinePage`-Titel, `RoutineList`-Vorschläge-Label, `TodayPillarTracker`-Chip, `OnboardingPage`-Pillar-Label, `PillarSection`-Karte, `Hero`-Erwähnung; i18n-Keys aktualisiert |
| **Session X** | **Stripe-Integration** — `useSubscription.ts` (Hook: status/isActive/isTrial/isExpired/trialDaysLeft/startCheckout); `PricingSection` CTAs live (Stripe-Checkout-Links); `ProfilePage` Abo-Sektion via `useSubscription` (Plan-Badge, Trial-Countdown, Upgrade-CTA); `CheckoutSuccessPage` + `CheckoutCancelPage` (öffentliche Routen `/checkout/success` + `/checkout/cancel`); `user_profiles` erweitert um `trial_ends_at`, `stripe_customer_id`, `stripe_subscription_id`; `DbProfile` + `SubscriptionStatus`-Typ aktualisiert; Stripe JS + Stripe Node im Tech-Stack |
| **Session Y** | **Onboarding Pillar-Removal** — Pillar-Auswahl-Schritt aus Onboarding entfernt; `TOTAL_STEPS` 4→3; alle 4 Pillars immer aktiv (`primary_pillar: 'workout'`, `active_pillars: ALL_PILLARS`); **TimerView autoStart** — wenn `initialMode` gesetzt: Config-UI + Modus-Selektor ausgeblendet, Countdown startet direkt beim Mount (useEffect on []); **Push VAPID-Key** — `VITE_VAPID_PUBLIC_KEY` als GitHub Secret in CI-Build-Env eingetragen (deploy.yml) |
| **Session Z** | **Settings-Umbau** — `SettingsPage` strukturiert in Submenüs (Allgemein, Pillar-Toggle, Benachrichtigungen, Weitere, Abo); **Pillar-Toggle** — `active_pillars` + `primary_pillar` in Settings editierbar; Primary-Pillar-Hinweis in Pillar-Toggle-Sektion; Abo-Status zusätzlich in Settings (parallel zu ProfilePage); **BottomNav + Sidebar Cleanup** — Pillar-Sichtbarkeit reagiert auf `active_pillars_changed` CustomEvent (zusätzlich zu `hide_inactive_changed`); aktive Pillars kommen aus `user_profiles.active_pillars` |
| **Session AA** | **ProfilePage entfernt + Settings-Polish** — Route `/profile` → `Navigate to="/settings" replace`; Passwort-Reset + E-Mail-Anzeige aus `ProfilePage` in `SettingsPage` (Allgemein-Submenu) integriert; `SaveButton` in SettingsPage als Outline-Button (transparent bg, border accent); `AppShell` Mobile-Header: Vorname-Link zeigt auf `/settings` statt `/profile`; **WodList FilterBottomSheet**: "Kuratiert / Editor's Pick"-Filter-Sektion entfernt (interner `editorsPick`-State entfernt — Filter nur noch per `editorsPickProp` von außen); **WodCard**: zeigt `⭐` wenn `is_editors_pick = true` |
| **Session AC** | **sessionStore** — neuer `sessionStore.ts` (Zustand, kein persist): `isSessionActive: boolean`; `setSessionActive(v)`; genutzt von `TimerView`, `KraftTimerView` für Swipe-Sperre während Timer + Completion-Screen |
| **Session AD** | **WarmupTimer Beep + TimerView Beep** — `WarmupTimer` und `TimerView` (ForTime/AMRAP) spielen bei `timeLeft === 10` kurzen Warnton (880 Hz, Web Audio API); EMOM/Tabata kein Beep (Intervall-Wechsel übernimmt Orientierung); Beep respektiert `audioStore.isMuted`; **Filter-Persistenz** in `WodList`: Filter-State (Typ/Kategorie/Schwierigkeit/Dauer/Equipment) wird in sessionStorage (Key: `wod_filters`) persistiert — Filter bleiben beim Seitenwechsel erhalten |
| **Session AE** | **CustomWorkoutsPage + AdaptiveSuggestion + TodayPillarTracker-Buttons** — `CustomWorkoutsPage.tsx` in `components/workout/`: Liste gespeicherter Custom Workouts; Start-Button → FreeTimerWizard (variant=adhoc, vorausgefüllt); Löschen mit Bestätigungs-Prompt; leerer State mit CTA; als neuer Tab "Eigene" in `WorkoutPage` eingebunden; **TodayPillarTracker**: Chip-Tap navigiert direkt zur Pillar-Route (useNavigate); **AdaptiveSuggestion** kein funktionaler Change (Loading-Guard bereits seit Session O aktiv) |
| **Sessions AF–AG** | **useWodHistory Cache-Fix + Push-Robustheit** — onSuccess setzt setQueryData für _all + wod_name-Keys (sofortige UI-Aktualisierung ohne Page-Refresh); INSERT-Payload user_id aus getSession(); subscribeToPush: SW-Registrierung + pushManager.subscribe je try/catch → return false statt throw; handleTogglePush + handleSavePushPrefs: try/catch/finally, Loading-States garantiert in finally; index.html: apple-mobile-web-app-capable → mobile-web-app-capable |
| **Session AH** | **Push-Settings-Fixes** — `SettingsPage`: Permission-denied Check beim Mount → `pushError` sofort gesetzt wenn `Notification.permission === 'denied'` (kein unnötiger Subscription-Versuch); Push-Präferenzen laden via `maybeSingle()` statt `single()` (kein 406-Fehler wenn noch keine Zeile in push_preferences vorhanden) |
| **Session AI** | **Custom Workouts Supabase-Migration** — neue Tabelle `custom_workouts` (Migration 026: UUID PK, user_id FK, name, mode, config JSONB, exercises JSONB, with_warmup, RLS); `lib/customWorkouts.ts`: Funktionen in `loadLocalWorkouts` / `saveLocalWorkout` / `deleteLocalWorkout` umbenannt (localStorage bleibt Fallback); neuer Hook `useCustomWorkouts.ts` (TanStack Query, Supabase primary, localStorage Fallback, Mutations: addWorkout/updateWorkout/deleteWorkout); `CustomWorkoutsPage` nutzt Hook statt direktem localStorage, Loading-State ergänzt |
| **Session AJ** | **Auth-Race-Fixes + Stretching-Robustheit** — `useCustomWorkouts`: auth-gated (`enabled: !!userId`), queryKey userId-abhängig (verhindert leeren Cache vor Auth); `WarmupTimer`: Fullscreen-Overlay statt Bottom-Sheet (fixed inset-0, bg: --color-bg, overflow-y-auto); `GuidedSession`: Progress-Ring + Timer nutzen immer `exerciseDuration` (kein per-exercise `duration_sec` mehr für Timing — nur als Fallback-Default); `useWodHistory`: `_fromLocal`-Pattern eingeführt (invalidateQueries nur bei DB-Erfolg, Duplikat-Guard in setQueryData) |
| **Session AK** | **6 Bug-Fixes** — (1) `WarmupTimer`: Übungsliste während Timer sichtbar, aktuell laufende Übung hervorgehoben (elapsed % TOTAL_EXERCISE_CYCLE_SEC); (2) `WorkoutPage`: Tab-Sperre während Warmup, `handleAdhocStart` setzt Tab explizit auf 'timer'; (3) `useStretching`: userId in queryKey + staleTime 30min→5min (Auth-Race-Fix); (4) `useStretchingLogs`: _fromLocal-Pattern, UUID-Validierung für routine_id, setQueryData bei lokalem Fallback; (5) `useWodHistory` Duplikat-Guard verfeinert; (6) `FreeTimerWizard` Step 2: Slider 1–60 min (range input, accentColor per Modus) neben +/−-Buttons für AMRAP/ForTime |
| **Session AL–AM** | **Well-Done-Screen + Bilateral-Fix + Long-Press + Hook-Guards** — (A1) `TodayPillarTracker`: Long-Press 500ms → Bottom-Sheet Context-Menu "Heute erledigt ✓"; schreibt in `pillar_manual_logs` via Upsert; `longFiredRef` verhindert Navigate nach Long-Press; Backdrop `onClick` entfernt → Overlay klickbar; (A2) `sessionStore` vereinfacht zu `isSessionActive: boolean` + `setSessionActive(v)`; `KraftTimerView` + `TimerView` setzen `setSessionActive(phase !== 'idle')` / `setSessionActive(!isComplete)` → Swipe auch im Done-Screen gesperrt; (A3) `WodDetail`: `setShowScore(true)` aus `onComplete` entfernt — Completion-Screen von TimerView selbst gehandelt; (A4) `FreeTimerWizard`: Tabata-Runden-Slider (1–20) + EMOM-Runden-Slider (1–30); `TimerInitConfig` Interface; (A5) Hook-Guards: `useDailyLog` `enabled: !!userId` + queryKey 3-teilig; `useWodHistory` queryKey 3-teilig + `enabled`-Guard + userId aus Store; `useMeditationLogs` + `useStretchingLogs`: `enabled: !!user`; (A6) `TimerView` + `KraftTimerView`: Completion-Screen "Gut gemacht!" DE (via `onShowHistory` + eigener isComplete-Screen); (A7) `GuidedSession` Bilateral-Fix: volle `exerciseDuration` pro Seite; `useTodayPillars`: 5. Query auf `pillar_manual_logs` + OR-Logik; Migration 027: `pillar_manual_logs`; `WorkoutPage`: `onShowHistory={() => setTab('history')}` |
| **Session AL** | **Todo-Robustheit** — `useTodos`: staleTime 5min→0 (Window-Focus-Refetch für Cross-Device-Sync) + retry false→1 (transiente Netzwerkfehler erholen sich automatisch); `RoutinePage`: TodoList via `display:none` statt konditionellem Unmount → activeList-State bleibt beim Tab-Wechsel erhalten; `todosLoading` an TodoList weitergereicht — Loading-Spinner wenn `todosLoading && todos.length === 0` (verhindert falsches "Keine Aufgaben" während initialem Fetch) |
| **Session AN** | **Pillar-Rename + WeekStrip + HistoryPage** — (1) Nav-Labels: Stretching→Mobilität/Mobility/Movilidad, Meditation→Achtsamkeit/Mindfulness/Atención in `BottomNav`, `Sidebar`, `TodayPillarTracker`, `SettingsPage`, `AdminDashboardPage`; DB-IDs `stretching` + `meditation` unverändert; (2) **WeekStrip** (`components/home/WeekStrip.tsx`): 7-Tage-Aktivitäts-Widget, farbige Dots pro Pillar + Tag, Link zu `/history`; **`useWeekPillars`** Hook (5 Queries: wod_history + stretching_logs + meditation_logs + routine_logs + pillar_manual_logs); auf `HomePage` eingebaut, ersetzt `WeekStats` + `RecentActivity`; (3) **HistoryPage** (`pages/HistoryPage.tsx`): kombinierter Verlauf Workout/Mobilität/Achtsamkeit, Pillar-Filter, chronologisch; Route `/history` in `App.tsx` ergänzt |
| **Session AO** | **OnboardingSlides + WhatsNewBanner + Mood-adaptive TodaysWod + showMotivation-Toggle** — (1) **OnboardingSlides** (`components/home/OnboardingSlides.tsx`): Fullscreen Produkttour (z-50), 5 Slides aus `public/onboarding-slides.json`; guard `carveout_tour_done` localStorage; montiert in `HomePage`; dreisprachig (Weiter/Überspringen/Los geht's!); (2) **WhatsNewBanner** (`components/home/WhatsNewBanner.tsx`): dismissible Banner oben auf `HomePage`; lädt `public/whats-new.json` (version/emoji/title/text); per-version localStorage Key `carveout_whats_new_dismissed_v<version>`; (3) **TodaysWod Mood-Adaptation**: liest letztes Mood aus `daily_logs` (Query `recent_mood_wod`, auth-gated); Müde/Gestresst → Erholungs-Karte (→ /stretching + /meditation); Super → Push-Hard-Badge auf normalem WOD; (4) **showMotivation-Toggle** in `SettingsPage` Training-Submenu (localStorage Key: `carveout_show_motivation`, default on); `HomePage` rendert `AdaptiveSuggestion` nur wenn Toggle aktiv |
| **Session AP** | **SW NavigationRoute-Fix + OnboardingSlides-Update + AdaptiveSuggestion-Umbau + useDailyLog Mood-Invalidierung + HomePage WeekStrip-Reihenfolge** — (1) **sw.ts NavigationRoute**: `NavigationRoute` + `NetworkFirst` (cacheName: 'pages', timeout 3s) vor `precacheAndRoute` registriert → kein Blank-Screen nach Cache-Clear; (2) **OnboardingSlides erweitertes Interface**: `pillars?: SlidePillar[]` (label/color/emoji) für farbige Pillar-Chips (Slide 2) + `subtitleExtra?: string` für prominente zweite Zeile (Slides 3+4); `subtitle` auf `text-base` angehoben; `onboarding-slides.json` entsprechend überarbeitet; (3) **AdaptiveSuggestion Umbau**: nutzt `useTodayPillars` → übergibt `completedPillars` an `getSuggestedPillar()`; wenn `pillar === null` → "Alle Einheiten für heute erledigt 🎉"-Card (dreisprachig); kein separater profile-null Loading-Guard mehr; (4) **useDailyLog `setMood.onSuccess`**: invalidiert zusätzlich `['recent_mood_wod']` → TodaysWod reagiert sofort auf Mood-Änderung; (5) **HomePage**: `showMotivation` als `useState(() => ...)` (robuster als direkter localStorage-Aufruf); WeekStrip ans Ende verschoben (Reihenfolge: AdaptiveSuggestion → TodayPillarTracker → MoodCheck → TodaysWod → WeekStrip) |
| **Session AQ** | **WorkoutCountdown + Musik-Links + FreeTimerWizard SaveOnly + WodDetail Warmup-History + useWods Filter-Fix** — (1) **WorkoutCountdown.tsx** (neue shared-Komponente): wiederverwendbarer 3-2-1-Go Countdown-Overlay (SVG-Puls-Animation), Props: `onComplete()`; genutzt von WodDetail (Warmup-Pfad) + TimerView; (2) **Musik-Links in Settings**: neues Training-Submenu-Subsection "Musik-Links" mit 3 Text-Inputs (localStorage Keys: `carveout_music_workout`, `carveout_music_stretching`, `carveout_music_meditation`); Musik-Button in `GuidedSession` (Stretching) + `MeditationSession` öffnet gespeicherten Link in neuem Tab; (3) **FreeTimerWizard `onSaveOnly`**: neuer optionaler Prop — "Nur speichern"-Button im letzten Schritt über `WizardShell.secondaryAction`; speichert Custom Workout ohne Timer-Start; Name ist Pflichtfeld wenn `onSaveOnly` gesetzt; (4) **WodDetail adHocLog via Warmup**: nach WarmupTimer-Ende → WorkoutCountdown → TimerView mit `adHocLog`-Prop → History-Eintrag für Warmup-initiierte Sessions; (5) **useWods `applyLocalFilters`**: `wodCategory`-Filter für lokales JSON (wods.json) explizit übersprungen — lokales JSON hat keine `wod_category`-Felder; `WizardShell`: `secondaryAction`-Prop ergänzt |
| **Session AQ-followup** | **Custom Workout Flow Bugfixes** — (1) **Stale-Ref-Fix (`WorkoutPage`)**: neuer `timerKey`-State (Counter); `TimerView` bekommt `key={timerKey}` → erzwungenes Remount bei jedem neuen Timer-Start (verhindert Stale-State/Refs von vorherigem Lauf); `timerKey` wird in `handleWizardStart`, `handleAdhocStart` und `handleStartSaved` inkrementiert; (2) **Exercises für gespeicherte Workouts**: `handleStartSaved` übergibt `exercises: w.mode !== 'krafttraining' ? w.exercises : undefined` an `timerConfig` — Übungsliste aus Custom Workout war bisher leer beim Start über `CustomWorkoutsPage`; (3) **Warmup für gespeicherte Workouts**: `handleStartSaved` ruft `setShowWarmupTimer(true)` — gespeicherte Workouts starten jetzt konsistent mit Warmup-Flow (wie Wizard-Start über `handleWizardStart`) |
| **Session AR** | **exercises in wod_history** — (1) **Migration 029** (`029_wod_history_exercises.sql`): `ALTER TABLE wod_history ADD COLUMN IF NOT EXISTS exercises JSONB NOT NULL DEFAULT '[]'`; (2) **`WodHistoryEntry` Interface**: neues optionales Feld `exercises?: WizardExercise[]` (importiert aus `lib/customWorkouts`); (3) **`TimerView`**: übergibt `exercises` an `addEntry.mutate()` wenn `exercises.length > 0` — Übungsliste wird mit History-Eintrag gespeichert; (4) **`WodHistoryList`**: zeigt Exercise-Namen als kompakte Punkt-separierte Zeile unter Score/Notes im History-Card |
| **Session AR-followup** | **WodDetail adHocLog Fix** — `startedViaWarmup`-State entfernt; `adHocLog` und `workoutName` werden bedingungslos an `TimerView` übergeben → jeder WOD-Timer-Start (direkt oder via Warmup) erzeugt einen `wod_history`-Eintrag mit dem WOD-Namen; debug `console.log` in `TimerView` entfernt |
| **Session AS-followup** | **WodDetail Custom-Workout-Ansicht** — `WodDetail` unterstützt jetzt einen `!wod`-Zweig: wenn die Route-Param `/workout/:wodName` keinem DB-/JSON-WOD entspricht, fragt `WodDetail` via `useCustomWorkouts` nach einem passenden Custom Workout (`name === wodName`); findet sie eines → rendert Custom-Workout-Ansicht (Name, Modus-Badge, Übungsliste); Start-Button startet `TimerView` direkt mit den gespeicherten `exercises` aus dem Custom Workout; `adHocLog` + `workoutName` werden wie im Standard-Pfad bedingungslos übergeben → `wod_history`-Eintrag wird erzeugt; `exercises` werden an `addEntry.mutate()` übergeben (Augmentierung des History-Eintrags mit Übungsliste) |
| **Session AU** | **WOD-Bibliothek-Bereinigung** — `apps/web/public/wods.json`: 88 von 796 einbewegungigen Tabata/EMOM-Füll-WODs entfernt (Freitext-Feld `uebungen` enthielt nur eine Übung, z. B. „Tabata Air Squat" / „EMOM Back Squat"); 708 WODs verbleiben lokal; benannte CrossFit-Benchmarks (Grace, Karen, Isabel, Death by Pull-ups etc.) sowie echte Mehr-Übungs-Einträge (Alt: X / Y, mehrere Übungen per „/"/„+") bewusst nicht entfernt; kein Schema-/Hook-/Komponenten-Change (Commit `16d9dc5`); **`scripts/cleanup-single-exercise-workouts.sql`**: ab Session BG dasselbe Zeitfenster wie die App (genau eine Übung, `created_at` vor 2026-09-29 05:00 UTC). Die App löscht die eigenen Zeilen beim Laden. Ein-Übungs-Workout-**Erstellung** bleibt erlaubt |
| **Session AT** | **Ambient-Sounds MP3-Migration + Freie-Meditation-Fixes** — **AdHocMeditationTimer Sound-Auswahl**: `sound`-Prop (SoundKey, default `silence`); `MeditationPage` SOUND_OPTIONS (8 Chips: Kein/Schale/Regen/Wald/Wellen/Rauschen/Feuer/Nacht) im Free-Meditation-Widget; useEffect startet/stoppt `audio.startBackground()`/`stopBackground()` synchron zu Timer-Status (running/paused/done/unmount); **FreieMeditation-Card-Fix**: Card war fälschlich nur innerhalb `medSubTab==='guided'` gerendert (Default-Sub-Tab ist `unguided` → Card erschien nie); jetzt eigener Block direkt im `meditate`-Tab, unabhängig von Sub-Tab; **Ambient Sounds auf MP3 umgestellt**: `useAudio.startBackground/stopBackground` nutzen `<audio loop>` mit 7 CC0-MP3-Dateien (`AMBIENT_FILE`-Map → `public/audio/ambient/*.mp3`: bowl/rain/forest/waves/whitenoise/fire/night) statt generierter Web-Audio-Buffer; `playGong`/`playBeep`/`playComplete` bleiben Web Audio API; `SoundKey` erweitert um `fire` | `night`; `sw.ts` StaleWhileRevalidate-Route für `/audio/ambient/*.mp3` (Offline-Cache); **Programm-Filter-Fix (`useWods`)**: `forceSupabase`-Flag erzwingt Supabase-Query wenn `wodCategory`/`editorsPick` gesetzt ist, auch bei aktiven complex filters (vorher fiel Query dann auf lokales JSON zurück, wo `wodCategory` ignoriert wird); alter `category`-Filter wird übersprungen wenn `wodCategory` aktiv ist. **Stand Sep 2026:** Code-Pfad existiert, die MP3-Dateien liegen nicht im Repo (`public/audio/` enthält nur `sessions/sessions.json`, alle Guided-Sessions `available: false`). |
| **Session AV** | **Spec-Abgleich + WOD-Mapping + Equipment-Filter auf Programm-Pfad** — Spec/CLAUDE an den Code angeglichen (`isSupabaseConfigured` Konstante, Dual-Schema WODs, Checkout-Routen, Zahlen). `mapRawToWod` mappt deutsches JSON und englische Supabase-Rows; `equipment` nie null. `useWods`: bei `forceSupabase` + Equipment/Dauer/SilentMode wird der volle Programm-Satz geholt, gemappt, dann `applyLocalFilters` (vorher ignorierte der SQL-Pfad Equipment still). `WodCard`: FavoriteButton nicht mehr in `<button>`. |
| **Session AW** | **Stripe-Return, Würfel live, Sidebar, Equipment-Toggle** — Checkout `success_url` → `/settings?checkout=success` (Client + Edge-Default); `/profile` leitet Query mit; Settings zeigt Toast + Abo-View. `pickRandomWod` über live Supabase. Sidebar/BottomNav Achtsamkeit 🧘; Sidebar-Footer ohne nested `<a>`. `showAllEquipment` blendet Location-Selektion visuell und filterseitig aus. |
| **Session AX** | **WOD Detail: Übungen lesbar + Session-Anpassung** — `splitWodExercises` macht Katalog-Blobs zur nummerierten Liste. „Temporär anpassen“ ändert Dauer und Übungen nur für die Session; die Dauer ist der Timer (ForTime-Cap, AMRAP-Minuten, EMOM-Runden, Tabata-Runden). „Bei eigenen speichern“ → `custom_workouts` als `{name} (angepasst)`, Equipment im `config`. `CustomWorkoutsPage`: schlanke Zeile, Aktionen rechts, Name nur im Bearbeiten-Wizard, Suche über Name/Equipment/Übungen. Katalog-DB/`wods.json` unverändert. Sichtbarkeit: 287 `is_visible=true`. |
| **Session AY** | **Übungs-Katalog + Equipment-Suche** — `exerciseCatalog.ts` kanonisiert die 708 WODs (Aliase inkl. Kurzhantel/Klimmzug). `ExerciseListEditor fromCatalog` in `FreeTimerWizard` und `WodDetail`: Hinzufügen nur bei Katalog-Treffer. Suche in `WodList`: Equipment-Pflicht plus Anzahl Beliebig/1/2/3/Mehr. Körpergewicht zählt nicht, ein Paar ist ein Typ. Ort-Kacheln aus, sobald Equipment in der Suche steht. Client-Filter auf dem sichtbaren Supabase-Satz, damit Aliase nicht an `ilike(name)` hängen. |
| **Session AZ** | **Equipment im Filter-Sheet** — Anzahl (Beliebig/1/2/3/Mehr) liegt im `FilterBottomSheet`. Die Suche ist ein Feld für das ganze Workout (Name, Übung, Equipment). Ort-Kacheln bleiben über der Liste, überlappen sich und lesen den sichtbaren Supabase-Satz. Programm-Beschreibungen ohne `exercises` werden beim Lesen in Übungszeilen und Equipment zerlegt. |
| **Session BB** | **Runden- und Rep-Zähler im Timer** — Bei For Time und AMRAP liegt unter der Uhr „Runde fertig“ plus Reps +/−. Steht im Ablauf „N Runden“, gibt es bis 12 abhakbare Kreise (10 Rounds Grind). Eine fertige Runde setzt die Reps auf 0 und springt zur ersten Übung. AMRAP speichert den Score als `Runden` bzw. `4+12`, For Time bleibt die Zeit und die Zählung steht in den Notizen. Während der Session sind App-Header und Bottom-Nav ausgeblendet, die aktuelle Übung steht gross. Pfeile daneben schalten bei For Time und AMRAP zur vorherigen oder nächsten Übung, „Runde fertig“ setzt auf die erste. Die Liste darunter bleibt kleiner, aber lesbar. Der laufende Screen füllt die Höhe und verteilt den freien Platz zwischen Übung, Uhr, Zähler und Liste. Ist der Inhalt höher als der Screen, schrumpfen die Abstände und die Liste scrollt. Ein `i` in der Zeile öffnet ein Sheet (Name, Angabe, Equipment). Kurztext und Frames folgen. |
| **Session BA** | **Formate, Sätze, Ein-Übungs-Workouts** — `presentCatalogWorkout` liest den ganzen Katalog (auch `is_visible=false`). Reps wie `3/1/3/1` hängen an der passenden Übung. `4×8 / 4×10` und „je Übung“ werden Kraft mit Sätzen und starten im Kraft-Timer. CrossFit ausser Girl/Hero wandert in HIIT (ohne Last), Kraft - Wenig Zeit (Last, bis 15 Min) oder Kraft-Ausdauer (Last, länger). Programm-Workouts mit nur einer Übung fallen aus der Liste. Benannte CrossFit-Workouts mit einer Übung (Karen, KB Grace, Grace Home) bleiben. Home Gym bleibt als Kategorie-Label. |
| **Session BJ** | **Abbildung Mann/Frau** — Onboarding fragte das bisher nicht (nur Sprache, Ziel, Equipment). Neu: letzter Onboarding-Schritt und Einstellungen → Profil, „Abbildung in den Übungen“. `poseFigure` speichert `male`/`female` lokal (`carveout_pose_figure`) und schreibt `user_profiles.pose_figure`, sobald Migration `033_pose_figure.sql` läuft. Default bleibt Mann. `mobilityFramePaths` liest dann `public/exercises/mobility-f/<slug>/{1,2,3}.webp`. |
| **Session BI** | **Mobilitäts-Posen komplett** — Alle 65 Übungen haben drei Frames unter `public/exercises/mobility/<slug>/{1,2,3}.webp`. `mobilityFramePaths` kennt jeden Slug aus `docs/mobility-poses.md`. `GuidedSession` crossfadet sie. Die Strichfigur bleibt nur, wenn der englische Name nicht im Katalog steht. |
| **Session BH** | **Mobilitäts-Posen, Hüfte** — `docs/mobility-poses.md` listet alle 65 Übungen mit drei Posen. Gezeichnet sind die 8 Hüftübungen: `public/exercises/mobility/<slug>/{1,2,3}.webp`, gleiche Figur, Grund `#9ED8A3`. `mobilityFramePaths` löst den englischen Namen auf den Slug auf. `GuidedSession` zeigt `ExerciseKeyframes`, sonst die Strichfigur. |
| **Session BG** | **Drei Bug-Fixes** — (1) `useWods` startet die Katalog-Query erst, wenn ein eingeloggtes Profil geladen ist, und der Query-Key sortiert Equipment. Sonst feuert `/workout` zweimal, sobald `userEquipment` nachkommt. (2) Eigene Workouts mit genau einer Übung und `created_at` vor 2026-09-29 05:00 UTC verschwinden beim nächsten Laden (`isStaleSingleExerciseWorkout`). Danach angelegte Ein-Übungs-Workouts bleiben. (3) Die WOD-Liste mischt den gefilterten Satz einmal pro Tab (`sessionStorage` `wod_list_order_seed`). Seiten sind Ausschnitte derselben Folge. `pickRandomWod` bleibt unabhängig zufällig. Die Supabase-Abfrage sortiert weiter nach `name`, nur als stabile Quelle. |
| **Session BF** | **Workout des Tages nur im Training** — `TodaysWod` rendert nur noch im WODs-Tab von `WorkoutPage`. Mein Tag (`HomePage`) zeigt die Kachel nicht mehr. |
| **Session BE** | **Versand und Admin** — `send-dispatch` schickt Web-Push an die Abos (Erinnerung nach `push_preferences`, Broadcast an alle). E-Mail über Resend ist davon getrennt: Newsletter, Zahlung, Konto, nie die Erinnerung. Morgen-Push nennt die heutigen Routinen. Die Uhrzeit gilt in der Stadt aus den Benachrichtigungen (`push_preferences.city` und `timezone`, Migration 032, Vorschlag via Open-Meteo). Ohne Stadt: Europe/Zurich. Secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `RESEND_API_KEY`. Admin-Seiten Push, Emails, Feedback ersetzen die Platzhalter. Ein Pillar-Abschluss hakt heutige Routinen mit passendem `linked_pillar` ab. `routine_logs` werden beim Öffnen und beim Zurückkehren neu geladen. |
| **Session BD** | **Kachel bleibt nach dem Workout** — Jeder Abschluss (Ad-hoc, eigenes, Katalog, Kraft) schreibt das Workout lokal in `carveout_pillar_done` und in `wod_history`. `useTodayPillars` und `useWeekPillars` lesen den lokalen Stand mit, `staleTime: 0`, Reload und Fokus laden neu. Auf dem Fertig-Screen steht „Cooldown · Mobilität“ und führt nach `/stretching`. Migration `030_push_preferences.sql` schreibt die Push-Einstellungen fest. |
| **Session BC** | **Workout-Detail aufgeräumt** — In der Ansicht vor dem Start sind das Warmup-Akkordeon, der Warmup-Knopf neben Start und der Scaling-Block weg. Anpassen, Equipment und Start bleiben. Warmup gibt es weiter im Start-Wizard. |
| **Session BL** | **Workout-Teile** — Letzter Wizard-Schritt: Teile anfügen, sortieren, entfernen (Kraft, Pause, EMOM, AMRAP, For Time, Tabata). `BlockSession` läuft sie der Reihe nach. Dazwischen Pause mit „Weiter mit …“ oder „Überspringen“. Jeder gelaufene Teil ein eigener History-Eintrag. Ein Teil bleibt der alte Timer. |
| **Session BM** | **Kraft-History, Sätze, Supersatz, Hinweis** — `KraftTimerView` schreibt `exercises` in `wod_history`. Die Karte zeigt Sätze×Reps, Gewicht und Hinweis (`formatHistoryExercises`). Zusätzliche Kraft-Teile nutzen `KraftExerciseEditor` (Sätze, Reps, Gewicht), nicht mehr fest 3×8. `WizardExercise.note` ist der optionale Form-/Tempo-Hinweis, in Kraft, Metcon-Liste und Info-Sheet. `supersetId` koppelt aufeinanderfolgende Übungen: eine Runde ohne Pause dazwischen, Sätze gemeinsam. |
| **Session BN** | **Session-Import** — Timer-Tab „Session einfügen“: JSON-Text oder Datei (`docs/SESSION_IMPORT.md`). `flow`-Teil mit Sekunden, Hinweis, `sides`. Warm-up ohne eigenen Verlauf. Mobilität schreibt `stretching_logs` und hakt den Pillar ab. Freie Namen, Warnung ohne Katalogtreffer. „Auch sichern“ setzt `custom_workouts.config.directStart` und startet die Liste direkt. |
| **Session BX** | **Block-Bestätigung + Meditations-Gong** — `BlockSession`: Übergang zum nächsten Teil immer per Tap („Weiter mit …“), auch nach Warm-up; Countdown startet den nächsten Teil nicht mehr von selbst. `playGong()` spielt `meditation-gong.wav` (Fallback Oszillator). Gong auch bei Breathwork- und Guided-Audio-Ende. |
| **Session BY** | **Gong nur Mindful + Config zurück + Import-CRUD** — Gate/`FlowTimerView`-Ende: `playLongBeep` statt Gong; Gong nur nach Meditation/Atem. `BlockSession`/`WorkoutPage`: „Zurück zur Config“ mit Draft (`SessionImportSheet.initialDraft` / Wizard Schritt 3). `ImportSessionEditor`: Übungen und Teile manuell hinzufügen/löschen. |
| **Session BZ** | **Gate-Vorschau + Session-Chrome** — Bestätigungs-Gate listet kommende Übungen (`blockPreviewLines`). `SessionChromeBar`: Config klein links, „Übung überspringen“ rechts. Abbruch-Frage „Übung abbrechen?“ nur beim Verlassen zur Config. |
| **Session CA** | **Soft Portrait** — Während `isSessionActive` versucht `usePreferPortrait` optional `screen.orientation.lock('portrait')` (still bei Ablehnung). Im Querformat zeigt `PortraitHint` einen schließbaren Hinweis „Besser hochkant…“. Kein Hard-Lock. |
| **Session CB** | **Gate-Vorschau Fix + Supersatz-Label** — Übungsübersicht am Block-Gate auch während der Pause (nicht erst bei „Bereit?“). Kraft-Supersätze in der Vorschau mit Label. |
| **Session BO** | **Import-Gewicht in kg** — `weight` im JSON ist eine kg-Zahl, `"80 kg"`, `"82,5 kg"` oder ein kurzer Text bis 40 Zeichen (`"2×24 kg"`, `"2x 20-22.5 kg"`, `"Bodyweight"`). `leicht` / `mittel` / `schwer` bleiben. Die Last steht im Kraft-Satz, in der Vorschau und in der History (`weightKg` oder `weightText` auf `WizardExercise`). |
| **Session BP** | **Bildschirm, Pause, Kacheln** — `useWakeLock` hält den Bildschirm für die ganze `BlockSession` wach, auch in der Zwischenpause und während Pause. Warm-up, Mobilität und Ablauf (`FlowTimerView`) sowie die Kraft-Satzpause und For Time lassen sich pausieren; die Übung lässt sich überspringen. Das Standard-Warm-up ebenso. Meditation, Breathwork, eigener Timer und geführte Mobilität haken die Kachel auf Mein Tag ab (`markPillarDone`) und laden `today_pillars` neu. Das Log-Datum ist lokal, nicht UTC. |
| **Session BQ** | **Töne, Überspringen, Meditations-Routine** — Importierte Warm-ups, Abläufe und Mobilität piepen in den letzten 3 Sekunden, beim Wechsel und mit Gong am Ende. Die Zwischenpause piept mit. „Übung überspringen“ steht an der Übung; bei EMOM und Tabata springt die Uhr ins nächste Intervall. Der Standard-Timer ohne Führung schreibt denselben Meditations-Log. Die verknüpfte Routine (`linked_pillar`) wird abgehakt, bevor Mein Tag neu lädt. |
| **Session BR** | **Training: Auswahl vor dem Tages-Workout** — Im WODs-Tab stehen Meine Workouts, Standort und die Suche mit Filter über `TodaysWod`. Die Trefferliste folgt direkt unter der Tageskarte. |
| **Session BS** | **Session-Import sichtbar** — Button „Session einfügen“ neben „+ Neues Workout“, gleiche Sheet wie im Timer. Leere Ansicht erklärt den Vorteil. Gültiges JSON wird zur editierbaren Übersicht (`ImportSessionEditor`). Öffentliche Seite `/session-import`, Abschnitt und Footer-Link auf der Landing. Newsletter-Standardtext und `send-dispatch` hängen `https://carveout.app/session-import` an, wenn der Text den Link noch nicht enthält. Die Function liegt im Repo; der Web-Deploy startet sie nicht neu. |
| **Session BT** | **Atem und Sitz im Session-Import** — `kind: breath` und `kind: meditation` in `parseSessionImport`, als `WorkoutBlock` in `BlockSession`. Atem: `inhaleSec`/`exhaleSec` 1–30, Halten 0–30, `cycles` 1–80. Sitzmeditation: `minutes` 1–90, `sound` aus den bestehenden Klängen, sonst `silence`. Die Kette startet beide von selbst und überspringt den Fertig-Screen. Logs: `breathwork` und `custom_timer`, beide haken Achtsamkeit ab. Die Suche unter Meine Workouts trifft Name und Hinweis dieser Teile (`blockSearchText`). Beispiel „Atem und Sitz“ in `docs/SESSION_IMPORT.md`. |
| **Session BU** | **Trainingsleiste und EMOM-Runden** — Meine Workouts, Session einfügen und Neues Workout stehen in einer Leiste, gleiche Schrift und gleiche Farbe. Darunter das Workout des Tages, dann Standort, Suche und Filter. Importiertes EMOM spielt `rounds` Intervalle, ohne die Wizard-Rundung auf ein Vielfaches der Übungen. |
| **Session BV** | **Halten im Kraft-Import** — `WizardExercise.seconds` ist optional. `parseSessionImport` akzeptiert im `kraft`-Teil `reps`, `seconds` (1–900) oder beides. Fehlen beide, blockiert der Start. Eine reine Halteübung bekommt keine Standard-Reps. `KraftTimerView` zählt die Sekunden herunter. Übersicht, History und Detail zeigen `3 × 45s` statt `undefined`. |
| **Session BW** | **Freier Übungsname im eigenen Workout** — `ExerciseListEditor` mit `fromCatalog` (Neues Workout, Kraft, Teile, temporäre Anpassung). Auf dem Übungen-Schritt steht oben in Workout-Orange, dass ein eigener Name geht. Die Vorschläge bleiben Katalogtreffer und stehen unter der ersten Zeile. Diese Zeile ist orange und heißt „Eigener Name“. Ein eindeutiger Treffer setzt den Katalognamen. Enter übernimmt keinen Namen aus einer mehrdeutigen Liste. |
| **Session CD** | **Import-UX: Speicherort sichtbar** — Nach „Auch sichern“ Toast „… gesichert unter Meditation/Stretching/Meine Workouts“. Speichern-Haken in der Import-Übersicht hervorgehoben. Gespeicherte Ketten aus Meditation/Stretching haben „← Zurück“ (`SavedChainPlayer` → `BlockSession.onBackToConfig`). Fertig-Screen führt zum passenden Pillar (`sessionHome`), Cooldown nur bei Workout-Ketten. `SessionChromeBar`-Default: „← Zurück“. |
| **Session CE** | **Meditation-Seite entflochten** — Im Meditieren-Tab stehen eigene Sessions, Ungeführt/Geführt und der ungeführte Start vor den Zusatzoptionen. Hintergrundklang und Freie Meditation sind zugeklappt und bleiben erreichbar; die Freie Meditation bleibt unabhängig vom Sub-Tab. |
| **Session CC** | **Import-Ziel nach Pillar** — „Auch sichern“ setzt `config.home` über `sessionHome`. Nur Atem/Sitz → Meditation, Eigene Sessions. Nur Mobilität → Stretching, Eigene Sessions. Workout-Teil → Meine Workouts, die Kette bleibt zusammen. Warm-up und Pausen entscheiden nicht. Ältere Zeilen ohne `home` werden aus den Teilen gelesen (`savedSessionHome`). |
| **Session BK** | **Zwei Alt-Migrationen nur umbenannt** — Live-Check (PostgREST): `push_subscriptions` inkl. RLS, `push_preferences` inkl. `city`/`timezone`, `user_profiles.role`, `subscription_status` und `get_my_role()` sind vorhanden. Deshalb `add_push_subscriptions.sql` → `034_push_subscriptions.sql` und `add_role_and_admin_rls.sql` → `035_role_and_admin_rls.sql`, ohne zweiten Lauf. `push_preferences` bleibt die nummerierte Quelle in `030_push_preferences.sql`. Login-Redirects bleiben Dashboard (Authentication → URL Configuration), kein Code. `033_pose_figure.sql` ist geschrieben; `user_profiles.pose_figure` fehlt in der Live-DB noch (PostgREST `42703`). |

### Offen / Roadmap

| Bereich | Inhalt |
|---|---|
| **Übungs-Grafiken** | Vor Ambient-MP3s. **Mobilität zuerst**, gezeichnet realistisch, in der Regel 3 Posen (Start/Mitte/Ende) als Einzelbilder über `ExerciseKeyframes`. Eine 4. Pose nur wenn die Bewegung sie braucht. Kein GIF, kein Video, keine Strichmännchen als Zielbild (Strichfigur nur Fallback, solange Frames fehlen). **Stand:** alle 65 Mobilitätsübungen liegen in `public/exercises/mobility/` (Mann) und `public/exercises/mobility-f/` (Frau). Die Wahl steht im Profil und im Onboarding. Vorlage in `docs/mobility-poses.md`. Training später, UI schlank: Info-Zeichen mit Kurztext, optional dieselben Frames, plus YouTube. Einbettung im Sheet vs. externer Link offen (GDPR). |
| **Übungs-Katalog** | Umgesetzt in `lib/exerciseCatalog.ts`. Kanonische Übung (Name, Aliase DE/EN, Equipment). Im Editor bleiben die Vorschläge Katalogtreffer und stehen unter der orangen Zeile „Eigener Name“. Ein eindeutiger Treffer übernimmt den Katalognamen, sonst fügt diese Zeile den eingegebenen Namen hinzu. Steht bei jeder Übung dieselbe Anzahl vorne im Namen (`10 Curl · 10 Row`), wandert die Zahl ins Reps-Feld und der Name bleibt ohne Zahl. Pause (Aliase Rest, Break) ist im Katalog und in jedem Übungs-Editor wählbar; eine Pause im Ablauf ist eine eigene Station, ein Pausenhinweis in der Beschreibung bleibt ein Hinweis. Tabata-Zeilen mit `Alt:` oder `(alt)` sowie `Tabata: A / B` werden einzelne Übungen. EMOM-Zeilen mit einer Übung pro Minute (`15 V-ups | Min 2: 20 KB Swings`) werden einzelne Übungen und wechseln jede Minute; Minutenbereiche (`Min 1-7: … | Min 8-14: …`) bleiben ein Block. Die EMOM-Dauer ist ein Vielfaches der Übungszahl. Ablauf (z. B. „3 Runden · 21-15-9“) und die Angabe pro Übung (Reps, Distanz) bleiben erhalten und sind editierbar. Weicht die Rundenzahl im Übungstext vom Feld `runden` ab, gilt der Text. „Start Timer“ und der Start eines eigenen Workouts öffnen zuerst den Timer-Wizard (Übungen vorausgefüllt, dann Dauer, dann Warm-up). Warm-up hat drei Wahlen: Keins, Kurz (3 min: Armkreisen, Inchworms, Ausfallschritte, Jumping Jacks, Liegestütze) und Standard (4 min). Der Countdown startet erst danach. Frames und YouTube-Id folgen mit den Grafiken. Mobilität bleibt bei `stretching_exercises`. |
| **Training-Suche Equipment** | Umgesetzt. Wörter wie Kurzhantel/Klimmzug werden Equipment bzw. Übung. Anzahl: Beliebig, 1, 2, 3, Mehr (4+). Beliebig plus genanntes Gerät heißt: dieses Gerät ist dabei, weitere Geräte bleiben offen. Körpergewicht zählt nicht, ein Kurzhantel-Paar ist ein Typ. Anzahl 1 heißt nur dieses Gerät. Ort-Kacheln sind aus, solange Equipment in der Suche steht. |
| **Landingpage (Erweiterung)** | Waitlist-Integration; Pricing-CTAs live (Stripe-Checkout aktiv) |
| **Stripe (Erweiterung)** | Customer Portal, Upgrade/Downgrade-Flow; Rechnungs-E-Mails |
| **Bestätigungsemail** | Via Resend — wartet auf finales Logo |
| **Push (Server-Side)** | Admin-Broadcast an alle User |
| **GDPR** | Cookie-Banner, Privacy Policy, Daten-Export, Konto-Löschung |
| **WOD-Übersetzungen** | EN/ES für den Katalog (aktuell nur DE; 708 lokal / 905 total / 287 sichtbar) |
| **Health-Integration** | Apple Health + Google Fit: Workout-Sessions + Herzfrequenz-Daten lesen/schreiben; Capacitor-Bridge als Voraussetzung |
| **Capacitor (Native Shell)** | App Store-fähige iOS/Android-App via Capacitor; Voraussetzung für Health-Integration, native Push, Haptics |
| **Analytics** | PostHog EU aktiv (anonymes Event-Tracking, kein Cookie-Banner); Self-hosted Plausible/Umami offen |
| **Error Tracking** | Sentry |
| **Adaptive WOD** | Tages-WOD-Auswahl basierend auf Nutzer-History + Ziel + Equipment; ersetzt rein deterministischen `pickByDate`-Ansatz |
| **Morgenbriefing** | Push-Notification oder HomePage-Widget morgens: gestriges Summary + Tages-WOD + Motivation |
| **Wellness Score** | Aggregierter Score aus Aktivitäts-Streak, Mood, Schlaf (wenn verfügbar); auf HomePage als Zahl oder Ring |
| **Product Tour** | Abgeschlossen (Session AO): `OnboardingSlides.tsx` |
| **Offline-Strategie** | Explizite Offline-Phase: welche Features offline laufen sollen (offen); `isSupabaseConfigured` ist Konstante `true`, Hook-Fallbacks tot; Custom-WOD hat noch localStorage-Zweig im Hook |
| **Block-Timer** | Pomodoro-artiger Arbeits-/Pausen-Timer im Routine-Pillar; konfigurierbar (Fokus-Zeit, Pause, Runden) |
| **Figur-Wahl in der DB** | `033_pose_figure.sql` einmal ausführen. Spalte `user_profiles.pose_figure` fehlt live (PostgREST `42703`). Datei nicht neu entwerfen. Der vorhandene Access-Token darf die SQL-API dieses Projekts nicht aufrufen. |
| **packages/ui** | Shared Component Library befüllen |
| **E2E-Tests** | Playwright o.ä. |
| **Random-WOD-Picker (erweiterbar)** | Aktuell: Würfel-Button in WodList; offen: eigener Screen |
| **Theme-Switcher** | Mind. Dark/Light; alte HTML-PWA hatte 8 Themes × 8 Accents |
| **Virtual/Infinite Scroll** | WodList — Performance bei 798+ Einträgen (aktuell: Pagination + "Load more") |
| **weight_input_mode** | Krafttraining: Nutzer-Präferenz kg/lbs + Schritt-Größe (0.5/1/2.5 kg) — aktuell hardcoded kg |

### Meditation Overhaul (geplant)

**Ambient Sounds — Dateien liegen im Repo.** 11 MP3s in `public/audio/ambient/`: 7 CC0-Feldaufnahmen (`bowl/rain/forest/waves/whitenoise/fire/night`, Rauschen generiert) und 4 generierte Loops (`wind/harp/zen_guitar/deep_om`). Quelle in `SOURCES.txt`. `AmbientPlayer` und `useAudio.startBackground` spielen sie in einer Loop; die Timer-Chips (freie Meditation, Custom Timer, Session) bieten dieselben Keys. Web Audio API bleibt für Gong/Beep/Complete. Kurztexte für Mobilität und Training: `apps/web/src/data/exerciseBlurbs.json` (de/en/es). Trainings-Frames: Pfade über `trainingFrames.ts`, Dateien unter `public/exercises/training` und `training-f`, freigeschaltet über `trainingFrameReady.json`.

**Geführte Sessions mit TTS-Narration:** Sieben Sessions in `public/audio/sessions/sessions.json` (Körper-Scan 5 und 10, Atem 5, Fokus 10, Schlaf 15, Morgen 10, Stress 10), deutsch und englisch. `available` ist wahr, sobald beide MP3s da sind. Skript und Sprache kommen aus `scripts/build_guided_audio.py` (gpt-4o-mini und gpt-4o-mini-tts). Der Körper-Scan wird nicht neu erzeugt.

**Reihenfolge:** Übungs-Grafiken (Training + Mobilität) — danach Ambient-Dateien ins Repo — danach TTS-Script (Datei fehlt noch).

---

## 13. Bekannte Bugs & Fixes

Dokumentiert behobene Bugs mit Kontext — damit Regressions erkannt werden und Fixes nicht versehentlich rückgängig gemacht werden.

| Bug | Symptom | Fix | Commit |
|---|---|---|---|
| **adHocLog-Kette unterbrochen (Warmup-Pfad)** | `WodDetail`: `startedViaWarmup`-State führte dazu, dass `adHocLog` + `workoutName` nur dann an `TimerView` übergeben wurden, wenn der WOD direkt (nicht via Warmup) gestartet wurde → kein `wod_history`-Eintrag nach Warmup-initiiertem Timer | `startedViaWarmup`-State entfernt; `adHocLog` + `workoutName` werden bedingungslos an `TimerView` übergeben; jeder WOD-Timer-Start (direkt oder via Warmup) erzeugt einen Eintrag | `8684b74` |
| **Pillar-Invalidierung nach Mood-Änderung verzögert** | `TodaysWod` zeigte nach MoodCheck-Eintrag weiterhin das normale WOD statt der Erholungs-Karte — `recent_mood_wod`-Query wurde nicht sofort invalidiert | `useDailyLog`: `setMood.onSuccess` invalidiert zusätzlich `['recent_mood_wod']` → TodaysWod reagiert sofort | `dfc840b` |
| **Tab-Wechsel bricht adHocLog-Kette (WorkoutPage)** | Wenn der User während des Warmup-Timers den Tab wechselte, wurde `TimerView` unmounted — `adHocLog`-State verloren, kein History-Eintrag | `WorkoutPage`: `showWarmupTimer`-State sperrt Tab-Wechsel während Warmup; `handleAdhocStart` setzt aktiven Tab explizit auf `'timer'` (verhindert TimerView-Unmount) | `dfc840b` |
| **FreieMeditation-Card unsichtbar** | `MeditationPage`: Card war innerhalb `medSubTab === 'guided'` verschachtelt; Default-Sub-Tab ist `unguided` → Card erschien nie im UI | Card aus dem `guided`-Block herausgelöst, eigener Abschnitt direkt im `meditate`-Tab, unabhängig von Sub-Tab | `b92b2c1` |
| **Programm-Filter (wodCategory) ohne Effekt bei aktiven Equipment-Filtern** | `useWods`: wenn `equipmentFilter`/`userEquipment` gesetzt waren, fiel die Query in den lokalen JSON-Fallback — dort wird `wodCategory` ignoriert (neuere Programm-WODs existieren nur in Supabase) → Programm-Filter (HIIT/Kraft-Ausdauer/etc.) zeigte keine Wirkung | `forceSupabase`-Flag: `wodCategory`/`editorsPick` erzwingt Supabase-Query auch bei aktiven complex filters; `category`-Filter wird übersprungen wenn `wodCategory` aktiv | `571262f` |
| **Inkonsistente Filter-Trefferzahlen bei Programm-Filtern** | `useWods`: Supabase-Query racet gegen 5s-Timeout (`raceTimeout`); verliert die Query, fiel der Code still auf den lokalen `wods.json`-Fallback zurück, der `wodCategory` nicht kennt (existiert nur in Supabase) → je nach Race-Ausgang mal korrekte, mal stark abweichende Trefferzahl (z.B. 30 vs. 416 bei identischem Filter "Kraft - Wenig Zeit") | `SUPABASE_TIMEOUT_MS` auf 8s angehoben; bei `forceSupabase`-Filtern (wodCategory/editorsPick) wirft die Query bei Timeout/Fehler jetzt einen Error statt still auf falsche lokale Daten umzuschalten — `WodList` zeigt den vorhandenen Fehlerzustand statt einer falschen Zahl | `d495fa5` |
| **Main-Thread-Freeze bei Workout-Detail** | Schwarzer "Loading…"-Screen beim Öffnen protected Routes — `authStore.initialize()` wartete ohne Timeout auf `supabase.auth.getSession()` während ein anderer Tab den Auth-Lock hielt | `getSession()` racet gegen 8s-Timeout; `onAuthStateChange` unconditional | `c45da68` |
| **WOD-Detail crasht bei null-Equipment** | Leere Detailseite, `TypeError: Cannot read properties of null (reading 'length')` bei Programm-WODs (z.B. 5×5 Ganzkörper A). Live-Rows: `equipment=null`, Tags in `equipment_tags`; `useWod` gab ungemappte Rows weiter | `mapRawToWod` mappt DE-JSON + EN-Supabase; `equipment` immer Array; `WodDetail` null-sicher | Branch `cursor/fix-wod-detail-null-equipment-a5fc` |
| **Equipment-Filter ignoriert bei Programm-Filter** | `forceSupabase` (wodCategory/editorsPick) wandte Equipment/Dauer/SilentMode nicht auf die Query an — Count blieb die volle Programm-Zahl | Voller Programm-Satz von Supabase, dann `applyLocalFilters` inkl. Equipment, Pagination lokal | Branch `cursor/fix-wod-detail-null-equipment-a5fc` |
| **Stripe Return-URL verloren** | `success_url` `/profile?checkout=success` → Redirect `/settings` ohne Query | Client + Edge-Default `/settings?checkout=success`; `/profile` leitet Query mit; Settings-Toast | Branch `cursor/fix-stripe-dice-sidebar-toggle-a5fc` |
| **Würfel nur lokales JSON** | `pickRandomWod` las `wods.json` — Programm-WODs nicht im Pool | `fetchMatchingWods` live Supabase, gleiche Filter wie die Liste | Branch `cursor/fix-stripe-dice-sidebar-toggle-a5fc` |
| **Sidebar nested links + Icon** | `<a>` in `<a>` (`/profile` um `/settings`); Achtsamkeit 🧠 | Ein Link `/settings`; Icon 🧘 in Sidebar + BottomNav | Branch `cursor/fix-stripe-dice-sidebar-toggle-a5fc` |
| **Equipment-Toggle vs Home-Kachel** | „Alle anzeigen“ änderte nur den Text, Home blieb orange und filterte weiter | `effectiveLocation` null bei `showAllEquipment`; Location-Klick reaktiviert den Filter | Branch `cursor/fix-stripe-dice-sidebar-toggle-a5fc` |

---

*Letzte Aktualisierung: November 2026 — Session CB: Gate-Vorschau Fix + Supersatz-Label*
