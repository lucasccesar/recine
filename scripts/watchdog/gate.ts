import { latestSlot, slotById } from './schedule.ts';
import { chooseWorkflowMode, programming, readPublished } from './programming.ts';
import { readCatalog } from '../pages/state.ts';

async function main(): Promise<void> {
  const [requested, cron, created] = process.argv.slice(2);
  const slot = requested ? slotById(requested) : latestSlot(Date.parse(created), cron);
  const { schedule } = await readCatalog('public/data/real');
  const published = await readPublished().catch(() => undefined);
  const mode = chooseWorkflowMode(slot, Date.now(), programming(schedule.update), published);
  console.log(mode);
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : 'Falha na verificação da coleta');
  process.exitCode = 1;
});
