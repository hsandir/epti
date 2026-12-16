import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { access, mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

const profileSkills = new Set(['epti:policy', 'epti:fast', 'epti:standard', 'epti:deep']);
const editTools = new Set(['Edit', 'Write', 'NotebookEdit']);
const advisory = 'EPTI could not check the session profile. Use /epti:policy before editing.';

function output(value) {
  process.stdout.write(JSON.stringify(value) + '\n');
}

async function check() {
  if (process.env.EPTI_POLICY_EDIT_CHECK === 'off') return;
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > 16 * 1024 * 1024) {
      output({systemMessage: advisory});
      return;
    }
    chunks.push(chunk);
  }
  const event = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (event.agent_id) return;
  const data = process.env.CLAUDE_PLUGIN_DATA;
  if (!data || !path.isAbsolute(data) || typeof event.session_id !== 'string' || !event.session_id) {
    output({systemMessage: advisory});
    return;
  }
  const directory = path.join(data, 'policy-sessions');
  const marker = path.join(directory, createHash('sha256').update(event.session_id).digest('hex'));
  switch (event.hook_event_name) {
    case 'PostToolUse':
      if (event.tool_name !== 'Skill' || !profileSkills.has(event.tool_input?.skill)) return;
      break;
    case 'UserPromptExpansion':
      if (event.expansion_type !== 'slash_command' || event.command_source !== 'plugin' ||
          !profileSkills.has(event.command_name)) return;
      break;
    case 'PreToolUse':
      if (!editTools.has(event.tool_name)) return;
      await mkdir(directory, {recursive:true, mode:0o700});
      try {
        await access(marker);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        await access(directory, constants.W_OK);
        output({hookSpecificOutput: {
          hookEventName: 'PreToolUse', permissionDecision: 'deny',
          permissionDecisionReason: 'Use the Skill tool with epti:policy or the requested epti:fast, epti:standard or epti:deep profile, then retry this edit. If skills are unavailable, report the limitation.'
        }});
      }
      return;
    case 'SessionEnd':
      await unlink(marker).catch(error => { if (error.code !== 'ENOENT') throw error; });
      return;
    default:
      return;
  }
  await mkdir(directory, {recursive:true, mode:0o700});
  await writeFile(marker, '', {mode:0o600});
}

await check().catch(() => output({systemMessage: advisory}));
