import { createContext, useContext } from 'react';

export type PageSearchValue = {
  query: string;
  setQuery: (value: string) => void;
  placeholder: string;
};

export const PageSearchContext = createContext<PageSearchValue>({
  query: '',
  setQuery: () => undefined,
  placeholder: 'Buscar...',
});

export function usePageSearch() {
  return useContext(PageSearchContext);
}
