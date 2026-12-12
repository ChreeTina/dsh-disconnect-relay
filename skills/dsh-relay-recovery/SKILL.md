---
name: dsh-relay-recovery
description: Continue a DSH conversation after the user explicitly changes the model during an interruption.
---
Check saved work and tool outcomes before making changes.
- A recorded success is not a request to run the action again.
- A missing receipt or abort after dispatch means the result is unknown. A tool can also fail after making a change.
- “Not dispatched” means the host explicitly recorded that the tool body did not start. Do not replay it automatically.
Use read-only inspection in the first turn. Report what is present, what still cannot be verified, and what you would do next. Wait for the user's next message before making changes.
