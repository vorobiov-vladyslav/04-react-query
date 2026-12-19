# 04-react-query

Homework #4 — **React Movies with TanStack Query and pagination** for the GoIT course
«ІПЗ_5 семестр_React та клієнтська SPA-архітектура».

Assignment page: <https://www.edu.goit.global/learn/43602176/49129355/53932419/homework>
(deadline 3 December 2026, 23:45 Europe/Kyiv).

## Task

The HW3 movie search app is refactored to load TMDB search results through TanStack Query and to
paginate them with React Paginate.

- `src/main.tsx` owns the `QueryClient` and wraps the app in `QueryClientProvider`.
- `App` keeps only the submitted query, the 1-based page and the selected movie in React state. The
  request data, loading and error states come from `useQuery`.
- The query key is `['movies', query, page]`; `fetchMovies` receives the `page` parameter and returns
  the typed TMDB response, including `total_pages`.
- React Paginate receives `pageCount`, `pageRangeDisplayed={5}`, `marginPagesDisplayed={1}`,
  `onPageChange`, `forcePage`, `containerClassName`, `activeClassName`, `nextLabel="→"` and
  `previousLabel="←"`.
- Pagination renders only when `total_pages > 1`. Its styles live in `App.module.css`.
- A different search always resets to page 1 and never displays the previous query's films while the
  new request is pending.
- A failed request shows `ErrorMessage`; a successful empty response shows the
  `No movies found for your request.` toast.
- Submitting the same query again refetches it, including immediately after a visible API failure.

By default (with `VITE_TMDB_TOKEN` absent or blank), the browser calls the same-origin `/api/movies` endpoint without a TMDB credential. The server
handler in `api/movies.ts` reads `TMDB_API_READ_TOKEN` and adds `Authorization: Bearer …` to its
request to TMDB. This keeps the credential out of the browser bundle and browser requests. TMDB
can return `null` for `poster_path`/`backdrop_path`, in which case local placeholders are rendered.

## Required structure

```text
src/
  components/
    App/            App.tsx, App.module.css, App.test.tsx
    SearchBar/      SearchBar.tsx, SearchBar.module.css, SearchBar.test.tsx
    MovieGrid/      MovieGrid.tsx, MovieGrid.module.css, MovieGrid.test.tsx
    Loader/         Loader.tsx, Loader.module.css, Loader.test.tsx
    ErrorMessage/   ErrorMessage.tsx, ErrorMessage.module.css, ErrorMessage.test.tsx
    MovieModal/     MovieModal.tsx, MovieModal.module.css, MovieModal.test.tsx
  services/
    movieService.ts fetchMovies({ query, page, signal }) and MovieSearchResponse
  types/
    movie.ts        Movie interface
  utils/
    tmdbImages.ts   TMDB image URL builders + null fallbacks
  test/
    setup.ts        Vitest + jest-dom setup
    fixtures.ts     shared Movie fixtures and typed search responses
  index.css
  main.tsx
  vite-env.d.ts
```

Every component is a separate folder with a `.tsx` file and a matching `.module.css` file, exported
with `export default`. Shared component props use `interface ...Props`; event handlers are typed.

## Stack

Vite, React 19, TypeScript (strict mode), TanStack Query v5, React Paginate, axios, react-hot-toast,
modern-normalize, CSS Modules, Prettier, Vitest + React Testing Library (jsdom).

## Setup

Use Node.js 24.15 or newer in the 24.x release line.

```sh
npm ci
cp .env.example .env.local   # then paste the real TMDB "API Read Access Token"
npm run dev
```

Get the token at <https://www.themoviedb.org/settings/api> (API Read Access Token, v4 auth).
`.env.local` is git-ignored. The Vite dev and preview servers mount the same movie API handler as production.

For [Vercel](https://vercel.com/docs/functions/runtimes/node-js), select the Vite preset and Node.js 24.x.
In the project settings, set `TMDB_API_READ_TOKEN` as a server-side sensitive environment variable
for Production (and Preview only if needed), then deploy. Do not prefix it with `VITE_`.

`api/movies.ts` accepts only GET with a nonempty movie query and page 1–500. It forwards requests only
to TMDB's movie-search endpoint, keeps the bearer token on the server, omits upstream error details,
and sets a short cache lifetime on successful responses. As with any public demo, review usage and rate limits
before promoting or sharing it broadly.

## Scripts

```sh
npm run dev          # local dev server
npm run build        # type-check + production build
npm run typecheck    # tsc only
npm run test         # Vitest unit/component tests (single run)
npm run test:watch   # Vitest in watch mode
npm run preview      # preview the production build
npm run format       # format with Prettier
npm run format:check # verify formatting
```

## Implementation notes

1. `src/types/movie.ts` — `Movie`. The response `{ page, results, total_pages, total_results }`
   is defined as `MovieSearchResponse` in `src/services/movieService.ts`.
2. `src/services/movieService.ts` — typed `FetchMoviesParams` (`query`, `page`, optional `signal`)
   and a consumed `AbortSignal`. By default, with `VITE_TMDB_TOKEN` absent or blank, axios calls the
   same-origin movie endpoint and the server adds the bearer token. A configured nonblank
   `VITE_TMDB_TOKEN` enables the direct axios request to TMDB with the bearer header on the client.
3. `src/main.tsx` — a single module-scoped `QueryClient` with `staleTime` 5 minutes, `gcTime`
   10 minutes, one retry and no refetch on window focus.
4. `src/components/App/App.tsx` — `useQuery` with the query+page key. Previous page data is used as a
   placeholder only when the query matches, so page changes do not blank the screen but a new search
   never shows old-query films. When a page request fails, the cached page count keeps pagination
   usable.
5. Cancellation is observer-driven: TanStack Query's `signal` is passed to axios, and an unobserved
   superseded request is aborted without manual `cancelQueries` wiring.
6. `forcePage` is clamped to the current page count so a search reset or in-flight refetch can never
   point outside the available pages.
7. `MovieModal` is unchanged: portal rendering, focus move/trap/return, `Escape`, close button and
   backdrop click, body scroll lock.

## Tests

`npm test` runs Vitest and React Testing Library. App tests render the real `<App/>`
inside a real `QueryClientProvider` and drive the form and pagination through user-visible roles.

- `tmdbImages` — URL building, null fallbacks.
- `movieService` — endpoint without a browser bearer token, query + page params, abort signal, `total_pages` response,
  empty result, error propagation.
- `movies-api` — server-side token, fixed upstream, input checks, response filtering, and failure handling.
- `SearchBar`, `MovieGrid`, `MovieModal`, `Loader`, `ErrorMessage` — existing markup, toast, keyboard,
  focus and modal behavior.
- `App` — initial state; page-1 search; loader; failure vs empty; same-query retry after failure;
  pagination and page change; previous page kept during the next page request; new-query reset without
  stale films; observer-driven abort of a superseded request; cached-page revisit without a request;
  same-query reset from a later page; same-query refetch; pagination recovery after a page failure;
  modal keyboard open/close after pagination.

All App tests use mocked service responses and a `retry: false` test `QueryClient`; no network or
token is needed.

## Verification

Run `npm ci`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run format:check`.
Tests use synthetic TMDB responses, so they do not need a token. To verify a configured deployment,
open it while signed out, search for a movie with multiple result pages, open page 2, start a new search,
and check a no-results query.

## Optional direct mode for the educational checker

The original project used the variable `VITE_TMDB_TOKEN` (commit `f13417a`).
When it is nonblank, `fetchMovies` in `src/services/movieService.ts` makes a direct,
explicitly typed axios GET to `https://api.themoviedb.org/3/search/movie` with
`params: { query, page }` and `Authorization: Bearer ${import.meta.env.VITE_TMDB_TOKEN}`.
It returns `response.data`, keeps the imported `Movie` interface, and forwards the abort signal.
Direct mode does not call or require `/api/movies`; a direct request failure propagates to the app.
When the variable is absent, empty or whitespace-only, the existing same-origin server path is used.

**A configured `VITE_` value becomes visible in the browser bundle and request headers.**
This optional mode is only for an isolated educational run with a separate, explicitly permitted
token. Do not use a production credential or assume `.env.local` hides a value from the browser.
[Vite documents this exposure](https://vite.dev/guide/env-and-mode#env-variables).
Both values in `.env.example` are intentionally empty. No usable token is committed.
The server mode remains the default; do not enable direct mode in a shared deployment.

This branch implements the stated Task 2 behavior; **the LMS checker has not been run and passing
it is not confirmed**. No guess about the checker's internal implementation is treated as a criterion.
Tests use a clearly synthetic marker and mocked/intercepted requests, never a real TMDB credential.

```sh
npm test -- src/services/movieService.test.ts
```

The focused tests check direct URL, explicit bearer header, query/page, response data, abort signal,
blank/absent-token fallback and direct-error propagation without a server request. The pre-existing
application tests continue to check search, pagination, reset and error behavior.
