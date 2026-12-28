import { useEffect, useState, type FC, type ReactNode } from 'react';
import { storage } from '@/lib/utils';
import { FocusModeContext } from '@/contexts/focusMode';

interface FocusModeProviderProps {
  children: ReactNode;
}

export const FocusModeProvider: FC<FocusModeProviderProps> = ({ children }) => {
  const [isFocusMode, setIsFocusMode] = useState(() => storage.getFocusMode());

  const toggleFocusMode = () => {
    const newFocusMode = !isFocusMode;
    setIsFocusMode(newFocusMode);
    storage.setFocusMode(newFocusMode);
  };

  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'nexus-focus-mode') {
        setIsFocusMode(e.newValue === 'true');
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, []);

  return (
    <FocusModeContext.Provider value={{ isFocusMode, toggleFocusMode }}>
      {children}
    </FocusModeContext.Provider>
  );
};
