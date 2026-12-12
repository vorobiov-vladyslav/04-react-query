import axios, { type AxiosResponse } from 'axios';
import type { MovieSearchResponse } from '../types/movie';

export interface FetchMoviesParams {
  query: string;
  page: number;
  signal?: AbortSignal;
}

const MOVIE_SEARCH_URL = '/api/movies';

export async function fetchMovies({
  query,
  page,
  signal,
}: FetchMoviesParams): Promise<MovieSearchResponse> {
  const response: AxiosResponse<MovieSearchResponse> =
    await axios.get<MovieSearchResponse>(MOVIE_SEARCH_URL, {
      params: {
        query,
        page,
      },
      headers: {
        accept: 'application/json',
      },
      signal,
    });

  return response.data;
}
