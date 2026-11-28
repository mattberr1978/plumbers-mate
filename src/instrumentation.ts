export async function register() {
  // Written this way so Next drops the Node-only code from its edge bundle.
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentation-node');
  }
}
