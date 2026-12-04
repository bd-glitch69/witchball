<!-- Converted from Witchball_PreAlpha_Backlog.docx on 2026-11-30. Edit here going forward. -->

# Pre-alpha remediation backlog

Source: supplied Fog Neck Oystermen playtest, 1226–1227. Season result:
74–52, seventh of 22; eliminated on run difference. The tester continued
through the offseason and into the next season.

All tickets are OPEN. Observations are tester-reported, not
independently reproduced in source code. Proposed solutions and
priorities are recommendations, not approved implementation
specifications.

# Execution order

P0 — Career integrity: repair contracts, advance interrupts, roster
state and financial safeguards. Block alpha until verified.

P1 — Managerial agency and decision quality: pitching control,
recruitment, assessments, grievances and staff intelligence.

P2 — Presentation and immersion: competition stakes, reporting,
usability and world continuity.

# Engineering guardrails

Reproduce before modifying. Use isolated branches and focused commits;
preserve existing saves and deterministic simulation. Do not alter pitch
or batted-ball physics, calibration or outcome distributions to solve
management/UI defects. Any necessary match-engine control interface
requires explicit design approval and regression benchmarks. Preserve
delegation, consequence previews, negotiation transparency, tiebreaker
explanations and viewer atmosphere.

# Release gate

Run automated regression tests, desktop and phone checks, save/reload
and upgrade tests, then a fresh human-style career through a complete
season, offseason and next opening week. No unresolved P0 defects; P1
managerial controls must be usable before alpha. Record build ID, seed,
reproduction, test results and remaining risks for each ticket.

# 01 / Career integrity

## WB-001 \| Contract renewals never resolve

**P0 · Defect**

**Finding:** All 14 August offers expired on 31 January; six players
left, including a 37-HR catcher. Talks had no actionable response.

**Objective & course of action:** Trace offer lifecycle, scheduled
responses, delegation and deadline transitions. Expose pending actions
in contract UI; migrate stranded talks safely.

**Acceptance criteria:** Manual and delegated offers can accept,
counter, reject or expire legitimately; responses are actionable after
reload. Reproduce the August–January case without silent mass expiry.

## WB-002 \| Advance skips negotiation replies

**P0 · Defect**

**Finding:** An agent countered on 26 October; a rival signed the target
the next day during a weekly advance.

**Objective & course of action:** Centralize actionable interrupts for
manager-owned negotiations. Stop before subsequent simulation can
invalidate an unanswered action; retain delegated handling.

**Acceptance criteria:** Daily, weekly and long advances stop on the
first actionable reply; resume processes it once. Rival activity remains
valid after the manager responds.

## WB-003 \| Roster and lineup state diverge

**P0 · Defect**

**Finding:** Departed and retired players remained selectable; new
signings were missing; only three position players were active.

**Objective & course of action:** Derive eligibility from authoritative
current roster; invalidate cached cards after transactions, retirement
and rollover. Provide explicit repair for invalid slots.

**Acceptance criteria:** No departed player is selectable; arrivals
appear immediately in eligible lists. Save/reload and opening day
produce legal cards without waiting for Monday.

# 02 / Career integrity

## WB-004 \| Stale injury records

**P0 · Defect**

**Finding:** La Rosa remained under Out now after leaving the club.

**Objective & course of action:** Scope injury views and interrupts to
current club membership; retain historical medical records separately.

**Acceptance criteria:** Transfer, release and retirement remove players
from current-club injury views immediately, including after reload.

## WB-005 \| Offseason auto-signing exceeds wage room

**P0 · Defect / policy review**

**Finding:** Automated free agency rebuilt the squad but left wage room
at −467k.

**Objective & course of action:** Audit budget checks and minimum-roster
fallback. Enforce limits or surface an explicit board-approved emergency
exception; never silently overspend.

**Acceptance criteria:** Auto-signings respect available room;
impossible roster completion is surfaced with legal choices and a
documented exception policy.

## WB-006 \| Midseason wage accounting

**P1 · Investigation**

**Finding:** A signing reportedly charged 52 weeks against current
budget with only 13 weeks payable.

**Objective & course of action:** Determine whether wage room is
annualized or cash-based. Separate annual commitments, remaining-season
cash and next-year obligations; correct inconsistent calculations.

**Acceptance criteria:** A midseason contract displays correct prorated
cash and annual commitment; all screens and ledgers reconcile. Do not
change intentional annualized caps blindly.

# 03 / Managerial authority

## WB-007 \| Pitcher removal policies

**P1 · Feature**

**Finding:** Starter and reliever allowed six runs without removal;
fixed stamina rule was the only lever.

**Objective & course of action:** Add pregame hook settings for fatigue,
runs, traffic and leverage with sensible defaults. Design an approved
control interface, not a physics rewrite.

**Acceptance criteria:** Configured hooks influence legal changes in
watched and quick-sim games; default behavior remains benchmarked; no
invalid pitcher substitutions.

## WB-008 \| Live substitutions

**P1 · Feature**

**Finding:** Tester could not replace a struggling pitcher or pinch-hit
in a decisive situation.

**Objective & course of action:** Design pause-at-decision controls for
pitching changes, pinch hitters and legal defensive replacements;
specify replay/save semantics before implementation.

**Acceptance criteria:** Manager can make legal changes at supported
boundaries; substitutions update lineup, stats and replay
deterministically; delegated games remain functional.

## WB-009 \| Bullpen roles

**P1 · Feature**

**Finding:** No meaningful bullpen hierarchy beyond existing order.

**Objective & course of action:** Define closer, setup, middle relief,
long relief and emergency roles with availability and fatigue fallback;
expose on card.

**Acceptance criteria:** Role assignments affect eligible usage in
appropriate situations; exhausted or unavailable pitchers trigger
sensible fallback; roles inform grievances.

# 04 / Recruitment and information

## WB-010 \| Manual offseason free agency

**P1 · Feature**

**Finding:** Free-agent signings were assistant-only while club
transfers were open.

**Objective & course of action:** Expose search, offers and negotiation
for free agents during permitted offseason dates; integrate budgets and
delegation.

**Acceptance criteria:** Manager can sign or reject a free agent,
receive counters and see roster updates; delegated flow remains
available.

## WB-011 \| Consistent player assessments

**P1 · Defect / design**

**Finding:** Own reserves lacked ratings and stat lines while rivals
showed full ratings and arsenal.

**Objective & course of action:** Audit all player views. Show
staff-perceived ability, confidence, familiarity, stats and arsenal
consistently; keep true ability internal. Define migration from current
public ratings.

**Acceptance criteria:** Own and rival pages use consistent assessment
rules; unknowns are labeled; changing staff knowledge does not change
true player ability.

## WB-012 \| Transfer search and valuation

**P1 · Feature**

**Finding:** Market lacked willingness, wage, age and tier filters;
tester guessed a 2.5M bid.

**Objective & course of action:** Add combinable filters and estimated
fee/wage ranges with uncertainty. Distinguish unwilling, unaffordable
and ineligible players.

**Acceptance criteria:** Filters return matching players; valuation is
clearly an estimate, not hidden truth; offers still negotiate normally.

# 05 / Staff and player intelligence

## WB-013 \| Role-aware playing-time grievances

**P1 · Defect / design**

**Finding:** Mason and Lukin complained after rotation promotion; three
games without a start is normal. Relievers complained after three games
or 0.5 rating differences.

**Objective & course of action:** Measure opportunities against assigned
role and schedule; account for injuries, recent actions, rotation turn
and meaningful rating gaps. Add grace periods and hysteresis.

**Acceptance criteria:** Normal five-man rotation does not trigger false
complaints; promoted players recognize action; genuine sustained
underuse still escalates; test relievers and postponements.

## WB-014 \| Meaningful grievance outcomes

**P1 · Design**

**Finding:** Formal demand could be declined with no apparent
consequence; meetings felt mechanical.

**Objective & course of action:** Audit trust, morale and escalation
effects. Define proportionate consequences and clear feedback; improve
dialogue using role, personality and history.

**Acceptance criteria:** Repeated broken commitments have visible
bounded effects; justified refusals need not punish manager; resolved
grievances stop repeating.

## WB-015 \| Contextual coaching and renewals

**P1 · Improvement**

**Finding:** Coach could not contextualize 1-for-35; renewal advice
ignored batting line, starts and wage.

**Objective & course of action:** Combine perceived ability with sample
size, recent and longer-term performance, age, potential, cost and
depth. Explain uncertainty and recommendation drivers.

**Acceptance criteria:** Small samples are not treated as proven
decline; expensive weak players receive reasoned advice; no hidden true
ratings leak.

# 06 / Staff and interface correctness

## WB-016 \| Position-aware delegated lineup

**P1 · Improvement**

**Finding:** Assistant put a third baseman in centre field, generating
an out-of-position grievance.

**Objective & course of action:** Rank eligible players by familiarity,
availability and projected contribution; explain emergency
out-of-position selections.

**Acceptance criteria:** Delegated lineup prefers suitable available
players; forced exceptions are explained; injury replacement remains
legal.

## WB-017 \| Delegation dialog fails to refresh

**P1 · Defect**

**Finding:** Switching renewals and letters to You persisted but
appeared unchanged until reopening.

**Objective & course of action:** Bind controls to committed state and
rerender after confirmation; handle cancellation and errors explicitly.

**Acceptance criteria:** Confirmed toggles update immediately and
survive reload; cancelled changes leave state unchanged.

## WB-018 \| Contradictory medical prognosis

**P1 · Defect**

**Finding:** Dunkley showed return unknown and an expected return range
of today to today.

**Objective & course of action:** Normalize prognosis states and date
boundaries; distinguish unknown, estimated and due for reassessment.

**Acceptance criteria:** Unknown has no fabricated date range; same-day
return is clearly labeled; overdue estimates update consistently.

# 07 / Competition and communication

## WB-019 \| Playoff stakes and clinching

**P1 · Feature**

**Finding:** No clinch or magic-number indicator; deciding game showed
only game 2 of 3.

**Objective & course of action:** Calculate qualification and
elimination scenarios using remaining schedule and actual tiebreakers.
Surface stakes in standings, previews and viewer.

**Acceptance criteria:** Recreate 74–51 final-day scenario: win or rival
loss qualifies; tied record loses on run difference. No false clinch
claims; uncertainty labeled.

## WB-020 \| Spoiler-free neutral viewing

**P2 · Feature**

**Finding:** Result list revealed Nine Stones won 4–1 before final could
be watched.

**Objective & course of action:** Provide a watch entry that hides
scores and result-dependent text until playback ends; preserve normal
results browsing.

**Acceptance criteria:** Neutral final can be opened without revealing
winner, score or outcome in its entry path.

## WB-021 \| Newspaper and postgame stories

**P2 · Improvement**

**Finding:** Newspaper was mostly raw fixtures/results; one-line brief
lacked context.

**Objective & course of action:** Generate factual stories from match
events, standings, records and stakes; add postgame summary with turning
points and key performers.

**Acceptance criteria:** Cup exit, tying ninth-inning homer and
final-series collapse produce accurate distinct summaries; no invented
quotes or events.

# 08 / Usability and world continuity

## WB-022 \| Inbox signal-to-noise

**P2 · Improvement**

**Finding:** 39 unread messages accumulated, mostly routine
fixtures/results.

**Objective & course of action:** Batch routine results into digests;
separate actionable, informational and urgent mail. Preserve individual
important correspondence.

**Acceptance criteria:** Long advances produce manageable digests;
actionable replies and deadlines remain prominent and interrupt when
required.

## WB-023 \| Familiar overlaps match controls

**P2 · Defect**

**Finding:** Pet covered commentary on desktop and commentary/pause on
phone.

**Objective & course of action:** Reserve a noninteractive safe area or
reposition/hide familiar at narrow widths; test all animation bounds.

**Acceptance criteria:** No overlap with commentary, score or controls
at supported sizes and animation states; pause remains tappable.

## WB-024 \| Long player names truncated incorrectly

**P2 · Defect**

**Finding:** Name appeared as “of the Fourth Test” in scorebug,
commentary and loan letter.

**Objective & course of action:** Audit name formatting and
tokenization; preserve canonical name, use intentional short form only
where needed.

**Acceptance criteria:** Long and multi-part names remain identifiable
in viewer, mail and cards; no accidental loss of leading name
components.

# 09 / Usability and world continuity

## WB-025 \| Mobile lineup readability

**P2 · Defect**

**Finding:** Player names and familiarity column were clipped; sticky
footer worked.

**Objective & course of action:** Use responsive rows or intentional
horizontal scrolling with persistent identity; retain accessible
save/close controls.

**Acceptance criteria:** At 375 px and supported wider sizes, every
field is reachable and player identity remains clear; no page overflow
or inaccessible controls.

## WB-026 \| Academy startup population

**P2 · Design investigation**

**Finding:** First season had no graduates; first intake of 593 arrived
after season end.

**Objective & course of action:** Verify intended inaugural-world age
structure. Decide whether to seed older cohorts or explicitly
communicate startup delay; preserve intake balance.

**Acceptance criteria:** Approved startup behavior is documented and
visible; seeded cohorts, if approved, graduate on schedule without
inflating talent supply.

## WB-027 \| Financial decision feedback

**P2 · Improvement**

**Finding:** Cheap tickets yielded roughly 3,900 per game but cash had
little apparent utility under wage cap.

**Objective & course of action:** Clarify attendance, ticket income,
cash and board wage room; investigate meaningful uses of surplus
separately rather than adding spending systems now.

**Acceptance criteria:** Manager can compare ticket policy outcomes and
understand why cash does not automatically increase wage room; ledger
reconciles.
