import { createContext, useContext } from 'react';

export type FocusModeContextType = {
  isFocusMode: boolean;
  toggleFocusMode: () => void;
};

export const FocusModeContext = createContext<FocusModeContextType | undefined>(undefined);

export const useFocusMode = () => {
  const context = useContext(FocusModeContext);
  if (context === undefined) {
    throw new Error('useFocusMode must be used within a FocusModeProvider');
  }
  return context;
};
