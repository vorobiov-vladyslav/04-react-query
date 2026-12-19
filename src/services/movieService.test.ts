import type { AxiosResponse } from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MOVIES, makeSearchResponse } from '../test/fixtures';
import type { MovieSearchResponse } from './movieService';
import { fetchMovies } from './movieService';

const { getMock } = vi.hoisted(() => ({ getMock: vi.fn() }));

vi.mock('axios', () => ({
  default: { get: getMock },
}));

const axiosResponse = (
  data: MovieSearchResponse,
): AxiosResponse<MovieSearchResponse> =>
  ({ data }) as AxiosResponse<MovieSearchResponse>;

describe('fetchMovies', () => {
  beforeEach(() => {
    getMock.mockReset();
    vi.stubEnv('VITE_TMDB_TOKEN', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('sends the direct TMDB bearer, query, page and abort signal when explicitly configured', async () => {
    vi.stubEnv('VITE_TMDB_TOKEN', 'react4-direct-fixture-not-a-real-token');
    const payload = makeSearchResponse(MOVIES, { page: 2, total_pages: 7 });
    getMock.mockResolvedValue(axiosResponse(payload));
    const controller = new AbortController();

    const response = await fetchMovies({
      query: 'Batman & Robin',
      page: 2,
      signal: controller.signal,
    });

    expect(response).toBe(payload);
    expect(getMock).toHaveBeenCalledExactlyOnceWith(
      'https://api.themoviedb.org/3/search/movie',
      {
        params: { query: 'Batman & Robin', page: 2 },
        headers: {
          accept: 'application/json',
          Authorization: 'Bearer react4-direct-fixture-not-a-real-token',
        },
        signal: controller.signal,
      },
    );
  });

  it.each([undefined, '', '   '])(
    'uses same-origin fallback for an absent or blank VITE token (%s)',
    async (token) => {
      vi.stubEnv('VITE_TMDB_TOKEN', token);
      getMock.mockResolvedValue(axiosResponse(makeSearchResponse(MOVIES)));

      await fetchMovies({ query: 'batman', page: 1 });

      expect(getMock).toHaveBeenCalledExactlyOnceWith('/api/movies', {
        params: { query: 'batman', page: 1 },
        headers: { accept: 'application/json' },
        signal: undefined,
      });
    },
  );

  it('propagates direct TMDB errors without silently requiring the server fallback', async () => {
    vi.stubEnv('VITE_TMDB_TOKEN', 'react4-direct-fixture-not-a-real-token');
    const error = new Error('mock authentication failure');
    getMock.mockRejectedValue(error);

    await expect(fetchMovies({ query: 'batman', page: 1 })).rejects.toBe(error);
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getMock.mock.calls[0][0]).toBe(
      'https://api.themoviedb.org/3/search/movie',
    );
  });

  it('requests the same-origin movie search endpoint without a browser token', async () => {
    const payload = makeSearchResponse(MOVIES, {
      page: 2,
      total_pages: 7,
      total_results: 140,
    });
    getMock.mockResolvedValue(axiosResponse(payload));

    const response = await fetchMovies({ query: 'batman', page: 2 });

    expect(response).toEqual(payload);
    expect(response.total_pages).toBe(7);
    expect(getMock).toHaveBeenCalledTimes(1);
    expect(getMock).toHaveBeenCalledWith(
      '/api/movies',
      expect.objectContaining({
        params: { query: 'batman', page: 2 },
        headers: {
          accept: 'application/json',
        },
      }),
    );
  });

  it('passes the abort signal to axios', async () => {
    getMock.mockResolvedValue(
      axiosResponse(makeSearchResponse([], { total_pages: 0 })),
    );
    const abortController = new AbortController();

    await fetchMovies({
      query: 'batman',
      page: 1,
      signal: abortController.signal,
    });

    expect(getMock.mock.calls[0][1].signal).toBe(abortController.signal);
  });

  it('returns the typed response, including total_pages, for an empty result', async () => {
    const payload = makeSearchResponse([], {
      total_pages: 0,
      total_results: 0,
    });
    getMock.mockResolvedValue(axiosResponse(payload));

    await expect(fetchMovies({ query: 'nothing', page: 1 })).resolves.toEqual(
      payload,
    );
  });

  it('rejects when the HTTP request fails', async () => {
    getMock.mockRejectedValue(new Error('network down'));

    await expect(fetchMovies({ query: 'batman', page: 1 })).rejects.toThrow(
      'network down',
    );
  });
});
