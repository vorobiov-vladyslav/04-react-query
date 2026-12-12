import axios, { type AxiosResponse } from 'axios';
import type { MovieSearchResponse } from '../types/movie';

export interface FetchMoviesParams {
  query: string;
  page: number;
  signal?: AbortSignal;
}

const TMDB_SEARCH_URL = 'https://api.themoviedb.org/3/search/movie';

export async function fetchMovies({
  query,
  page,
  signal,
}: FetchMoviesParams): Promise<MovieSearchResponse> {
  const token = import.meta.env.VITE_TMDB_TOKEN;

  const response: AxiosResponse<MovieSearchResponse> =
    await axios.get<MovieSearchResponse>(TMDB_SEARCH_URL, {
      params: {
        query,
        page,
      },
      headers: {
        Authorization: `Bearer ${token}`,
        accept: 'application/json',
      },
      signal,
    });

  return response.data;
}
