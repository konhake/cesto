import { defineConfig } from 'vitest/config';

// Testes da lógica pura (shared/ e scraper/). Os testes Angular correm com `ng test`.
export default defineConfig({
  test: {
    include: ['shared/**/*.test.ts', 'scraper/**/*.test.ts'],
    environment: 'node',
  },
});
