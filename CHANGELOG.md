# Changelog

## 0.3.15

- Add support for DSH 0.4.0-rc.2 on Web and Windows Desktop.

## 0.3.14

- Add support for DSH 0.4.0-rc.1 on Web and Windows Desktop.
- Refresh the relay card and settings with a more compact layout that adapts to narrow windows.

## 0.3.13

- Choose whether to wait for the next user instruction after verification, globally or per model switch. Waiting remains the default.
- Direct continuation starts read-only. A successful native read and a separate empty-argument verification checkpoint must be recorded before further non-read-only tool steps. Ordinary DSH permissions still apply; unconfirmed mutations or missing evidence require user input.
- Correlate bounded opaque host call IDs, including composite Responses IDs, without asking models to copy them. Malformed, ambiguous or unmatchable results remain unknown.
- Keep the existing supported host range; no DSH 0.4 admission added. See compatibility notes for exact candidate validation coverage and the separate real-model experiment.

## 0.3.12

- Add support for DSH 0.3.0-rc.5 on Web and Windows Desktop. Retry and handoff behavior is unchanged.

## 0.3.11

- Add support for DSH 0.2.2-rc.1 through rc.4 and 0.2.3-alpha.2 and alpha.3 on Web and Windows Desktop. Retry and handoff behavior is unchanged.

## 0.3.10

- Allow more time for slow model-list requests on the second attempt.
- Keep the current model if the selected model cannot be verified within the confirmation deadline.
- Clarify retry settings when another plugin edits the same provider policy.
- Expand the host version declaration to RC.2–RC.4 after compatibility testing.

## 0.3.9

- Retry a failed diagnostic read once for transient errors; offer a clearly marked local report when server data is unavailable.
- Keep the last successful settings source list visible during a refresh and after a failed refresh. New choices still require a fresh list.

## 0.3.5

- When the current session has a subusage_quota tool, show the first-turn limitation after a different route is selected.
- Show retry settings in small status badges and clarify which plugin handles an existing wait.
- Keep the same retry rules, first-turn guard, and settings format.

## 0.3.4

- Search and pin provider routes without affecting retry policy. Unpinned routes remain available.
- Choose retry sources separately, validate additions against the local provider registry, and keep unsaved selections if it cannot be read.
- Show separate network and quota retry summaries. One save still covers the entire form.

## 0.3.3

- Save edited setting fields together instead of saving each row. Use a draft and show a conflict when a different window changed settings first.
- Keep a Relay entry on the composer by default. Hide the idle entry in settings; actual failures and retained handoffs still appear.
- Group the settings into theme-aware cards, with sliding on/off switches and a shared Save area.

## 0.3.2

- Retry a temporary provider or model-list failure once. The Relay panel also has a manual refresh button and says which list could not be loaded.
- Add a Relay page in DSH Settings. It shares the same values as the existing Plugins page; request-retry controls are grouped under Advanced.

## 0.3.1

- A previous failure’s confirmation can’t change the model after a newer failure.
- If selecting the next model fails before dispatch, use a fresh confirmation to try a different model. If dispatch itself is uncertain, you can copy the handoff notes but not send it again from that card.
- Add Web support for DSH 0.3.0-rc.1. If its official startup recovery continues an interrupted first handoff turn, keep the read-only check in that recovery turn.
- Add locally filled model-family handoff templates and reduce background polling.

## 0.3.0

- A closed response stream can show a handoff even if the host does not retry it.
- Codex quota waits can show a handoff even when the subscription hook gets the failure first.
- Retry overrides are opt-in per API provider. Unlisted providers keep existing retry policy.
- If a replacement has already consumed its notice and then fails, another explicit selection can continue verification. The plugin will not submit over queued user messages.
- Expand the Web host list to the exact builds verified in the compatibility notes.
