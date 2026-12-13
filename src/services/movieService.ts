import axios, { type AxiosResponse } from 'axios';
import type { Movie } from '../types/movie.js';

export interface MovieSearchResponse {
  page: number;
  results: Movie[];
  total_pages: number;
  total_results: number;
}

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
