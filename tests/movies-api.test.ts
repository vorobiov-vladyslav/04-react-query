// @vitest-environment node
import { createServer, request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import movies from '../api/movies.js';

let server: ReturnType<typeof createServer>;
let origin: string;
const upstream = vi.fn<typeof fetch>();

beforeEach(async () => {
  upstream.mockReset();
  vi.stubGlobal('fetch', upstream);
  vi.stubEnv('TMDB_API_READ_TOKEN', 'fixture-server-only');
  server = createServer((req, res) => {
    void movies(req, res);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function call(
  path: string,
  method = 'GET',
): Promise<{
  status: number | undefined;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}> {
  return new Promise((resolve, reject) => {
    const req = request(new URL(path, origin), { method }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (part: Buffer) => chunks.push(part));
      res.on('end', () =>
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString(),
        }),
      );
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end();
  });
}

describe('server-only movie search function', () => {
  it('forwards only the fixed search GET and returns public movie fields without the credential', async () => {
    upstream.mockResolvedValue(
      Response.json({
        page: 2,
        total_pages: 520,
        total_results: 10400,
        results: [
          {
            id: 1,
            title: 'Movie',
            overview: '',
            release_date: '',
            vote_average: 2,
            poster_path: null,
            extra: 'fixture-server-only',
          },
        ],
        credential: 'fixture-server-only',
      }),
    );
    const result = await call('/api/movies?query=Batman%20%26%20Robin&page=2');
    expect(result.status).toBe(200);
    expect(result.headers['cache-control']).toContain('s-maxage=120');
    const address = new URL(upstream.mock.calls[0][0] as URL);
    expect(address.origin + address.pathname).toBe(
      'https://api.themoviedb.org/3/search/movie',
    );
    expect(Object.fromEntries(address.searchParams)).toEqual({
      query: 'Batman & Robin',
      page: '2',
      include_adult: 'false',
    });
    expect(upstream.mock.calls[0][1]).toMatchObject({
      method: 'GET',
      redirect: 'error',
      headers: { Authorization: 'Bearer fixture-server-only' },
      signal: expect.any(AbortSignal),
    });
    expect(result.body).not.toMatch(/fixture-server-only|credential|extra/);
    expect(JSON.parse(result.body)).toMatchObject({
      page: 2,
      total_pages: 500,
      results: [{ title: 'Movie' }],
    });
  });

  it.each([
    '/api/movies?query=%20&page=1',
    '/api/movies?query=batman&page=0',
    '/api/movies?query=batman&page=501',
    '/api/movies?query=batman&page=2.5',
    '/api/movies?query=batman&page=1&page=2',
    '/api/movies?query=batman&page=1&include_adult=true',
    '/api/movies?query=batman',
  ])(
    'rejects malformed query or page without calling upstream: %s',
    async (url) => {
      const result = await call(url);
      expect(result.status).toBe(400);
      expect(result.headers['cache-control']).toBe('no-store');
      expect(upstream).not.toHaveBeenCalled();
    },
  );

  it('does not accept writes', async () => {
    const result = await call('/api/movies?query=batman&page=1', 'POST');
    expect(result.status).toBe(405);
    expect(result.headers.allow).toBe('GET');
    expect(upstream).not.toHaveBeenCalled();
  });

  it('fails closed without a server token', async () => {
    vi.stubEnv('TMDB_API_READ_TOKEN', '');
    expect((await call('/api/movies?query=batman&page=1')).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });

  it('keeps upstream authentication errors private', async () => {
    upstream.mockResolvedValue(
      new Response('fixture-server-only', { status: 401 }),
    );
    const result = await call('/api/movies?query=batman&page=1');
    expect(result.status).toBe(502);
    expect(result.body).not.toContain('fixture-server-only');
    expect(result.headers['cache-control']).toBe('no-store');
  });

  it('preserves a successful empty response instead of treating it as an error', async () => {
    upstream.mockResolvedValue(
      Response.json({ results: [], total_pages: 0, total_results: 0 }),
    );
    const result = await call('/api/movies?query=none&page=1');
    expect(result.status).toBe(200);
    expect(JSON.parse(result.body)).toMatchObject({
      results: [],
      total_pages: 0,
    });
  });
});
