import { fileURLToPath } from 'node:url';
import { loadEnvFile } from 'node:process';
import { resolve } from 'node:path';
import { exportState, restoreState } from './state.ts';
import { preparePublication, stageSite } from './publish.ts';

const root = fileURLToPath(new URL('../../', import.meta.url));
const [command, argument, extra] = process.argv.slice(2);

async function main(): Promise<string> {
  // O segredo, se disponível, serve também para detectar sua inclusão acidental nos arquivos.
  try {
    loadEnvFile(resolve(root, '.env'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  if (command === 'export' && argument && !extra) return exportState(root, resolve(argument));
  if (command === 'restore' && argument && !extra) return restoreState(resolve(argument), root);
  if (command === 'stage' && argument && !extra) return stageSite(root, resolve(argument));
  if (command === 'prepare' && (argument === 'collect' || argument === 'deploy') && !extra) {
    return preparePublication(root, argument === 'collect', process.env['GITHUB_STEP_SUMMARY']);
  }
  throw new Error('Uso: pages:state -- export|restore|stage <diretório> ou prepare <collect|deploy>');
}

main().then(snapshot => console.log(snapshot)).catch(error => {
  // Mensagens detalhadas de validação nunca são enviadas aos logs do runner.
  console.error(error instanceof Error && error.name === 'Error' ? error.message : 'Falha na validação do catálogo ou do estado.');
  process.exitCode = 1;
});
