const { defineConfig } = require('@playwright/test');

const app = (dir, port, env) => ({
  command: `node build.mjs && npx esbuild --servedir=${dir} --serve=127.0.0.1:${port} --log-level=warning`,
  cwd: '..',
  env,
  url: `http://127.0.0.1:${port}`,
});

module.exports = defineConfig({
  testDir: '.',
  timeout: 60_000,
  forbidOnly: !!process.env.CI,
  use: {
    locale: 'en-US',
    timezoneId: 'Europe/Amsterdam',
    serviceWorkers: 'block',
    // No request can leave this computer.
    launchOptions: { args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost'] },
  },
  projects: [
    { name: 'stub', testIgnore: 'remotestorage.spec.cjs', use: { baseURL: 'http://127.0.0.1:8330' } },
    { name: 'real rs.js', testMatch: 'remotestorage.spec.cjs', use: { baseURL: 'http://127.0.0.1:8331' } },
  ],
  webServer: [
    // RS_STUB replaces rs.js with rs-stub/, see build.mjs.
    app('dist-stub', 8330, { RS_STUB: '1' }),
    app('dist', 8331, {}),
    { command: 'node rs-stub/storage-server.cjs 8332', url: 'http://127.0.0.1:8332' },
  ],
});
