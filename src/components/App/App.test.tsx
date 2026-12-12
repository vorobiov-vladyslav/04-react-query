import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchMovies } from '../../services/movieService';
import {
  BATMAN_BEGINS,
  MOVIES,
  MOVIE_WITHOUT_IMAGES,
  THE_BATMAN,
  THE_DARK_KNIGHT,
  makeSearchResponse,
} from '../../test/fixtures';
import type { MovieSearchResponse } from '../../types/movie';
import App from './App';

const { toastError } = vi.hoisted(() => ({ toastError: vi.fn() }));

vi.mock('react-hot-toast', () => ({
  toast: { error: toastError },
  Toaster: () => null,
}));

vi.mock('../../services/movieService', () => ({
  fetchMovies: vi.fn(),
}));

const fetchMoviesMock = vi.mocked(fetchMovies);

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });

  return { promise, resolve, reject };
}

let activeClient: QueryClient | undefined;

function renderApp(): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        staleTime: Infinity,
        gcTime: Infinity,
      },
    },
  });
  activeClient = queryClient;

  render(
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>,
  );

  return queryClient;
}

function submitSearch(query: string): void {
  fireEvent.change(screen.getByPlaceholderText('Search movies...'), {
    target: { value: query },
  });
  fireEvent.submit(
    screen.getByRole('button', { name: 'Search' }).closest('form')!,
  );
}

const flushPromises = (): Promise<void> =>
  act(async () => {
    await Promise.resolve();
  });

const pagination = (): HTMLElement =>
  screen.getByRole('navigation', { name: 'Pagination' });

const clickPage = (page: number): void => {
  fireEvent.click(
    within(pagination()).getByRole('button', {
      name: new RegExp(`^Page ${page}( |$)`),
    }),
  );
};

const expectActivePage = (page: number): void => {
  expect(
    within(pagination()).getByRole('button', {
      name: `Page ${page} is your current page`,
    }),
  ).toHaveAttribute('aria-current', 'page');
};

afterEach(() => {
  activeClient?.clear();
  activeClient = undefined;
});

describe('App', () => {
  beforeEach(() => {
    fetchMoviesMock.mockReset();
    toastError.mockReset();
  });

  it('renders the search bar and no results state initially', () => {
    renderApp();

    expect(screen.getByPlaceholderText('Search movies...')).toBeInTheDocument();
    expect(
      screen.queryByText('Loading movies, please wait...'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('There was an error, please try again...'),
    ).not.toBeInTheDocument();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(
      screen.queryByRole('navigation', { name: 'Pagination' }),
    ).not.toBeInTheDocument();
    expect(fetchMoviesMock).not.toHaveBeenCalled();
  });

  it('searches page 1 and renders the grid', async () => {
    fetchMoviesMock.mockResolvedValue(makeSearchResponse(MOVIES));
    renderApp();

    submitSearch('batman');

    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(MOVIES.length);
    expect(fetchMoviesMock).toHaveBeenCalledTimes(1);
    expect(fetchMoviesMock).toHaveBeenCalledWith({
      query: 'batman',
      page: 1,
      signal: expect.any(AbortSignal),
    });
    expect(
      screen.queryByText('Loading movies, please wait...'),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: 'Pagination' }),
    ).not.toBeInTheDocument();
  });

  it('shows the loader while the first search is in flight', async () => {
    const request = deferred<MovieSearchResponse>();
    fetchMoviesMock.mockReturnValue(request.promise);
    renderApp();

    submitSearch('batman');

    expect(
      screen.getByText('Loading movies, please wait...'),
    ).toBeInTheDocument();

    await act(async () => {
      request.resolve(makeSearchResponse(MOVIES));
    });

    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();
    expect(
      screen.queryByText('Loading movies, please wait...'),
    ).not.toBeInTheDocument();
  });

  it('distinguishes a failed request from an empty result and retries the same query', async () => {
    fetchMoviesMock
      .mockRejectedValueOnce(new Error('network down'))
      .mockResolvedValueOnce(makeSearchResponse(MOVIES));
    renderApp();

    submitSearch('broken');

    expect(
      await screen.findByText('There was an error, please try again...'),
    ).toBeInTheDocument();
    expect(toastError).not.toHaveBeenCalled();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);

    submitSearch('broken');

    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();
    expect(fetchMoviesMock).toHaveBeenCalledTimes(2);
    expect(fetchMoviesMock.mock.calls[1][0]).toMatchObject({
      query: 'broken',
      page: 1,
    });
    expect(
      screen.queryByText('There was an error, please try again...'),
    ).not.toBeInTheDocument();
  });

  it('shows a toast, not an error, when the request succeeds with no movies', async () => {
    fetchMoviesMock.mockResolvedValue(
      makeSearchResponse([], { total_pages: 0, total_results: 0 }),
    );
    renderApp();

    submitSearch('nothing');

    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        'No movies found for your request.',
      ),
    );
    expect(
      screen.queryByText('There was an error, please try again...'),
    ).not.toBeInTheDocument();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(
      screen.queryByRole('navigation', { name: 'Pagination' }),
    ).not.toBeInTheDocument();
  });

  it('renders pagination and loads the selected page', async () => {
    fetchMoviesMock
      .mockResolvedValueOnce(makeSearchResponse(MOVIES, { total_pages: 3 }))
      .mockResolvedValueOnce(
        makeSearchResponse([THE_BATMAN], { page: 2, total_pages: 3 }),
      );
    renderApp();

    submitSearch('batman');
    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();
    expect(pagination()).toBeInTheDocument();
    expectActivePage(1);

    clickPage(2);

    expect(await screen.findByText(THE_BATMAN.title)).toBeInTheDocument();
    expect(screen.queryByText(BATMAN_BEGINS.title)).not.toBeInTheDocument();
    expectActivePage(2);
    expect(fetchMoviesMock.mock.calls[1][0]).toMatchObject({
      query: 'batman',
      page: 2,
    });
  });

  it('keeps the current page visible and pagination valid while the next page loads', async () => {
    const secondPage = deferred<MovieSearchResponse>();
    fetchMoviesMock
      .mockResolvedValueOnce(makeSearchResponse(MOVIES, { total_pages: 2 }))
      .mockReturnValueOnce(secondPage.promise);
    renderApp();

    submitSearch('batman');
    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();

    clickPage(2);

    expect(
      screen.getByText('Loading movies, please wait...'),
    ).toBeInTheDocument();
    expect(screen.getByText(BATMAN_BEGINS.title)).toBeInTheDocument();
    expectActivePage(2);

    await act(async () => {
      secondPage.resolve(
        makeSearchResponse([THE_BATMAN], { page: 2, total_pages: 2 }),
      );
    });

    expect(await screen.findByText(THE_BATMAN.title)).toBeInTheDocument();
    expect(screen.queryByText(BATMAN_BEGINS.title)).not.toBeInTheDocument();
    expect(
      screen.queryByText('Loading movies, please wait...'),
    ).not.toBeInTheDocument();
  });

  it('resets to page 1 for a different query without showing its previous films', async () => {
    const nextSearch = deferred<MovieSearchResponse>();
    fetchMoviesMock
      .mockResolvedValueOnce(makeSearchResponse(MOVIES, { total_pages: 3 }))
      .mockResolvedValueOnce(
        makeSearchResponse([THE_BATMAN], { page: 2, total_pages: 3 }),
      )
      .mockReturnValueOnce(nextSearch.promise);
    renderApp();

    submitSearch('batman');
    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();
    clickPage(2);
    expect(await screen.findByText(THE_BATMAN.title)).toBeInTheDocument();

    submitSearch('superman');

    expect(
      screen.getByText('Loading movies, please wait...'),
    ).toBeInTheDocument();
    expect(screen.queryByText(THE_BATMAN.title)).not.toBeInTheDocument();
    expect(
      screen.queryByRole('navigation', { name: 'Pagination' }),
    ).not.toBeInTheDocument();
    expect(fetchMoviesMock.mock.calls[2][0]).toMatchObject({
      query: 'superman',
      page: 1,
    });

    await act(async () => {
      nextSearch.resolve(
        makeSearchResponse([MOVIE_WITHOUT_IMAGES], { total_pages: 1 }),
      );
    });

    expect(
      await screen.findByText(MOVIE_WITHOUT_IMAGES.title),
    ).toBeInTheDocument();
    expect(screen.queryByText(THE_BATMAN.title)).not.toBeInTheDocument();
  });

  it('ignores a stale response and aborts the superseded request', async () => {
    const firstRequest = deferred<MovieSearchResponse>();
    const secondRequest = deferred<MovieSearchResponse>();
    fetchMoviesMock
      .mockReturnValueOnce(firstRequest.promise)
      .mockReturnValueOnce(secondRequest.promise);
    renderApp();

    submitSearch('first');
    await waitFor(() => expect(fetchMoviesMock).toHaveBeenCalledTimes(1));
    const firstSignal = fetchMoviesMock.mock.calls[0][0].signal;

    submitSearch('second');

    await waitFor(() => expect(firstSignal?.aborted).toBe(true));

    await act(async () => {
      secondRequest.resolve(makeSearchResponse([THE_DARK_KNIGHT]));
    });
    expect(await screen.findByText(THE_DARK_KNIGHT.title)).toBeInTheDocument();

    await act(async () => {
      firstRequest.resolve(makeSearchResponse([BATMAN_BEGINS]));
    });
    await flushPromises();

    expect(screen.queryByText(BATMAN_BEGINS.title)).not.toBeInTheDocument();
    expect(screen.getByText(THE_DARK_KNIGHT.title)).toBeInTheDocument();
  });

  it('serves a revisited page from cache without another request', async () => {
    fetchMoviesMock
      .mockResolvedValueOnce(makeSearchResponse(MOVIES, { total_pages: 2 }))
      .mockResolvedValueOnce(
        makeSearchResponse([THE_BATMAN], { page: 2, total_pages: 2 }),
      );
    renderApp();

    submitSearch('batman');
    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();
    clickPage(2);
    expect(await screen.findByText(THE_BATMAN.title)).toBeInTheDocument();

    clickPage(1);

    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();
    expect(fetchMoviesMock).toHaveBeenCalledTimes(2);
  });

  it('resets a same-query search from a later page to page 1', async () => {
    fetchMoviesMock
      .mockResolvedValueOnce(makeSearchResponse(MOVIES, { total_pages: 3 }))
      .mockResolvedValueOnce(
        makeSearchResponse([THE_BATMAN], { page: 2, total_pages: 3 }),
      );
    renderApp();

    submitSearch('batman');
    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();
    clickPage(2);
    expect(await screen.findByText(THE_BATMAN.title)).toBeInTheDocument();

    submitSearch('batman');

    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();
    expectActivePage(1);
    expect(fetchMoviesMock).toHaveBeenCalledTimes(2);
  });

  it('refetches when the same query is submitted again', async () => {
    fetchMoviesMock
      .mockResolvedValueOnce(makeSearchResponse(MOVIES))
      .mockResolvedValueOnce(makeSearchResponse([THE_BATMAN]));
    renderApp();

    submitSearch('batman');
    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();

    submitSearch('batman');

    expect(await screen.findByText(THE_BATMAN.title)).toBeInTheDocument();
    expect(fetchMoviesMock).toHaveBeenCalledTimes(2);
    expect(fetchMoviesMock.mock.calls[1][0]).toMatchObject({
      query: 'batman',
      page: 1,
    });
  });

  it('keeps pagination usable after a page request fails', async () => {
    fetchMoviesMock
      .mockResolvedValueOnce(makeSearchResponse(MOVIES, { total_pages: 3 }))
      .mockRejectedValueOnce(new Error('page failed'))
      .mockResolvedValueOnce(
        makeSearchResponse([THE_BATMAN], { page: 3, total_pages: 3 }),
      );
    renderApp();

    submitSearch('batman');
    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();

    clickPage(2);
    expect(
      await screen.findByText('There was an error, please try again...'),
    ).toBeInTheDocument();
    expect(pagination()).toBeInTheDocument();

    clickPage(3);

    expect(await screen.findByText(THE_BATMAN.title)).toBeInTheDocument();
    expect(
      screen.queryByText('There was an error, please try again...'),
    ).not.toBeInTheDocument();
    expectActivePage(3);
  });

  it('opens the modal from a keyboard-focused card after pagination and returns focus on Escape', async () => {
    fetchMoviesMock
      .mockResolvedValueOnce(makeSearchResponse(MOVIES, { total_pages: 2 }))
      .mockResolvedValueOnce(
        makeSearchResponse([THE_BATMAN], { page: 2, total_pages: 2 }),
      );
    renderApp();

    submitSearch('batman');
    expect(await screen.findByText(BATMAN_BEGINS.title)).toBeInTheDocument();

    clickPage(2);
    expect(await screen.findByText(THE_BATMAN.title)).toBeInTheDocument();

    const card = screen.getByRole('button', { name: THE_BATMAN.title });
    card.focus();
    fireEvent.keyDown(card, { key: 'Enter' });

    expect(
      await screen.findByRole('dialog', { name: THE_BATMAN.title }),
    ).toBeInTheDocument();

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    expect(card).toHaveFocus();
  });
});
