# Live recommendations and swaps

The exercise picker recalculates suggestions from the current state, including completed working sets in the active workout and excluding its matching saved copy. Work timestamps are not inputs. Suggestions require previously completed work for that exercise, current equipment availability, no duplicate session entry and a compatible named or custom focus. A first pass picks one exercise per muscle group, then fills unused slots. A bounded rotation bonus favors familiar exercises not performed in three weeks unless comparable performance was improving.

Swap choices match primary muscles first, then weighted overlap, recognizable movement labels, equipment, familiarity, the workout goal, and time budget. Ordinary search remains available. Projected sets describe the replacement; the duration includes other exercises and, when needed, recently logged original sets. Duration may change if the user removes superset grouping or edits the proposed sets. Existing swap protections remain in place and the replacement does not inherit the original exercise's load.

The dismissible plateau hint compares estimated one-rep max across five comparable days of loaded rep work. A hint requires estimates within 2%, compatible equipment/loading and rep/effort signatures, and no known deload or long break. Timed, assisted and incomplete data are not sufficient. It offers options, not automatic changes to progression or saved routines. Exercise movement patterns are inferred only where the existing exercise names provide a recognizable match.

When a familiar lift has an explicit enabled progression policy, adding it to a freestyle workout offers that policy's proposed load and reps using the history already available to the current session. The usual settings sheet remains editable. No history or disabled progression means the previous freestyle carry-forward behavior stays in place.

A generated workout snapshots its preview's equipment availability and exercise exclusions for live recommendations, including after resume. This does not restrict manual search. Only its optional training focus is retained in completed history, so automatic generation can account for the prior focus without storing the session's equipment or exclusions in the workout log.

### Filtering and active-session snapshots

Generator, workout picker, suggested alternatives and Stats share a filter before ranking. Equipment, anatomical involvement (including secondary muscles at 0% credit), explicit focus, selected exercise mode and existing entries are hard constraints. Workout Add and Swap recheck suggested selections against the current active session before applying them. Manual library browsing remains available and is not presented as a recommendation.

Smart sessions keep the effective equipment list and original profile ID, exercise/muscle exclusions, selection and favorites for that mode, chosen focus/custom muscles, goal, and time budget. A reload or a server-state pull does not replace a running session's settings. Active sessions remain local to the device, as before; remote sync is not a cross-device active-session handoff. Finished workout history keeps the focus for future rotation, not temporary equipment or filters.

The initial plateau comparison uses comparable loaded repetitions (1–12), not high-repetition, bodyweight, assisted, or timed work. At least five comparable sessions are required. Unsupported or insufficient data is not evidence that performance is improving.
