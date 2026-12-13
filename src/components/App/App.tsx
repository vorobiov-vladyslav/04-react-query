import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Toaster, toast } from 'react-hot-toast';
import paginateModule from 'react-paginate';
import ErrorMessage from '../ErrorMessage/ErrorMessage';
import Loader from '../Loader/Loader';
import MovieGrid from '../MovieGrid/MovieGrid';
import MovieModal from '../MovieModal/MovieModal';
import SearchBar from '../SearchBar/SearchBar';
import {
  fetchMovies,
  type MovieSearchResponse,
} from '../../services/movieService';
import type { Movie } from '../../types/movie';
import css from './App.module.css';

// react-paginate 8.x ships UMD; some production bundlers preserve its wrapper.
const ReactPaginate =
  typeof paginateModule === 'function'
    ? paginateModule
    : (paginateModule as { default: typeof paginateModule }).default;

export default function App() {
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [selectedMovie, setSelectedMovie] = useState<Movie | null>(null);
  const queryClient = useQueryClient();

  const { data, isFetching, isError, refetch } = useQuery({
    queryKey: ['movies', query, page],
    queryFn: ({ signal }) => fetchMovies({ query, page, signal }),
    enabled: query !== '',
    // Keep the previous page visible while the next page loads, but never show
    // films from a different query while a new search is in flight.
    placeholderData: (previousData, previousQuery) =>
      previousQuery?.queryKey[1] === query ? previousData : undefined,
  });

  const results = data?.results ?? [];
  // If the current page fails, keep using the page count cached for this query
  // so pagination stays usable instead of disappearing.
  const cachedTotalPages = queryClient
    .getQueriesData<MovieSearchResponse>({ queryKey: ['movies', query] })
    .reduce(
      (maximum, [, response]) => Math.max(maximum, response?.total_pages ?? 0),
      0,
    );
  const totalPages = data?.total_pages ?? cachedTotalPages;
  const isEmpty = data !== undefined && results.length === 0;

  useEffect(() => {
    if (isEmpty) {
      toast.error('No movies found for your request.');
    }
  }, [isEmpty]);

  const handleSearch = (nextQuery: string): void => {
    if (nextQuery === query && page === 1) {
      // Re-submitting the same query, including after a failed request, retries it.
      void refetch();
      return;
    }

    setQuery(nextQuery);
    setPage(1);
  };

  const handlePageChange = ({ selected }: { selected: number }): void => {
    const nextPage = selected + 1;

    if (nextPage !== page) {
      setPage(nextPage);
    }
  };

  const handleCloseModal = (): void => {
    setSelectedMovie(null);
  };

  // Keep forcePage inside the current page range while a reset/refetch is in flight.
  const activePage = totalPages > 0 ? Math.min(page, totalPages) : 1;

  return (
    <div className={css.app}>
      <SearchBar onSubmit={handleSearch} />

      {isFetching && <Loader />}
      {isError && <ErrorMessage />}

      {!isError && results.length > 0 && (
        <MovieGrid movies={results} onSelect={setSelectedMovie} />
      )}

      {totalPages > 1 && (
        <ReactPaginate
          pageCount={totalPages}
          pageRangeDisplayed={5}
          marginPagesDisplayed={1}
          onPageChange={handlePageChange}
          forcePage={activePage - 1}
          containerClassName={css.pagination}
          activeClassName={css.active}
          nextLabel="→"
          previousLabel="←"
        />
      )}

      {selectedMovie && (
        <MovieModal movie={selectedMovie} onClose={handleCloseModal} />
      )}

      <Toaster />
    </div>
  );
}
