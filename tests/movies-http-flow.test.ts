// @vitest-environment node
import axios from 'axios';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import movies from '../api/movies.js';
import { fetchMovies } from '../src/services/movieService.js';

// Synthetic fixture only. Never use a real credential in this test.
const TEST_TOKEN = 'react4-http-fixture-not-a-real-tmdb-token';
const nativeFetch = globalThis.fetch;
const originalBaseURL = axios.defaults.baseURL;
const originalProxy = axios.defaults.proxy;
interface CapturedRequest {
  url: string;
  headers: IncomingHttpHeaders;
  method: string | undefined;
}
let api: Server;
let mockTmdb: Server;
let clientRequests: CapturedRequest[];
let upstreamRequests: CapturedRequest[];
let upstreamStatus: number;
let requestedUpstreamUrls: string[];

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function close(server: Server | undefined): Promise<void> {
  if (!server?.listening) return;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error ? reject(error) : resolve()));
  });
}

beforeEach(async () => {
  clientRequests = [];
  upstreamRequests = [];
  requestedUpstreamUrls = [];
  upstreamStatus = 200;
  vi.stubEnv('VITE_TMDB_TOKEN', '');
  vi.stubEnv('TMDB_API_READ_TOKEN', TEST_TOKEN);
  mockTmdb = createServer((req, res) => {
    upstreamRequests.push({
      url: req.url!,
      headers: req.headers,
      method: req.method,
    });
    const url = new URL(req.url!, 'http://mock.invalid');
    res.setHeader('Content-Type', 'application/json');
    // The mock enforces authentication; a missing bearer cannot produce a false pass.
    res.statusCode =
      req.headers.authorization === `Bearer ${TEST_TOKEN}`
        ? upstreamStatus
        : 401;
    res.end(
      JSON.stringify(
        res.statusCode === 200
          ? {
              page: Number(url.searchParams.get('page')),
              total_pages: 3,
              total_results: 60,
              results: [
                {
                  id: 42,
                  title: 'HTTP fixture movie',
                  overview: '',
                  release_date: '',
                  vote_average: 7,
                  poster_path: null,
                  backdrop_path: null,
                },
              ],
              private_debug: TEST_TOKEN,
            }
          : { status_message: TEST_TOKEN },
      ),
    );
  });
  const mockOrigin = await listen(mockTmdb);
  // Test-only transport rerouting: both hops use real loopback HTTP sockets.
  // The production URL/headers are captured unchanged; no public TMDB call occurs.
  vi.stubGlobal('fetch', (async (input, init) => {
    const url = new URL(String(input));
    requestedUpstreamUrls.push(url.href);
    if (
      url.origin + url.pathname !==
      'https://api.themoviedb.org/3/search/movie'
    ) {
      throw new Error('Unexpected upstream target');
    }
    return nativeFetch(new URL(url.pathname + url.search, mockOrigin), init);
  }) satisfies typeof fetch);
  api = createServer((req, res) => {
    clientRequests.push({
      url: req.url!,
      headers: req.headers,
      method: req.method,
    });
    void movies(req, res);
  });
  // Node needs an absolute base URL; fetchMovies and axios are otherwise real.
  axios.defaults.baseURL = await listen(api);
  axios.defaults.proxy = false;
});

afterEach(async () => {
  await Promise.all([close(api), close(mockTmdb)]);
  axios.defaults.baseURL = originalBaseURL;
  axios.defaults.proxy = originalProxy;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe('real HTTP: fetchMovies -> API handler -> mock TMDB', () => {
  it('authenticates only the server hop and returns page data without the token', async () => {
    const result = await fetchMovies({ query: 'Batman & Robin', page: 2 });
    expect(clientRequests).toHaveLength(1);
    expect(clientRequests[0].method).toBe('GET');
    const clientUrl = new URL(clientRequests[0].url, axios.defaults.baseURL);
    expect(clientUrl.pathname).toBe('/api/movies');
    expect(Object.fromEntries(clientUrl.searchParams)).toEqual({
      query: 'Batman & Robin',
      page: '2',
    });
    expect(clientRequests[0].headers.authorization).toBeUndefined();
    expect(JSON.stringify(clientRequests)).not.toContain(TEST_TOKEN);
    expect(requestedUpstreamUrls).toHaveLength(1);
    const target = new URL(requestedUpstreamUrls[0]);
    expect(target.origin + target.pathname).toBe(
      'https://api.themoviedb.org/3/search/movie',
    );
    expect(target.href).not.toContain(TEST_TOKEN);
    expect(upstreamRequests).toHaveLength(1);
    expect(upstreamRequests[0].method).toBe('GET');
    expect(upstreamRequests[0].headers.authorization).toBe(
      `Bearer ${TEST_TOKEN}`,
    );
    const upstreamUrl = new URL(upstreamRequests[0].url, 'http://mock.invalid');
    expect(upstreamUrl.pathname).toBe('/3/search/movie');
    expect(Object.fromEntries(upstreamUrl.searchParams)).toEqual({
      query: 'Batman & Robin',
      page: '2',
      include_adult: 'false',
    });
    expect(result).toMatchObject({
      page: 2,
      total_pages: 3,
      total_results: 60,
      results: [{ id: 42, title: 'HTTP fixture movie' }],
    });
    expect(JSON.stringify(result)).not.toContain(TEST_TOKEN);
    expect(result).not.toHaveProperty('private_debug');
  });

  it('keeps upstream authentication errors out of the client response', async () => {
    upstreamStatus = 401;
    const error = await fetchMovies({ query: 'Batman', page: 1 }).catch(
      (cause: unknown) => cause,
    );
    expect(axios.isAxiosError(error)).toBe(true);
    if (!axios.isAxiosError(error)) throw new Error('Expected an HTTP error');
    expect(error.response?.status).toBe(502);
    expect(error.response?.data).toEqual({
      error: 'Movie search is temporarily unavailable',
    });
    expect(JSON.stringify(error.response?.data)).not.toContain(TEST_TOKEN);
    expect(upstreamRequests).toHaveLength(1);
    expect(upstreamRequests[0].headers.authorization).toBe(
      `Bearer ${TEST_TOKEN}`,
    );
    expect(clientRequests[0].headers.authorization).toBeUndefined();
  });

  it('fails closed without a server token and sends no upstream request', async () => {
    vi.stubEnv('TMDB_API_READ_TOKEN', '');
    await expect(
      fetchMovies({ query: 'Batman', page: 1 }),
    ).rejects.toMatchObject({
      response: {
        status: 503,
        data: { error: 'Movie search is not configured' },
      },
    });
    expect(clientRequests).toHaveLength(1);
    expect(clientRequests[0].headers.authorization).toBeUndefined();
    expect(requestedUpstreamUrls).toHaveLength(0);
    expect(upstreamRequests).toHaveLength(0);
  });
});
