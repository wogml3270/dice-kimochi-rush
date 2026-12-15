import { defineConfig } from 'vitest/config';

export default defineConfig({
  // 샌드박스 환경에 'localhost' 호스트 매핑이 없어 127.0.0.1로 고정한다.
  server: { host: '127.0.0.1' },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
  },
});
