import { createContext, useContext } from 'react';

export type Shell = {
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  toggleLeft: () => void;
  toggleRight: () => void;
};

export const ShellContext = createContext<Shell>({
  leftCollapsed: false,
  rightCollapsed: false,
  toggleLeft: () => {},
  toggleRight: () => {},
});

export const MenuContext = createContext<() => void>(() => {});

export function useShell() {
  return useContext(ShellContext);
}

export function useOpenMenu() {
  return useContext(MenuContext);
}
