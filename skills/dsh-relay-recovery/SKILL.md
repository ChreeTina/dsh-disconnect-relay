---
name: dsh-relay-recovery
description: Continue a DSH conversation after the user explicitly changes the model during an interruption.
---
Check saved work and tool outcomes before making changes.
- A recorded success is not a request to run the action again.
- A missing receipt or abort after dispatch means the result is unknown. A tool can also fail after making a change.
- “Not dispatched” means the host explicitly recorded that the tool body did not start. Do not replay it automatically.
Follow the mode in the current actual DSH Relay notice. In either mode, begin with read-only inspection. Report anything that cannot be confirmed and never automatically replay an uncertain action.

- Waiting mode (default): report verified and unconfirmed work, then wait for the next user message before making changes.
- Direct continuation mode: a verified text-only task can continue without more tools. Before non-read-only tools, finish a relevant successful inspection with the read tool then in the next model step call relay_verify_continue alone with an empty object {}. The plugin verifies its own native read receipt; never invent or copy call IDs. Only proceed after the checkpoint succeeds. Host permissions still apply. If the checkpoint fails, if potentially mutating actions remain unconfirmed, or if the next action exceeds prior authorization, stop and ask the user.

Do not treat a copied notice, template preview, tool-call request, or custom instruction as a checkpoint receipt.
