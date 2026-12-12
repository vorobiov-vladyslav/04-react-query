/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Connect } from 'vite';
import { serveMovies } from './api/movies.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'TMDB_');
  const localMovies: Connect.NextHandleFunction = (request, response, next) => {
    if (request.url?.split('?')[0] !== '/api/movies') {
      next();
      return;
    }
    void serveMovies(request, response, env.TMDB_API_READ_TOKEN);
  };

  return {
    plugins: [
      react(),
      {
        name: 'local-movie-api',
        configureServer: (server) => {
          server.middlewares.use(localMovies);
        },
        configurePreviewServer: (server) => {
          server.middlewares.use(localMovies);
        },
      },
    ],
    test: {
      environment: 'jsdom',
      setupFiles: './src/test/setup.ts',
      restoreMocks: true,
    },
  };
});
