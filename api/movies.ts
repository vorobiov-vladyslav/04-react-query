import type { IncomingMessage, ServerResponse } from 'node:http';
import type { MovieSearchResponse } from '../src/services/movieService.js';
import type { Movie } from '../src/types/movie.js';

const TMDB_SEARCH = 'https://api.themoviedb.org/3/search/movie';
const MAX_PAGE = 500;

function json(response: ServerResponse, status: number, body: unknown): void {
  response.statusCode = status;
  response.setHeader('Content-Type', 'application/json; charset=utf-8');
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader(
    'Cache-Control',
    status === 200 ? 'public, max-age=30, s-maxage=120' : 'no-store',
  );
  response.end(JSON.stringify(body));
}

function toMovie(value: unknown): Movie | null {
  if (!value || typeof value !== 'object') return null;
  const movie = value as Partial<Movie>;
  if (
    typeof movie.id !== 'number' ||
    typeof movie.title !== 'string' ||
    typeof movie.overview !== 'string' ||
    typeof movie.release_date !== 'string' ||
    typeof movie.vote_average !== 'number'
  ) {
    return null;
  }
  return {
    id: movie.id,
    title: movie.title,
    overview: movie.overview,
    release_date: movie.release_date,
    vote_average: movie.vote_average,
    poster_path:
      typeof movie.poster_path === 'string' ? movie.poster_path : null,
    backdrop_path:
      typeof movie.backdrop_path === 'string' ? movie.backdrop_path : null,
  };
}

export async function serveMovies(
  request: IncomingMessage,
  response: ServerResponse,
  token: string | undefined,
): Promise<void> {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    json(response, 405, { error: 'Method not allowed' });
    return;
  }

  const requestUrl = request.url ?? '/';
  const queryStart = requestUrl.indexOf('?');
  const params = new URLSearchParams(
    queryStart < 0 ? '' : requestUrl.slice(queryStart + 1),
  );
  const queries = params.getAll('query');
  const pages = params.getAll('page');
  const query = queries[0]?.trim();
  const pageText = pages[0] ?? '';
  const page = Number(pageText);
  if (
    queries.length !== 1 ||
    pages.length !== 1 ||
    !query ||
    query.length > 200 ||
    !/^[1-9][0-9]{0,2}$/.test(pageText) ||
    page > MAX_PAGE ||
    [...params.keys()].some((name) => name !== 'query' && name !== 'page')
  ) {
    json(response, 400, { error: 'Expected a search query and page 1–500' });
    return;
  }

  if (!token?.trim()) {
    json(response, 503, { error: 'Movie search is not configured' });
    return;
  }

  const upstreamUrl = new URL(TMDB_SEARCH);
  upstreamUrl.search = new URLSearchParams({
    query,
    page: String(page),
    include_adult: 'false',
  }).toString();

  try {
    const upstream = await fetch(upstreamUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token.trim()}`,
        accept: 'application/json',
      },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!upstream.ok) {
      json(response, upstream.status === 429 ? 503 : 502, {
        error: 'Movie search is temporarily unavailable',
      });
      return;
    }

    const raw: unknown = await upstream.json();
    if (!raw || typeof raw !== 'object') throw new Error('Invalid response');
    const data = raw as Partial<MovieSearchResponse>;
    if (
      !Array.isArray(data.results) ||
      typeof data.total_pages !== 'number' ||
      typeof data.total_results !== 'number' ||
      !Number.isSafeInteger(data.total_pages) ||
      !Number.isSafeInteger(data.total_results)
    ) {
      throw new Error('Invalid response');
    }
    const results = data.results
      .slice(0, 20)
      .map(toMovie)
      .filter((movie): movie is Movie => movie !== null);
    const payload: MovieSearchResponse = {
      page,
      results,
      total_pages: Math.max(
        0,
        Math.min(MAX_PAGE, Math.trunc(data.total_pages)),
      ),
      total_results: Math.max(0, Math.trunc(data.total_results)),
    };
    json(response, 200, payload);
  } catch {
    json(response, 502, { error: 'Movie search is temporarily unavailable' });
  }
}

export default function movies(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  return serveMovies(request, response, process.env.TMDB_API_READ_TOKEN);
}
