const net = require('net');
const readline = require('readline');

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

const PORT = 49000;
const HOST = '127.0.0.1';

console.log('\x1b[36m=========================================\x1b[0m');
console.log('\x1b[36m         AGENTIDE INTERACTIVE CLIENT      \x1b[0m');
console.log('\x1b[36m=========================================\x1b[0m');

const client = new net.Socket();

client.connect(PORT, HOST, () => {
    console.log('\x1b[32m✔ Connected to AgentIDE Daemon successfully!\x1b[0m');
    console.log('You can now issue goals to the autonomous coding agent.');
    promptGoal();
});

let dataBuffer = '';

client.on('data', (chunk) => {
    dataBuffer += chunk.toString();
    if (dataBuffer.endsWith('\n')) {
        const packets = dataBuffer.trim().split('\n');
        dataBuffer = '';
        for (const p of packets) {
            try {
                const packet = JSON.parse(p);
                handlePacket(packet);
            } catch (e) {
                // Ignore parsing warnings
            }
        }
    }
});

client.on('close', () => {
    console.log('\n\x1b[31m✖ Connection to daemon closed. Exiting.\x1b[0m');
    process.exit(0);
});

client.on('error', (err) => {
    console.log('\n\x1b[31m✖ Socket Error:\x1b[0m', err.message);
    console.log('Please ensure the daemon is running in another terminal tab:');
    console.log('  \x1b[33mnode packages/agent-core/src/daemon.js\x1b[0m');
    process.exit(1);
});

function promptGoal() {
    rl.question('\nEnter Goal (e.g. "Build stack in Python"): ', (goal) => {
        if (!goal.trim()) {
            promptGoal();
            return;
        }

        rl.question('Target File (default app.py): ', (file) => {
            const targetFile = file.trim() || 'app.py';

            console.log(`\n\x1b[35m[CLIENT] Dispatching task: "${goal}" to target: [${targetFile}]...\x1b[0m`);
            
            // Set shell execution permission on daemon to let sandbox run
            const permPacket = {
                command: 'permissions',
                permissions: {
                    workspace_read: true,
                    workspace_write: true,
                    shell_execute: true,
                    git_commit: true,
                    internet_access: false
                }
            };
            client.write(JSON.stringify(permPacket) + '\n');

            const startPacket = {
                command: 'start',
                goal: goal,
                targetFile: targetFile,
                maxIterations: 5
            };
            client.write(JSON.stringify(startPacket) + '\n');
        });
    });
}

function handlePacket(packet) {
    const type = packet.type;
    const data = packet.data;

    switch (type) {
        case 'status':
            console.log(`\x1b[33m[STATUS] state:\x1b[0m ${data.state.toUpperCase()}${data.currentStep ? ` | Step: ${data.currentStep}` : ''}`);
            break;
        case 'trace':
            console.log(`\x1b[34m[TRACE]\x1b[0m \x1b[1m${data.title}\x1b[22m: ${data.description}`);
            if (data.details) {
                console.log(`\x1b[37m${data.details}\x1b[0m`);
            }
            break;
        case 'iteration':
            console.log(`\n\x1b[35m[ATTEMPT ${data.iteration}]\x1b[0m Plan: ${data.plan}`);
            if (data.codeChanges) {
                console.log('\x1b[32mApplied code diff:\x1b[0m', data.codeChanges);
            }
            if (data.testOutput) {
                console.log('\x1b[37mSandbox output:\x1b[0m', data.testOutput);
            }
            if (data.repairStrategy) {
                console.log('\x1b[31mSelf-Debugging Strategy:\x1b[0m', data.repairStrategy);
            }
            break;
        case 'finished':
            console.log(`\n\x1b[32m[FINISHED] Loop ended. Task resolved:\x1b[0m \x1b[1m${data.success}\x1b[22m`);
            promptGoal();
            break;
        case 'cancelled':
            console.log('\n\x1b[31m[CANCELLED] Task cancelled.\x1b[0m');
            promptGoal();
            break;
        case 'error':
            console.log('\n\x1b[31m[DAEMON ERROR]\x1b[0m', data.message);
            promptGoal();
            break;
    }
}
