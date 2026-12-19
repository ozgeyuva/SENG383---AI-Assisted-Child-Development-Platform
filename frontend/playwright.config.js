import { defineConfig} from '@playwright/test';

export default defineConfig({
    testDir: './e2e',
    testMatch: '**/*.e2e.js',
    // Existing acceptance files share synthetic seed accounts and one API process.
    workers: 1,
    reporter: [['list'], ['html', { open: 'never' }]],
    use: {
        baseURL: 'http://127.0.0.1:5174',
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
    },
    webServer: [
        {
            command: 'node ../backend/e2e-server.js',
            port: 3100,
            reuseExistingServer: false,
        },
        {
            command: 'npm run dev -- --host 127.0.0.1 --port 5174 --strictPort',
            url: 'http://127.0.0.1:5174',
            env: {
                E2E_API_URL: 'http://127.0.0.1:3100'
            },
            reuseExistingServer: false,
        },
    ],
})
