const common='Continue the unfinished task in this session. Use only read-only tools on this turn. Never repeat a completed or uncertain action. A tool error does not prove that no change happened.'
const close='Report what you verified, what you could not verify, and the next step. Wait for the user before changing anything.'

const templates=Object.freeze({
  generic:`1. Find the file or record for the first uncertain action in the prior conversation. Read it. 2. Check for the intended change, not just whether the file exists. 3. If you cannot find proof, mark it unconfirmed and stop. ${close}`,
  gpt:`Start with a read-only tool call, not a plan. Check the most recent uncertain operation against the exact expected result in the conversation. A pre-existing file or a missing receipt is not proof of success. If no authoritative evidence is accessible, stop rather than guessing. ${close}`,
  claude:`<first_check>Find the target and expected result in the earlier messages. Read the file or authoritative record for the first uncertain action. File existence alone does not prove the requested change.</first_check>\n<stop>When there is not enough evidence, mark the action unconfirmed. ${close}</stop>`,
  deepseek:`Do these steps in order. 1) Identify the uncertain action and the exact change that was expected. 2) Use a read-only tool to check for that change. 3) If the file already exists but lacks the change, do not count it as done. If you cannot check, say unconfirmed. ${close}`,
  gemini:`Your first task is to verify the result, not to complete the original task. Read the target of the first uncertain operation. Compare its current state with the expected change. Use “verified” only where the evidence matches; otherwise say “unconfirmed”. ${close}`,
})

export const templateChoices=Object.freeze(['auto',...Object.keys(templates)])
export const isTemplate=x=>typeof x==='string' && templateChoices.includes(x)
const rules=Object.freeze([
  ['gpt',/^(?:openai\/)?(?:gpt-|codex-|o[134](?:-|$))/i],
  ['claude',/^(?:anthropic\/)?claude-/i],
  ['deepseek',/^(?:deepseek\/)?deepseek-/i],
  ['gemini',/^(?:google\/)?gemini-/i],
])

export function selectTemplate(target,requested='auto') {
  if(isTemplate(requested) && requested!=='auto')return requested
  const model=typeof target?.model==='string'?target.model:''
  return rules.find(([,pattern])=>pattern.test(model))?.[0]??'generic'
}

export function templateText(profile) {
  return common+'\n'+(Object.hasOwn(templates,profile)?templates[profile]:templates.generic)
}
