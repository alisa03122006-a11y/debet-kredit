// Запускает сервер (порт 3001) и клиент Vite (порт 5173) одной командой.
// Без внешних зависимостей: работает и в Windows, и в macOS/Linux.
import { spawn } from 'node:child_process';

const tasks = [
  { name: 'server', color: '\x1b[35m', args: ['run', 'dev', '-w', 'server'] },
  { name: 'client', color: '\x1b[36m', args: ['run', 'dev', '-w', 'client'] },
];

const reset = '\x1b[0m';
const children = [];
let shuttingDown = false;

function prefixLines(prefix, chunk) {
  return chunk
    .toString()
    .split(/\r?\n/)
    .filter((line, i, arr) => !(i === arr.length - 1 && line === ''))
    .map((line) => `${prefix} ${line}`)
    .join('\n') + '\n';
}

for (const task of tasks) {
  const child = spawn('npm', task.args, {
    stdio: ['inherit', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
    env: { ...process.env, FORCE_COLOR: '1' },
  });
  const prefix = `${task.color}[${task.name}]${reset}`;
  child.stdout.on('data', (d) => process.stdout.write(prefixLines(prefix, d)));
  child.stderr.on('data', (d) => process.stderr.write(prefixLines(prefix, d)));
  child.on('exit', (code) => {
    if (!shuttingDown) {
      console.log(`${prefix} процесс завершился с кодом ${code}`);
      shutdown(code ?? 1);
    }
  });
  children.push(child);
}

function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
  setTimeout(() => process.exit(code), 300);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
