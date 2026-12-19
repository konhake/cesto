import { defineConfig } from 'vitest/config';

// Testes das regras do Firestore contra o emulador. Correm com: npm run test:rules
export default defineConfig({
  test: {
    include: ['firestore-tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 20000,
    hookTimeout: 30000,
    fileParallelism: false,
  },
});
