/**
 * AgentIDE — Live Demo Runner (self-contained)
 * Runs the daemon + agent loop + shows real-time output in the terminal.
 */
const net  = require('net');
const path = require('path');

// Ensure workspace dirs exist
const fs = require('fs');
const dbDir = path.join(__dirname, '..', '.workspace', 'agentide', 'db');
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
const reportsDir = path.join(__dirname, '..', '.workspace', 'agentide', 'reports');
if (!fs.existsSync(reportsDir)) fs.mkdirSync(reportsDir, { recursive: true });

const { AgentDaemon } = require('../packages/agent-core/src/daemon');

const DAEMON_PORT = 49002;
const WORKSPACE   = path.resolve(__dirname, '..');

// ── Pretty print helpers ─────────────────────────────────────────────────────
const C = {
  reset:  '\x1b[0m',
  bold:   '\x1b[1m',
  dim:    '\x1b[2m',
  cyan:   '\x1b[36m',
  green:  '\x1b[32m',
  red:    '\x1b[31m',
  yellow: '\x1b[33m',
  blue:   '\x1b[34m',
  magenta:'\x1b[35m',
  white:  '\x1b[37m',
  gray:   '\x1b[90m',
};

function banner(text, color = C.cyan) {
  const line = '═'.repeat(52);
  console.log(color + '╔' + line + '╗' + C.reset);
  const pad = Math.max(0, 52 - text.length);
  const lp  = Math.floor(pad / 2);
  const rp  = pad - lp;
  console.log(color + '║' + ' '.repeat(lp) + text + ' '.repeat(rp) + '║' + C.reset);
  console.log(color + '╚' + line + '╝' + C.reset);
}

function box(label, text, color = C.gray) {
  console.log(color + '│ ' + C.reset + C.bold + label + C.reset + ' ' + text);
}

// ── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log('\n');
  banner('  AGENTIDE  —  Autonomous Coding Demo  ', C.cyan);
  console.log('');
  console.log(C.dim + '  Local-First · VS Code Fork · Electron Desktop IDE' + C.reset);
  console.log('');

  // Start daemon
  const daemon = new AgentDaemon(DAEMON_PORT, WORKSPACE, path.join(dbDir, '..'));
  await daemon.start();
  console.log(C.green + '✔  AgentIDE Daemon started on port ' + DAEMON_PORT + C.reset + '\n');

  // Connect client
  await new Promise((resolve, reject) => {
    const client = new net.Socket();
    let buf = '';

    client.connect(DAEMON_PORT, '127.0.0.1', () => {
      console.log(C.green + '✔  Client connected to daemon\n' + C.reset);

      // Grant permissions
      client.write(JSON.stringify({
        command: 'permissions',
        permissions: {
          workspace_read: true,
          workspace_write: true,
          shell_execute: true,
          git_commit: true,
          internet_access: false,
        },
      }) + '\n');

      // Display goal
      const goal = 'Build BFS in Python';
      console.log(C.magenta + C.bold + '  USER GOAL: ' + C.reset + C.bold + '"' + goal + '"' + C.reset);
      console.log(C.dim   + '  The agent will plan → generate code → review → execute → self-debug\n' + C.reset);

      // Launch task after short delay
      setTimeout(() => {
        client.write(JSON.stringify({
          command:       'start',
          goal:          goal,
          targetFile:    'app.py',
          maxIterations: 3,
        }) + '\n');
      }, 300);
    });

    // Receive packets
    client.on('data', (chunk) => {
      buf += chunk.toString();
      const lines = buf.split('\n');
      buf = lines.pop() || '';

      lines.forEach((line) => {
        if (!line.trim()) return;
        let p;
        try { p = JSON.parse(line); } catch { return; }

        switch (p.type) {
          // ── Status updates ──────────────────────────────────────────────────
          case 'status': {
            const icons = {
              planning:  '🧠',
              coding:    '⚙️ ',
              reviewing: '🔍',
              executing: '🚀',
              debugging: '🐛',
              idle:      '✅',
            };
            const icon = icons[p.data.state] || '⏳';
            const step = p.data.currentStep ? C.dim + ' › ' + p.data.currentStep + C.reset : '';
            console.log(C.yellow + '[' + icon + ' STATUS] ' + C.bold + p.data.state.toUpperCase() + C.reset + step);
            break;
          }

          // ── Trace events ────────────────────────────────────────────────────
          case 'trace': {
            const tMap = {
              plan:    [C.blue,    '📋'],
              edit:    [C.magenta, '✏️ '],
              success: [C.green,   '✅'],
              failure: [C.red,     '❌'],
              repair:  [C.yellow,  '🔧'],
            };
            const [tc, ti] = tMap[p.data.type] || [C.white, '•'];
            console.log(tc + '[' + ti + ' TRACE ' + p.data.type.toUpperCase() + '] ' + C.bold + p.data.title + C.reset);
            console.log(C.gray + '    ' + p.data.description + C.reset);
            if (p.data.details) {
              const detail = p.data.details.trim().split('\n').slice(0, 8).join('\n    ');
              console.log(C.gray + '    ' + detail + C.reset);
            }
            console.log('');
            break;
          }

          // ── Iteration cards ─────────────────────────────────────────────────
          case 'iteration': {
            const ok = p.data.isSuccess;
            const color = ok ? C.green : C.red;
            const label = ok ? '✅ SUCCESS' : '❌ FAILED';
            console.log(color + '┌─ ATTEMPT ' + p.data.iteration + '  ' + label + '  ' + '─'.repeat(30) + C.reset);
            console.log(C.white + '│  Plan: ' + p.data.plan + C.reset);

            if (p.data.codeChanges) {
              console.log(C.green + '│  ── Generated Code ──────────────────────────────' + C.reset);
              const lines2 = p.data.codeChanges.trim().split('\n').slice(0, 20);
              lines2.forEach((l) => console.log(C.gray + '│    ' + l + C.reset));
            }

            if (p.data.testOutput) {
              const out = p.data.testOutput.trim().split('\n').slice(0, 5).join('\n│    ');
              console.log(C.cyan + '│  ── Execution Output ────────────────────────────' + C.reset);
              console.log(C.gray + '│    ' + out + C.reset);
            }

            if (!ok && p.data.repairStrategy) {
              console.log(C.yellow + '│  🔧 Self-Correction: ' + p.data.repairStrategy + C.reset);
            }

            console.log(color + '└' + '─'.repeat(52) + C.reset + '\n');
            break;
          }

          // ── Task finished ───────────────────────────────────────────────────
          case 'finished': {
            console.log('');
            if (p.data.success) {
              banner('  TASK COMPLETE! Agent Succeeded ✅  ', C.green);
            } else {
              banner('  Budget Exhausted — Check reports/  ', C.yellow);
            }
            console.log('');
            console.log(C.dim + '  Results saved: .workspace/agentide/reports/' + C.reset);
            console.log(C.dim + '  App file:      app.py' + C.reset);
            console.log('');

            client.destroy();
            daemon.stop().then(() => {
              console.log(C.green + '  Daemon stopped cleanly.\n' + C.reset);
              resolve();
            });
            break;
          }

          case 'cancelled': {
            console.log(C.red + '\n[CANCELLED] Task cancelled.\n' + C.reset);
            client.destroy();
            daemon.stop().then(resolve);
            break;
          }

          case 'error': {
            console.error(C.red + '[DAEMON ERROR] ' + p.data.message + C.reset);
            break;
          }
        }
      });
    });

    client.on('error', (err) => {
      console.error(C.red + 'Socket error: ' + err.message + C.reset);
      daemon.stop().then(() => reject(err));
    });

    // Safety timeout
    setTimeout(() => {
      console.log(C.yellow + '\n[TIMEOUT] Demo duration exceeded. Stopping.\n' + C.reset);
      client.destroy();
      daemon.stop().then(resolve);
    }, 60000);
  });
}

main().catch((e) => {
  console.error(C.red + 'Fatal: ' + e.message + C.reset);
  process.exit(1);
});
