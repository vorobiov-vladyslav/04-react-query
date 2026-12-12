import type { AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MOVIES, makeSearchResponse } from '../test/fixtures';
import type { MovieSearchResponse } from '../types/movie';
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
