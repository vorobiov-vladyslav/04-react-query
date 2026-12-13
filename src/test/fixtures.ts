import type { MovieSearchResponse } from '../services/movieService';
import type { Movie } from '../types/movie';

const batmanBegins: Movie = {
  id: 101,
  title: 'Batman Begins',
  poster_path: '/batman-begins-poster.jpg',
  backdrop_path: '/batman-begins-backdrop.jpg',
  overview:
    'A young Bruce Wayne travels the world seeking the means to fight injustice.',
  release_date: '2005-06-15',
  vote_average: 7.7,
};

const theDarkKnight: Movie = {
  id: 102,
  title: 'The Dark Knight',
  poster_path: '/the-dark-knight-poster.jpg',
  backdrop_path: '/the-dark-knight-backdrop.jpg',
  overview: 'Batman raises the stakes in his war on crime.',
  release_date: '2008-07-18',
  vote_average: 8.5,
};

const theBatman: Movie = {
  id: 104,
  title: 'The Batman',
  poster_path: '/the-batman-poster.jpg',
  backdrop_path: '/the-batman-backdrop.jpg',
  overview: 'A masked vigilante stalks the corrupt streets of Gotham.',
  release_date: '2022-03-04',
  vote_average: 7.4,
};

const movieWithoutImages: Movie = {
  id: 103,
  title: 'No Art Movie',
  poster_path: null,
  backdrop_path: null,
  overview: 'This movie has neither a poster nor a backdrop.',
  release_date: '2024-01-01',
  vote_average: 5,
};

export const MOVIES: Movie[] = [batmanBegins, theDarkKnight];

export const BATMAN_BEGINS = batmanBegins;
export const THE_DARK_KNIGHT = theDarkKnight;
export const THE_BATMAN = theBatman;
export const MOVIE_WITHOUT_IMAGES = movieWithoutImages;

export function makeSearchResponse(
  results: Movie[],
  {
    page = 1,
    total_pages = 1,
    total_results = results.length,
  }: Partial<
    Pick<MovieSearchResponse, 'page' | 'total_pages' | 'total_results'>
  > = {},
): MovieSearchResponse {
  return {
    page,
    results,
    total_pages,
    total_results,
  };
}
